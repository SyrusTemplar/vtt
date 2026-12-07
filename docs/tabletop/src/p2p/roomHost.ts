import Peer, { type DataConnection } from 'peerjs';
import {
  type BoardToken,
  type ChatMessage,
  type ClientWsMessage,
  type PlayerInfo,
  type PlayerRole,
  type RoomConfig,
  type RoomStatePayload,
  type ServerWsMessage,
  type SessionAuth,
} from '../types';
import { isValidClientImageUrl, MAP_PRESETS } from '../constants/presets';
import { parseMapConfigText } from '../utils/mapConfigParser';
import { fetchRemoteMapTextBrowser, fetchStaticPremadeMapText } from '../utils/staticMaps';
import {
  clampFloat,
  clampInt,
  generatePasscode,
  generateRoomCode,
  generateToken,
  ICE_SERVERS,
  isValidHexColor,
  PEER_PREFIX,
  randomId,
  rollDiceCrypto,
  sanitizeText,
  type P2PInboundEnvelope,
  type P2POutboundEnvelope,
  type RoomTransport,
} from './protocol';

export interface HostRoomParams {
  roomName?: string;
  dmName?: string;
  dmPasscode?: string;
  bgImageUrl?: string;
  gridCols?: number;
  gridRows?: number;
  cellSize?: number;
  configText?: string;
}

interface StoredPeerPlayer {
  info: PlayerInfo;
  sessionToken: string;
}

interface RemotePeerClient {
  conn: DataConnection;
  player: PlayerInfo | null;
}

function sendToConn(conn: DataConnection, payload: P2POutboundEnvelope) {
  if (conn.open) {
    conn.send(payload);
  }
}

