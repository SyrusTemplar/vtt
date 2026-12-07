import Peer, { type DataConnection } from 'peerjs';
import type {
  ClientWsMessage,
  PlayerRole,
  RoomStatePayload,
  ServerWsMessage,
  SessionAuth,
} from '../types';
import {
  ICE_SERVERS,
  PEER_PREFIX,
  type P2POutboundEnvelope,
  type RoomTransport,
} from './protocol';

export interface JoinP2PParams {
  roomId: string;
  playerName: string;
  role: PlayerRole;
  dmPasscode?: string;
  color?: string;
}

export async function joinHostedP2PRoom(params: JoinP2PParams): Promise<{
  auth: SessionAuth;
  initialState: RoomStatePayload;
  transport: RoomTransport;
}> {
  const roomCode = params.roomId.trim().toUpperCase();
  if (!roomCode) {
    throw new Error('Enter the room code shared by your DM.');
  }

  const peer = new Peer({
    debug: 0,
    config: { iceServers: ICE_SERVERS },
  });

  const hostPeerId = `${PEER_PREFIX}${roomCode}`;

  const { conn, auth, initialState } = await new Promise<{
    conn: DataConnection;
    auth: SessionAuth;
    initialState: RoomStatePayload;
  }>((resolve, reject) => {
    let settled = false;
    let activeConn: DataConnection | null = null;

    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        activeConn?.close();
      } catch {
        // Ignore
      }
      try {
        peer.destroy();
      } catch {
        // Ignore
      }
      reject(new Error(message));
    };

    const timer = setTimeout(() => {
      fail(`Could not reach room ${roomCode}. Verify the code and ensure the DM host tab is open.`);
    }, 12000);

    peer.once('error', (err: { type?: string; message?: string }) => {
      if (err?.type === 'peer-unavailable') {
        fail(`Room ${roomCode} was not found or the DM host is offline.`);
      } else {
        fail(err?.message || 'Unable to connect to room via WebRTC.');
      }
    });

    peer.once('open', () => {
      const conn = peer.connect(hostPeerId, { reliable: true });
      activeConn = conn;

      conn.once('open', () => {
        conn.send({
          type: 'p2p:join',
          playerName: params.playerName,
          role: params.role,
          dmPasscode: params.dmPasscode,
          color: params.color,
        });
      });

      const onInitialData = (raw: unknown) => {
        if (!raw || typeof raw !== 'object') return;
        const msg = raw as P2POutboundEnvelope;
        if (msg.type === 'p2p:joined') {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          conn.off('data', onInitialData);
          resolve({ conn, auth: msg.auth, initialState: msg.state });
        } else if (msg.type === 'p2p:error') {
          fail(msg.message);
        }
      };

      conn.on('data', onInitialData);
      conn.once('error', () => fail(`Connection error reaching room ${roomCode}.`));
      conn.once('close', () => fail(`Connection to room ${roomCode} closed.`));
    });
  });

  let currentConn: DataConnection | null = conn;
  let connected = conn.open;
  let closed = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let retryDelay = 1200;

  const listeners = new Set<(msg: ServerWsMessage) => void>();
  const connListeners = new Set<(isConnected: boolean) => void>();

  const setConnected = (next: boolean) => {
    connected = next;
    for (const fn of connListeners) fn(next);
  };

  const attachConn = (c: DataConnection) => {
    currentConn = c;
    c.on('data', (raw) => {
      if (!raw || typeof raw !== 'object') return;
      const msg = raw as P2POutboundEnvelope;
      if (msg.type === 'p2p:joined') {
        for (const fn of listeners) fn({ type: 'room:state', state: msg.state });
        return;
      }
      if (msg.type === 'p2p:error') {
        for (const fn of listeners) fn({ type: 'error', message: msg.message });
        return;
      }
      for (const fn of listeners) fn(msg);
    });

    const onDrop = () => {
      if (closed) return;
      setConnected(false);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        if (closed || peer.destroyed) return;
        try {
          if (peer.disconnected) peer.reconnect();
          const nextConn = peer.connect(hostPeerId, { reliable: true });
          nextConn.once('open', () => {
            retryDelay = 1200;
            setConnected(true);
            nextConn.send({
              type: 'p2p:reauth',
              roomId: auth.roomId,
              sessionToken: auth.sessionToken,
            });
          });
          attachConn(nextConn);
        } catch {
          retryDelay = Math.min(6000, retryDelay * 1.5);
        }
      }, retryDelay);
    };

    c.on('close', onDrop);
    c.on('error', onDrop);
  };

  attachConn(conn);

  const transport: RoomTransport = {
    send: (msg: ClientWsMessage) => {
      if (currentConn && currentConn.open) {
        currentConn.send(msg);
      }
    },
    subscribe: (handler) => {
      listeners.add(handler);
      return () => {
        listeners.delete(handler);
      };
    },
    onConnectionChange: (handler) => {
      connListeners.add(handler);
      handler(connected);
      return () => {
        connListeners.delete(handler);
      };
    },
    isConnected: () => connected,
    close: () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try {
        currentConn?.close();
      } catch {
        // Ignore
      }
      try {
        peer.destroy();
      } catch {
        // Ignore
      }
    },
  };

  return { auth, initialState, transport };
}