export async function createHostedP2PRoom(params: HostRoomParams): Promise<{
  auth: SessionAuth;
  initialState: RoomStatePayload;
  transport: RoomTransport;
}> {
  let roomCode = generateRoomCode();
  let peer: Peer | null = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      peer = await openHostPeer(`${PEER_PREFIX}${roomCode}`);
      break;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'UNAVAILABLE_ID' && attempt < 4) {
        roomCode = generateRoomCode();
        continue;
      }
      throw err;
    }
  }

  if (!peer) {
    throw new Error('Unable to register room signaling ID. Please try again.');
  }

  const now = new Date().toISOString();
  const parsedFromText =
    typeof params.configText === 'string' && params.configText.trim()
      ? parseMapConfigText(params.configText)
      : null;

  const chosenBg = sanitizeText(
    params.bgImageUrl || parsedFromText?.battlemapUrl || MAP_PRESETS[0].url,
    1024,
    MAP_PRESETS[0].url
  );
  if (!isValidClientImageUrl(chosenBg)) {
    peer.destroy();
    throw new Error('Invalid battlemap link. Use an https:// image URL or starter asset.');
  }

  const gridCols = clampInt(params.gridCols ?? parsedFromText?.gridCols, 4, 52, 30);
  const gridRows = clampInt(params.gridRows ?? parsedFromText?.gridRows, 4, 40, 30);
  const cellSize = clampInt(params.cellSize ?? parsedFromText?.squareDpi, 28, 160, 70);
  const gridColor = isValidHexColor(parsedFromText?.gridColor, '#e2e8f0');
  const gridOpacity = clampFloat(parsedFromText?.gridOpacity, 0, 0.85, 0.28);
  const roomName = sanitizeText(params.roomName || parsedFromText?.roomName, 60, 'Stone Keep Encounter');
  const dmName = sanitizeText(params.dmName, 40, 'Dungeon Master');
  const dmPasscode = sanitizeText(params.dmPasscode, 64, '') || generatePasscode();

  const roomConfig: RoomConfig = {
    id: roomCode,
    name: roomName,
    bgImageUrl: chosenBg,
    gridCols,
    gridRows,
    cellSize,
    gridColor,
    gridOpacity,
    turnLock: true,
    activeTurnIndex: 0,
    roundNumber: 1,
    createdAt: now,
    updatedAt: now,
  };

  const dmPlayerId = randomId();
  const dmSessionToken = generateToken();
  const dmPlayer: PlayerInfo = {
    id: dmPlayerId,
    roomId: roomCode,
    name: dmName,
    role: 'dm',
    color: '#f59e0b',
    isOnline: true,
    lastSeenAt: now,
  };

  const playersMap = new Map<string, StoredPeerPlayer>([
    [dmPlayerId, { info: dmPlayer, sessionToken: dmSessionToken }],
  ]);

  const tokensMap = new Map<string, BoardToken>();
  if (parsedFromText) {
    for (const pt of parsedFromText.tokens) {
      if (!isValidClientImageUrl(pt.imageUrl)) continue;
      const maxX = Math.max(0, gridCols - pt.sizeCells);
      const maxY = Math.max(0, gridRows - pt.sizeCells);
      const id = randomId();
      tokensMap.set(id, {
        id,
        roomId: roomCode,
        name: pt.name,
        imageUrl: pt.imageUrl,
        gridX: Math.min(pt.gridX, maxX),
        gridY: Math.min(pt.gridY, maxY),
        sizeCells: pt.sizeCells,
        ownerPlayerId: null,
        ringColor: pt.ringColor,
        hpCurrent: pt.hpMax,
        hpMax: pt.hpMax,
        initiative: pt.initiative,
        notes: pt.notes,
        updatedAt: now,
      });
    }
  }

  let messages: ChatMessage[] = [
    {
      id: randomId(),
      roomId: roomCode,
      senderPlayerId: dmPlayerId,
      senderName: dmName,
      senderRole: 'dm',
      messageType: 'system',
      visibility: 'public',
      content: `${dmName} opened room ${roomCode} as DM host (WebRTC P2P).`,
      dicePayload: null,
      createdAt: now,
    },
  ];

  const remoteClients = new Set<RemotePeerClient>();
  const localListeners = new Set<(msg: ServerWsMessage) => void>();
  const connListeners = new Set<(connected: boolean) => void>();
  let signalingConnected = !peer.disconnected;
  let closed = false;

  const getPublicPlayers = (): PlayerInfo[] =>
    Array.from(playersMap.values())
      .map((p) => ({ ...p.info }))
      .sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === 'dm' ? -1 : 1));

  const getSortedTokens = (): BoardToken[] =>
    Array.from(tokensMap.values())
      .map((t) => ({ ...t }))
      .sort((a, b) => b.initiative - a.initiative || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  const getMessagesForPlayer = (requester: PlayerInfo): ChatMessage[] => {
    if (requester.role === 'dm') return messages.slice(-200);
    return messages
      .filter((m) => m.visibility === 'public' || (m.visibility === 'dm_only' && m.senderPlayerId === requester.id))
      .slice(-200);
  };

  const buildStateForPlayer = (requester: PlayerInfo): RoomStatePayload => ({
    room: { ...roomConfig },
    players: getPublicPlayers(),
    tokens: getSortedTokens(),
    messages: getMessagesForPlayer(requester),
  });

  const emitLocal = (msg: ServerWsMessage) => {
    for (const fn of localListeners) {
      fn(msg);
    }
  };

  const broadcastAll = (
    payload: ServerWsMessage,
    filter?: (player: PlayerInfo) => boolean
  ) => {
    if (!filter || filter(dmPlayer)) {
      emitLocal(payload);
    }
    for (const client of remoteClients) {
      if (!client.player) continue;
      if (!filter || filter(client.player)) {
        sendToConn(client.conn, payload);
      }
    }
  };

  const broadcastFullState = () => {
    emitLocal({ type: 'room:state', state: buildStateForPlayer(dmPlayer) });
    for (const client of remoteClients) {
      if (client.player) {
        sendToConn(client.conn, {
          type: 'room:state',
          state: buildStateForPlayer(client.player),
        });
      }
    }
  };

  const pushMessage = (msg: Omit<ChatMessage, 'id' | 'createdAt'>): ChatMessage => {
    const full: ChatMessage = {
      ...msg,
      id: randomId(),
      createdAt: new Date().toISOString(),
    };
    messages.push(full);
    if (messages.length > 250) {
      messages = messages.slice(-250);
    }
    return full;
  };

  const applyBoardUpdate = (patch: {
    name?: string;
    bgImageUrl?: string;
    gridCols?: number;
    gridRows?: number;
    cellSize?: number;
    gridColor?: string;
    gridOpacity?: number;
    turnLock?: boolean;
    activeTurnIndex?: number;
    roundNumber?: number;
    clearTokens?: boolean;
  }) => {
    if (patch.bgImageUrl !== undefined) {
      if (!isValidClientImageUrl(patch.bgImageUrl)) {
        throw new Error('Invalid background image URL. Use an http(s) URL.');
      }
      roomConfig.bgImageUrl = patch.bgImageUrl.trim();
    }
    if (patch.name !== undefined) roomConfig.name = sanitizeText(patch.name, 60, roomConfig.name);
    if (patch.gridCols !== undefined) roomConfig.gridCols = clampInt(patch.gridCols, 4, 52, roomConfig.gridCols);
    if (patch.gridRows !== undefined) roomConfig.gridRows = clampInt(patch.gridRows, 4, 40, roomConfig.gridRows);
    if (patch.cellSize !== undefined) roomConfig.cellSize = clampInt(patch.cellSize, 28, 160, roomConfig.cellSize);
    if (patch.gridColor !== undefined) roomConfig.gridColor = isValidHexColor(patch.gridColor, roomConfig.gridColor);
    if (patch.gridOpacity !== undefined) roomConfig.gridOpacity = clampFloat(patch.gridOpacity, 0, 0.85, roomConfig.gridOpacity);
    if (patch.turnLock !== undefined) roomConfig.turnLock = Boolean(patch.turnLock);
    if (patch.activeTurnIndex !== undefined) roomConfig.activeTurnIndex = clampInt(patch.activeTurnIndex, 0, 500, roomConfig.activeTurnIndex);
    if (patch.roundNumber !== undefined) roomConfig.roundNumber = clampInt(patch.roundNumber, 1, 9999, roomConfig.roundNumber);
    roomConfig.updatedAt = new Date().toISOString();

    if (patch.clearTokens) {
      tokensMap.clear();
      roomConfig.activeTurnIndex = 0;
      roomConfig.roundNumber = 1;
    } else {
      for (const t of tokensMap.values()) {
        const maxX = Math.max(0, roomConfig.gridCols - t.sizeCells);
        const maxY = Math.max(0, roomConfig.gridRows - t.sizeCells);
        t.gridX = Math.min(t.gridX, maxX);
        t.gridY = Math.min(t.gridY, maxY);
      }
    }
  };

  const applyMapConfigText = (rawText: string) => {
    const parsed = parseMapConfigText(rawText);
    if (!isValidClientImageUrl(parsed.battlemapUrl)) {
      throw new Error('Invalid BATTLEMAP_URL in text config.');
    }
    const ts = new Date().toISOString();
    roomConfig.name = sanitizeText(parsed.roomName, 60, roomConfig.name);
    roomConfig.bgImageUrl = parsed.battlemapUrl.trim();
    roomConfig.gridCols = clampInt(parsed.gridCols, 4, 52, 30);
    roomConfig.gridRows = clampInt(parsed.gridRows, 4, 40, 30);
    roomConfig.cellSize = clampInt(parsed.squareDpi, 28, 160, 70);
    roomConfig.gridColor = isValidHexColor(parsed.gridColor, '#e2e8f0');
    roomConfig.gridOpacity = clampFloat(parsed.gridOpacity, 0, 0.85, 0.28);
    roomConfig.activeTurnIndex = 0;
    roomConfig.roundNumber = 1;
    roomConfig.updatedAt = ts;

    tokensMap.clear();
    for (const pt of parsed.tokens) {
      if (!isValidClientImageUrl(pt.imageUrl)) continue;
      const maxX = Math.max(0, roomConfig.gridCols - pt.sizeCells);
      const maxY = Math.max(0, roomConfig.gridRows - pt.sizeCells);
      const id = randomId();
      tokensMap.set(id, {
        id,
        roomId: roomCode,
        name: pt.name,
        imageUrl: pt.imageUrl,
        gridX: Math.min(pt.gridX, maxX),
        gridY: Math.min(pt.gridY, maxY),
        sizeCells: pt.sizeCells,
        ownerPlayerId: null,
        ringColor: pt.ringColor,
        hpCurrent: pt.hpMax,
        hpMax: pt.hpMax,
        initiative: pt.initiative,
        notes: pt.notes,
        updatedAt: ts,
      });
    }
  };

  const handleAction = async (
    actor: PlayerInfo,
    msg: ClientWsMessage,
    replyError: (text: string) => void
  ) => {
    const isDm = actor.role === 'dm';

    try {
      switch (msg.type) {
        case 'token:move': {
          const token = tokensMap.get(msg.tokenId);
          if (!token) {
            replyError('Token not found');
            return;
          }
          if (!isDm) {
            if (token.ownerPlayerId !== actor.id) {
              replyError('You can only move tokens assigned to you.');
              return;
            }
            if (roomConfig.turnLock) {
              const ordered = getSortedTokens();
              const activeToken =
                ordered.length > 0 ? ordered[roomConfig.activeTurnIndex % ordered.length] : null;
              if (!activeToken || (activeToken.id !== token.id && activeToken.ownerPlayerId !== actor.id)) {
                replyError(
                  `Turn lock is active — waiting for ${activeToken ? activeToken.name : 'DM'}.`
                );
                return;
              }
            }
          }
          const maxX = Math.max(0, roomConfig.gridCols - token.sizeCells);
          const maxY = Math.max(0, roomConfig.gridRows - token.sizeCells);
          token.gridX = clampInt(msg.gridX, 0, maxX, token.gridX);
          token.gridY = clampInt(msg.gridY, 0, maxY, token.gridY);
          const ts = new Date().toISOString();
          token.updatedAt = ts;
          roomConfig.updatedAt = ts;
          broadcastAll({ type: 'token:updated', token: { ...token } });
          break;
        }

        case 'token:create': {
          if (!isDm) {
            replyError('Only the DM can spawn tokens.');
            return;
          }
          if (!isValidClientImageUrl(msg.token.imageUrl)) {
            throw new Error('Invalid token image URL. Use an http(s) URL.');
          }
          const sizeCells = clampInt(msg.token.sizeCells, 1, 4, 1);
          const maxX = Math.max(0, roomConfig.gridCols - sizeCells);
          const maxY = Math.max(0, roomConfig.gridRows - sizeCells);
          const hpMax = clampInt(msg.token.hpMax, 1, 9999, 20);
          const hpCurrent = clampInt(msg.token.hpCurrent, 0, 9999, hpMax);
          const ts = new Date().toISOString();
          const validOwner =
            msg.token.ownerPlayerId && playersMap.has(msg.token.ownerPlayerId)
              ? msg.token.ownerPlayerId
              : null;
          const created: BoardToken = {
            id: randomId(),
            roomId: roomCode,
            name: sanitizeText(msg.token.name, 48, 'New Token'),
            imageUrl: msg.token.imageUrl.trim(),
            gridX: clampInt(msg.token.gridX, 0, maxX, 0),
            gridY: clampInt(msg.token.gridY, 0, maxY, 0),
            sizeCells,
            ownerPlayerId: validOwner,
            ringColor: isValidHexColor(msg.token.ringColor, '#d97706'),
            hpCurrent,
            hpMax,
            initiative: clampInt(msg.token.initiative, -20, 99, 10),
            notes: sanitizeText(msg.token.notes, 200, ''),
            updatedAt: ts,
          };
          tokensMap.set(created.id, created);
          roomConfig.updatedAt = ts;
          broadcastAll({ type: 'token:created', token: { ...created } });
          break;
        }

        case 'token:update': {
          if (!isDm) {
            replyError('Only the DM can edit token properties.');
            return;
          }
          const existing = tokensMap.get(msg.tokenId);
          if (!existing) return;
          const p = msg.patch;
          if (p.imageUrl !== undefined) {
            if (!isValidClientImageUrl(p.imageUrl)) {
              throw new Error('Invalid token image URL.');
            }
            existing.imageUrl = p.imageUrl.trim();
          }
          const sizeCells =
            p.sizeCells !== undefined ? clampInt(p.sizeCells, 1, 4, existing.sizeCells) : existing.sizeCells;
          const maxX = Math.max(0, roomConfig.gridCols - sizeCells);
          const maxY = Math.max(0, roomConfig.gridRows - sizeCells);
          existing.sizeCells = sizeCells;
          existing.gridX =
            p.gridX !== undefined
              ? clampInt(p.gridX, 0, maxX, existing.gridX)
              : clampInt(existing.gridX, 0, maxX, 0);
          existing.gridY =
            p.gridY !== undefined
              ? clampInt(p.gridY, 0, maxY, existing.gridY)
              : clampInt(existing.gridY, 0, maxY, 0);
          if (p.ownerPlayerId !== undefined) {
            existing.ownerPlayerId =
              p.ownerPlayerId && playersMap.has(p.ownerPlayerId) ? p.ownerPlayerId : null;
          }
          if (p.name !== undefined) existing.name = sanitizeText(p.name, 48, existing.name);
          if (p.ringColor !== undefined) existing.ringColor = isValidHexColor(p.ringColor, existing.ringColor);
          if (p.hpMax !== undefined) existing.hpMax = clampInt(p.hpMax, 1, 9999, existing.hpMax);
          if (p.hpCurrent !== undefined) existing.hpCurrent = clampInt(p.hpCurrent, 0, 9999, existing.hpCurrent);
          if (p.initiative !== undefined) existing.initiative = clampInt(p.initiative, -20, 99, existing.initiative);
          if (p.notes !== undefined) existing.notes = sanitizeText(p.notes, 200, '');
          const ts = new Date().toISOString();
          existing.updatedAt = ts;
          roomConfig.updatedAt = ts;
          broadcastAll({ type: 'token:updated', token: { ...existing } });
          break;
        }

        case 'token:delete': {
          if (!isDm) {
            replyError('Only the DM can remove tokens.');
            return;
          }
          if (tokensMap.delete(msg.tokenId)) {
            broadcastAll({ type: 'token:deleted', tokenId: msg.tokenId });
          }
          break;
        }

        case 'board:update': {
          if (!isDm) {
            replyError('Only the DM can configure the board.');
            return;
          }
          applyBoardUpdate(msg.patch);
          if (msg.patch?.clearTokens) {
            pushMessage({
              roomId: roomCode,
              senderPlayerId: actor.id,
              senderName: actor.name,
              senderRole: 'dm',
              messageType: 'system',
              visibility: 'public',
              content: `${actor.name} jumped the table to ${roomConfig.name}.`,
              dicePayload: null,
            });
          }
          broadcastAll({ type: 'board:updated', room: { ...roomConfig } });
          broadcastFullState();
          break;
        }

        case 'board:loadText': {
          if (!isDm) {
            replyError('Only the DM can load a map config file.');
            return;
          }
          let rawText = typeof msg.configText === 'string' ? msg.configText : '';
          if (!rawText && typeof msg.configUrl === 'string' && msg.configUrl.trim()) {
            rawText = await fetchRemoteMapTextBrowser(msg.configUrl);
          } else if (!rawText && typeof msg.mapFilename === 'string') {
            rawText = (await fetchStaticPremadeMapText(msg.mapFilename)) || '';
          }
          if (!rawText.trim()) {
            replyError('Map initialization file was empty or not found.');
            return;
          }
          applyMapConfigText(rawText);
          pushMessage({
            roomId: roomCode,
            senderPlayerId: actor.id,
            senderName: actor.name,
            senderRole: 'dm',
            messageType: 'system',
            visibility: 'public',
            content: `${actor.name} loaded a new map initialization file.`,
            dicePayload: null,
          });
          broadcastFullState();
          break;
        }

        case 'turn:next': {
          const ordered = getSortedTokens();
          if (ordered.length === 0) return;
          const currentIdx = roomConfig.activeTurnIndex % ordered.length;
          const currentToken = ordered[currentIdx];
          if (!isDm && currentToken?.ownerPlayerId !== actor.id) {
            replyError('Only the DM or active player can advance the turn.');
            return;
          }
          let nextIdx = currentIdx + 1;
          let nextRound = roomConfig.roundNumber;
          if (nextIdx >= ordered.length) {
            nextIdx = 0;
            nextRound += 1;
          }
          applyBoardUpdate({ activeTurnIndex: nextIdx, roundNumber: nextRound });
          broadcastAll({ type: 'board:updated', room: { ...roomConfig } });
          break;
        }

        case 'turn:prev': {
          if (!isDm) {
            replyError('Only the DM can rewind turns.');
            return;
          }
          const ordered = getSortedTokens();
          if (ordered.length === 0) return;
          let prevIdx = (roomConfig.activeTurnIndex % ordered.length) - 1;
          let prevRound = roomConfig.roundNumber;
          if (prevIdx < 0) {
            prevIdx = ordered.length - 1;
            prevRound = Math.max(1, prevRound - 1);
          }
          applyBoardUpdate({ activeTurnIndex: prevIdx, roundNumber: prevRound });
          broadcastAll({ type: 'board:updated', room: { ...roomConfig } });
          break;
        }

        case 'turn:set': {
          if (!isDm) {
            replyError('Only the DM can set the active turn.');
            return;
          }
          applyBoardUpdate({ activeTurnIndex: msg.index, roundNumber: msg.roundNumber });
          broadcastAll({ type: 'board:updated', room: { ...roomConfig } });
          break;
        }

        case 'turn:toggleLock': {
          if (!isDm) {
            replyError('Only the DM can toggle turn lock.');
            return;
          }
          applyBoardUpdate({ turnLock: Boolean(msg.turnLock) });
          broadcastAll({ type: 'board:updated', room: { ...roomConfig } });
          break;
        }

        case 'chat:send': {
          const content = sanitizeText(msg.content, 500, '');
          if (!content) return;
          const createdMsg = pushMessage({
            roomId: roomCode,
            senderPlayerId: actor.id,
            senderName: actor.name,
            senderRole: actor.role,
            messageType: 'chat',
            visibility: 'public',
            content,
            dicePayload: null,
          });
          broadcastAll({ type: 'chat:message', message: createdMsg });
          break;
        }

        case 'dice:roll': {
          const payload = rollDiceCrypto(msg.counts, msg.modifier, msg.label);
          const visibility = msg.visibility === 'dm_only' ? 'dm_only' : 'public';
          const summary = payload.groups.map((g) => `${g.count}d${g.sides}`).join(' + ');
          const modText =
            payload.modifier === 0
              ? ''
              : payload.modifier > 0
              ? ` + ${payload.modifier}`
              : ` - ${Math.abs(payload.modifier)}`;
          const createdMsg = pushMessage({
            roomId: roomCode,
            senderPlayerId: actor.id,
            senderName: actor.name,
            senderRole: actor.role,
            messageType: 'dice',
            visibility,
            content: `${summary}${modText} = ${payload.total}`,
            dicePayload: payload,
          });
          if (visibility === 'dm_only') {
            broadcastAll(
              { type: 'chat:message', message: createdMsg },
              (target) => target.role === 'dm' || target.id === actor.id
            );
          } else {
            broadcastAll({ type: 'chat:message', message: createdMsg });
          }
          break;
        }
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Action failed';
      replyError(message);
    }
  };

  peer.on('connection', (conn) => {
    const clientEntry: RemotePeerClient = { conn, player: null };
    remoteClients.add(clientEntry);

    conn.on('data', (raw) => {
      if (!raw || typeof raw !== 'object') return;
      const msg = raw as P2PInboundEnvelope;

      if (!clientEntry.player) {
        if (msg.type === 'p2p:reauth') {
          const matched = Array.from(playersMap.values()).find(
            (p) => p.sessionToken === msg.sessionToken && msg.roomId.toUpperCase() === roomCode
          );
          if (!matched) {
            sendToConn(conn, { type: 'p2p:error', message: 'Session expired or invalid.' });
            return;
          }
          matched.info.isOnline = true;
          matched.info.lastSeenAt = new Date().toISOString();
          clientEntry.player = matched.info;
          sendToConn(conn, {
            type: 'p2p:joined',
            auth: {
              roomId: roomCode,
              playerId: matched.info.id,
              sessionToken: matched.sessionToken,
              role: matched.info.role,
              playerName: matched.info.name,
              dmPasscode: matched.info.role === 'dm' ? dmPasscode : undefined,
            },
            state: buildStateForPlayer(matched.info),
          });
          broadcastAll({ type: 'players:updated', players: getPublicPlayers() });
          return;
        }

        if (msg.type === 'p2p:join') {
          const role: PlayerRole = msg.role === 'dm' ? 'dm' : 'player';
          if (role === 'dm') {
            const supplied = typeof msg.dmPasscode === 'string' ? msg.dmPasscode.trim() : '';
            if (!supplied || supplied !== dmPasscode) {
              sendToConn(conn, { type: 'p2p:error', message: 'Invalid DM passcode for this room.' });
              return;
            }
          }

          const newPlayerId = randomId();
          const sessionToken = generateToken();
          const playerName = sanitizeText(
            msg.playerName,
            40,
            role === 'dm' ? 'Dungeon Master' : 'Adventurer'
          );
          const color = isValidHexColor(msg.color, role === 'dm' ? '#f59e0b' : '#38bdf8');
          const playerInfo: PlayerInfo = {
            id: newPlayerId,
            roomId: roomCode,
            name: playerName,
            role,
            color,
            isOnline: true,
            lastSeenAt: new Date().toISOString(),
          };

          playersMap.set(newPlayerId, { info: playerInfo, sessionToken });
          clientEntry.player = playerInfo;

          const joinChat = pushMessage({
            roomId: roomCode,
            senderPlayerId: newPlayerId,
            senderName: playerName,
            senderRole: role,
            messageType: 'system',
            visibility: 'public',
            content: `${playerName} joined the table (${role === 'dm' ? 'DM' : 'Player'}).`,
            dicePayload: null,
          });

          sendToConn(conn, {
            type: 'p2p:joined',
            auth: {
              roomId: roomCode,
              playerId: newPlayerId,
              sessionToken,
              role,
              playerName,
              dmPasscode: role === 'dm' ? dmPasscode : undefined,
            },
            state: buildStateForPlayer(playerInfo),
          });
          broadcastAll({ type: 'players:updated', players: getPublicPlayers() });
          broadcastAll({ type: 'chat:message', message: joinChat });
          return;
        }

        sendToConn(conn, { type: 'p2p:error', message: 'Join room first.' });
        return;
      }

      if (msg.type === 'p2p:join' || msg.type === 'p2p:reauth') return;

      void handleAction(clientEntry.player, msg, (errText) => {
        sendToConn(conn, { type: 'error', message: errText });
      });
    });

    const handleDisconnect = () => {
      remoteClients.delete(clientEntry);
      const p = clientEntry.player;
      if (!p) return;
      const stillConnected = Array.from(remoteClients).some((c) => c.player?.id === p.id);
      if (!stillConnected) {
        const stored = playersMap.get(p.id);
        if (stored) {
          stored.info.isOnline = false;
          stored.info.lastSeenAt = new Date().toISOString();
          broadcastAll({ type: 'players:updated', players: getPublicPlayers() });
        }
      }
    };

    conn.on('close', handleDisconnect);
    conn.on('error', handleDisconnect);
  });

  peer.on('disconnected', () => {
    signalingConnected = false;
    for (const fn of connListeners) fn(false);
    if (!closed && peer && !peer.destroyed) {
      setTimeout(() => {
        if (!closed && peer && !peer.destroyed && peer.disconnected) {
          try {
            peer.reconnect();
          } catch {
            // Ignore reconnect failure
          }
        }
      }, 1500);
    }
  });

  peer.on('open', () => {
    signalingConnected = true;
    for (const fn of connListeners) fn(true);
  });

  const transport: RoomTransport = {
    send: (msg) => {
      void handleAction(dmPlayer, msg, (errText) => {
        emitLocal({ type: 'error', message: errText });
      });
    },
    subscribe: (handler) => {
      localListeners.add(handler);
      return () => {
        localListeners.delete(handler);
      };
    },
    onConnectionChange: (handler) => {
      connListeners.add(handler);
      handler(signalingConnected);
      return () => {
        connListeners.delete(handler);
      };
    },
    isConnected: () => signalingConnected,
    close: () => {
      closed = true;
      for (const c of remoteClients) {
        try {
          c.conn.close();
        } catch {
          // Ignore
        }
      }
      remoteClients.clear();
      try {
        peer?.destroy();
      } catch {
        // Ignore
      }
    },
  };

  return {
    auth: {
      roomId: roomCode,
      playerId: dmPlayerId,
      sessionToken: dmSessionToken,
      role: 'dm',
      playerName: dmName,
      dmPasscode,
    },
    initialState: buildStateForPlayer(dmPlayer),
    transport,
  };
}

function openHostPeer(peerId: string): Promise<Peer> {
  return new Promise((resolve, reject) => {
    const peer = new Peer(peerId, {
      debug: 0,
      config: { iceServers: ICE_SERVERS },
    });
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          peer.destroy();
        } catch {
          // Ignore
        }
        reject(new Error('Could not reach WebRTC signaling server. Check your internet connection.'));
      }
    }, 10000);

    peer.once('open', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(peer);
    });

    peer.once('error', (err: { type?: string; message?: string }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        peer.destroy();
      } catch {
        // Ignore
      }
      if (err?.type === 'unavailable-id') {
        reject(new Error('UNAVAILABLE_ID'));
      } else {
        reject(new Error(err?.message || 'Failed to initialize WebRTC room host.'));
      }
    });
  });
}
