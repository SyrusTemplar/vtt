import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crown,
  Download,
  GripVertical,
  Lock,
  LogOut,
  MessageSquare,
  Plus,
  SlidersHorizontal,
  Unlock,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  ClientWsMessage,
  DiceCounts,
  MessageVisibility,
  RoomStatePayload,
  ServerWsMessage,
  SessionAuth,
} from '../types';
import type { RoomTransport } from '../p2p/protocol';
import { BoardCanvas, type DmContextMenuRequest } from './BoardCanvas';
import { ChatDiceSidebar } from './ChatDiceSidebar';
import { DmContextMenu } from './DmContextMenu';
import { DmPanel } from './DmPanel';
import { ThemeToggleButton } from './ThemeToggleButton';
import { resolveStaticAssetUrl, TOKEN_PRESETS } from '../constants/presets';
import { gridToChessCoord, serializeMapConfigText } from '../utils/mapConfigParser';
import { playDiceRollSound, playTokenMoveSound, playTurnAdvanceSound } from '../utils/sound';
import { setActiveDragToken, TOKEN_DRAG_MIME, type DragNewTokenPayload } from '../utils/tokenDrag';

interface GameRoomProps {
  auth: SessionAuth;
  initialState: RoomStatePayload;
  transport: RoomTransport;
  onLeaveRoom: () => void;
}

export const GameRoom: React.FC<GameRoomProps> = ({
  auth,
  initialState,
  transport,
  onLeaveRoom,
}) => {
  const [state, setState] = useState<RoomStatePayload>(initialState);
  const [peerConnected, setPeerConnected] = useState<boolean>(() => transport.isConnected());
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [dmPanelOpen, setDmPanelOpen] = useState(false);
  const [dmContext, setDmContext] = useState<DmContextMenuRequest | null>(null);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const showToast = useCallback((text: string, tone: 'info' | 'error' = 'info') => {
    setToast({ text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(id);
  }, [toast]);

  const sendMsg = useCallback(
    (msg: ClientWsMessage) => {
      if (auth.role !== 'dm' && !transport.isConnected()) {
        showToast('Reconnecting to DM host...', 'error');
        return;
      }
      transport.send(msg);
    },
    [auth.role, transport, showToast]
  );

  useEffect(() => {
    const unsubConn = transport.onConnectionChange((connected) => {
      setPeerConnected(connected);
    });

    const unsubMsgs = transport.subscribe((msg: ServerWsMessage) => {
      switch (msg.type) {
        case 'room:state':
          setState(msg.state);
          break;

        case 'players:updated':
          setState((prev) => ({ ...prev, players: msg.players }));
          break;

        case 'token:created':
          setState((prev) => {
            if (prev.tokens.some((t) => t.id === msg.token.id)) return prev;
            const nextTokens = [...prev.tokens, msg.token].sort(
              (a, b) => b.initiative - a.initiative || a.name.localeCompare(b.name)
            );
            return { ...prev, tokens: nextTokens };
          });
          break;

        case 'token:updated':
          setState((prev) => {
            const nextTokens = prev.tokens
              .map((t) => (t.id === msg.token.id ? msg.token : t))
              .sort((a, b) => b.initiative - a.initiative || a.name.localeCompare(b.name));
            return { ...prev, tokens: nextTokens };
          });
          break;

        case 'token:deleted':
          setState((prev) => ({
            ...prev,
            tokens: prev.tokens.filter((t) => t.id !== msg.tokenId),
          }));
          setSelectedTokenId((cur) => (cur === msg.tokenId ? null : cur));
          break;

        case 'board:updated':
          setState((prev) => {
            const turnChanged =
              prev.room.activeTurnIndex !== msg.room.activeTurnIndex ||
              prev.room.roundNumber !== msg.room.roundNumber;
            if (turnChanged && !mutedRef.current) {
              playTurnAdvanceSound();
            }
            return { ...prev, room: msg.room };
          });
          break;

        case 'chat:message':
          setState((prev) => {
            if (prev.messages.some((m) => m.id === msg.message.id)) return prev;
            if (msg.message.messageType === 'dice' && !mutedRef.current) {
              playDiceRollSound();
            }
            return { ...prev, messages: [...prev.messages, msg.message] };
          });
          break;

        case 'error':
          showToast(msg.message, 'error');
          break;
      }
    });

    return () => {
      unsubConn();
      unsubMsgs();
    };
  }, [transport, showToast]);

  // Warn the DM host before accidentally closing or reloading the browser tab
  useEffect(() => {
    if (auth.role !== 'dm') return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [auth.role]);

  const activeToken = useMemo(() => {
    if (state.tokens.length === 0) return null;
    return state.tokens[state.room.activeTurnIndex % state.tokens.length] ?? null;
  }, [state]);

  const selectedToken = useMemo(() => {
    if (!selectedTokenId) return null;
    return state.tokens.find((t) => t.id === selectedTokenId) ?? null;
  }, [state, selectedTokenId]);

  const handleMoveToken = useCallback(
    (tokenId: string, gridX: number, gridY: number) => {
      setState((prev) => ({
        ...prev,
        tokens: prev.tokens.map((t) => (t.id === tokenId ? { ...t, gridX, gridY } : t)),
      }));
      if (!mutedRef.current) {
        playTokenMoveSound();
      }
      sendMsg({ type: 'token:move', tokenId, gridX, gridY });
    },
    [sendMsg]
  );

  const handleDropNewToken = useCallback(
    (token: DragNewTokenPayload, gridX: number, gridY: number) => {
      if (!mutedRef.current) {
        playTokenMoveSound();
      }
      sendMsg({
        type: 'token:create',
        token: {
          ...token,
          gridX,
          gridY,
        },
      });
    },
    [sendMsg]
  );

  const handleDownloadMapText = useCallback(() => {
    const txt = serializeMapConfigText(state.room, state.tokens);
    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const slug =
      state.room.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'battlemap';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Exported ${slug}.txt`);
  }, [state, showToast]);

  const handleCopyRoomCode = () => {
    navigator.clipboard?.writeText(auth.roomId).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const isDm = auth.role === 'dm';
  const canAdvanceTurn =
    isDm || (activeToken && activeToken.ownerPlayerId === auth.playerId);
  const onlinePlayersCount = state.players.filter((p) => p.isOnline).length;
  const selectedOwner = selectedToken?.ownerPlayerId
    ? state.players.find((p) => p.id === selectedToken.ownerPlayerId)
    : null;

  return (
    <div className="h-dvh w-screen overflow-hidden bg-[var(--color-background-primary)] text-[var(--color-font)] flex flex-col">
      <header className="h-14 border-b border-[var(--color-border)] bg-[var(--color-background-nav)] px-3 sm:px-5 flex items-center justify-between gap-4 shrink-0 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-base sm:text-lg font-bold text-[var(--color-accent)] truncate max-w-[160px] sm:max-w-[240px]">
            {state.room.name}
          </span>
          <button
            type="button"
            onClick={handleCopyRoomCode}
            title="Copy room code"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--color-surface)] border border-[var(--color-border)] hover:border-[var(--color-accent)] text-xs font-mono-tabular text-[var(--color-font)] transition-colors shrink-0 cursor-pointer"
          >
            <span>{state.room.id}</span>
            {copiedCode ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[var(--color-font-muted)]" />
            )}
          </button>
          <span
            className={`hidden xl:inline-flex items-center gap-1.5 text-xs font-medium ${
              peerConnected ? 'text-[var(--color-link)]' : 'text-[var(--color-accent)]'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                peerConnected ? 'bg-[var(--color-link)]' : 'bg-[var(--color-accent)] animate-pulse'
              }`}
            />
            {peerConnected ? 'P2P Live' : 'Reconnecting'}
          </span>
        </div>

        <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)]">
          <span className="text-xs font-mono-tabular text-[var(--color-font-muted)] whitespace-nowrap">
            Round {state.room.roundNumber}
          </span>
          <span aria-hidden="true" className="text-[var(--color-font-muted)]">·</span>
          <span className="text-xs text-[var(--color-font)] font-medium truncate max-w-[160px]">
            {activeToken ? `Turn: ${activeToken.name}` : 'No Tokens'}
          </span>

          {isDm && (
            <button
              type="button"
              onClick={() => sendMsg({ type: 'turn:prev' })}
              title="Previous turn"
              className="p-1 rounded hover:bg-[var(--color-background-subnav)] text-[var(--color-font)] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
          {canAdvanceTurn && state.tokens.length > 0 && (
            <button
              type="button"
              onClick={() => sendMsg({ type: 'turn:next' })}
              title={isDm ? 'Next turn' : 'End my turn'}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-xs font-semibold text-[var(--color-accent-contrast)] whitespace-nowrap cursor-pointer"
            >
              <span>{isDm ? 'Next' : 'End Turn'}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
          {isDm && (
            <button
              type="button"
              onClick={() =>
                sendMsg({ type: 'turn:toggleLock', turnLock: !state.room.turnLock })
              }
              title={
                state.room.turnLock
                  ? 'Turn lock ON: players move only on their turn'
                  : 'Turn lock OFF: players can move their tokens freely'
              }
              className={`p-1.5 rounded border text-xs transition-colors cursor-pointer ${
                state.room.turnLock
                  ? 'bg-[var(--color-secret-bg)] border-[var(--color-accent)] text-[var(--color-accent)]'
                  : 'border-transparent text-[var(--color-font-muted)] hover:text-[var(--color-font)]'
              }`}
            >
              {state.room.turnLock ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="relative">
            <button
              type="button"
              onClick={() => setRosterOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] hover:border-[var(--color-accent)] text-xs font-medium text-[var(--color-font)] whitespace-nowrap cursor-pointer"
            >
              <Users className="w-4 h-4 text-[var(--color-font-muted)]" />
              <span className="font-mono-tabular">{onlinePlayersCount}</span>
            </button>

            {rosterOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] shadow-2xl p-3 z-50">
                <div className="text-xs font-semibold text-[var(--color-accent)] mb-2">
                  Table Roster ({state.players.length})
                </div>
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {state.players.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="text-[var(--color-font)] truncate">{p.name}</span>
                        {p.role === 'dm' && <Crown className="w-3.5 h-3.5 text-[var(--color-accent)] shrink-0" />}
                      </div>
                      <span className={p.isOnline ? 'text-[var(--color-link)] font-medium' : 'text-[var(--color-font-muted)]'}>
                        {p.isOnline ? 'Online' : 'Away'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {isDm && (
            <>
              <button
                type="button"
                onClick={handleDownloadMapText}
                title="Export board setup to .txt file"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] hover:border-[var(--color-accent)] text-xs font-medium text-[var(--color-font)] whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[var(--color-accent)]" />
                <span>Export .txt</span>
              </button>
              <button
                type="button"
                onClick={() => setDmPanelOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-xs font-semibold text-[var(--color-accent-contrast)] whitespace-nowrap cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>DM Tools</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setMobileChatOpen((v) => !v)}
            aria-label="Toggle chat and dice sidebar"
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-xs font-medium text-[var(--color-font)] cursor-pointer"
          >
            <MessageSquare className="w-4 h-4 text-[var(--color-accent)]" />
            <span>Dice &amp; Chat</span>
          </button>

          <ThemeToggleButton className="bg-[var(--color-surface)]" />

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="p-2 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-[var(--color-font)] hover:border-[var(--color-accent)] cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onLeaveRoom}
            title="Leave room"
            className="p-2 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-[var(--color-font)] hover:text-red-500 hover:border-red-500 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0 relative">
        <main className="flex-1 relative min-w-0">
          <BoardCanvas
            room={state.room}
            tokens={state.tokens}
            activeTokenId={activeToken?.id ?? null}
            selectedTokenId={selectedTokenId}
            currentPlayerId={auth.playerId}
            currentPlayerRole={auth.role}
            onSelectToken={setSelectedTokenId}
            onMoveToken={handleMoveToken}
            onDropNewToken={isDm ? handleDropNewToken : undefined}
            onDmContextMenu={isDm ? setDmContext : undefined}
          />

          {isDm && (
            <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] shadow-lg backdrop-blur-sm">
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-[var(--color-font-muted)] pr-1.5 border-r border-[var(--color-border)] whitespace-nowrap">
                <GripVertical className="w-3.5 h-3.5 text-[var(--color-accent)]" />
                Drag to map
              </span>
              {TOKEN_PRESETS.map((preset) => (
                <div
                  key={preset.label}
                  draggable
                  title={`Drag ${preset.label} onto battle map`}
                  onDragStart={(e) => {
                    const payload: DragNewTokenPayload = {
                      name: preset.label,
                      imageUrl: preset.url,
                      sizeCells: 1,
                      ownerPlayerId: null,
                      ringColor: preset.defaultColor,
                      hpCurrent: 24,
                      hpMax: 24,
                      initiative: 12,
                      notes: '',
                    };
                    setActiveDragToken(payload);
                    try {
                      const json = JSON.stringify(payload);
                      e.dataTransfer.setData(TOKEN_DRAG_MIME, json);
                      e.dataTransfer.setData('text/plain', json);
                      e.dataTransfer.effectAllowed = 'copy';
                    } catch {
                      // Fallback uses activeDragToken
                    }
                  }}
                  onDragEnd={() => setActiveDragToken(null)}
                  className="group relative w-9 h-9 rounded-full p-0.5 bg-[var(--color-input)] border-2 cursor-grab active:cursor-grabbing hover:scale-110 transition-transform select-none"
                  style={{ borderColor: preset.defaultColor }}
                >
                  <img
                    src={resolveStaticAssetUrl(preset.url)}
                    alt={preset.label}
                    draggable={false}
                    referrerPolicy="no-referrer"
                    className="w-full h-full rounded-full object-cover"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() => setDmPanelOpen(true)}
                title="Open DM token manager for custom remote token URLs"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-xs font-semibold text-[var(--color-accent-contrast)] whitespace-nowrap ml-0.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Custom</span>
              </button>
            </div>
          )}

          {selectedToken && (
            <div className="absolute top-3 right-3 z-10 flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] shadow-lg backdrop-blur-sm max-w-[360px]">
              <img
                src={resolveStaticAssetUrl(selectedToken.imageUrl)}
                alt={selectedToken.name}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover border-2 shrink-0"
                style={{ borderColor: selectedToken.ringColor }}
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--color-font)] truncate">
                  {selectedToken.name}
                </div>
                <div className="text-[11px] font-mono-tabular text-[var(--color-font-muted)]">
                  Cell {gridToChessCoord(selectedToken.gridX, selectedToken.gridY)} · HP{' '}
                  {selectedToken.hpCurrent}/{selectedToken.hpMax}
                  {selectedOwner ? ` · ${selectedOwner.name}` : ' · DM'}
                </div>
              </div>
              {isDm && (
                <button
                  type="button"
                  onClick={() => setDmPanelOpen(true)}
                  className="px-2.5 py-1 rounded bg-[var(--color-background-nav)] hover:bg-[var(--color-background-subnav)] text-xs font-medium text-[var(--color-font)] shrink-0 cursor-pointer"
                >
                  Edit
                </button>
              )}
            </div>
          )}

          <div className="md:hidden absolute top-3 left-3 z-10 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-xs">
            <span className="font-mono-tabular text-[var(--color-font-muted)]">R{state.room.roundNumber}</span>
            <span className="text-[var(--color-font)] font-medium truncate max-w-[120px]">
              {activeToken ? activeToken.name : 'Ready'}
            </span>
            {canAdvanceTurn && state.tokens.length > 0 && (
              <button
                type="button"
                onClick={() => sendMsg({ type: 'turn:next' })}
                className="px-2 py-0.5 rounded bg-[var(--color-accent)] text-[var(--color-accent-contrast)] font-semibold"
              >
                Next
              </button>
            )}
          </div>

          {toast && (
            <div
              className={`absolute bottom-16 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-lg border text-xs font-medium shadow-xl ${
                toast.tone === 'error'
                  ? 'bg-[var(--color-danger-bg)] border-[var(--color-danger-border)] text-[var(--color-danger-text)]'
                  : 'bg-[var(--color-surface)] border-[var(--color-accent)] text-[var(--color-font)]'
              }`}
            >
              {toast.text}
            </div>
          )}
        </main>

        <div className="hidden lg:block w-[360px] xl:w-[390px] shrink-0 h-full">
          <ChatDiceSidebar
            messages={state.messages}
            currentPlayerRole={auth.role}
            onSendChat={(content) => sendMsg({ type: 'chat:send', content })}
            onRollDice={(counts: DiceCounts, modifier: number, visibility: MessageVisibility, label: string) =>
              sendMsg({ type: 'dice:roll', counts, modifier, visibility, label })
            }
          />
        </div>

        {mobileChatOpen && (
          <div className="lg:hidden fixed inset-y-0 right-0 top-14 z-30 w-full max-w-sm shadow-2xl">
            <ChatDiceSidebar
              messages={state.messages}
              currentPlayerRole={auth.role}
              onSendChat={(content) => sendMsg({ type: 'chat:send', content })}
              onRollDice={(counts: DiceCounts, modifier: number, visibility: MessageVisibility, label: string) =>
                sendMsg({ type: 'dice:roll', counts, modifier, visibility, label })
              }
            />
          </div>
        )}

        {isDm && (
          <DmPanel
            isOpen={dmPanelOpen}
            onClose={() => setDmPanelOpen(false)}
            room={state.room}
            players={state.players}
            tokens={state.tokens}
            selectedToken={selectedToken}
            dmPasscode={auth.dmPasscode}
            onCreateToken={(token) => sendMsg({ type: 'token:create', token })}
            onUpdateToken={(tokenId, patch) => sendMsg({ type: 'token:update', tokenId, patch })}
            onDeleteToken={(tokenId) => sendMsg({ type: 'token:delete', tokenId })}
            onUpdateBoard={(patch) => sendMsg({ type: 'board:update', patch })}
            onLoadMapText={(payload) => sendMsg({ type: 'board:loadText', ...payload })}
            onDownloadMapText={handleDownloadMapText}
          />
        )}

        {isDm && dmContext && (
          <DmContextMenu
            context={dmContext}
            room={state.room}
            players={state.players}
            tokens={state.tokens}
            onClose={() => setDmContext(null)}
            onCreateToken={(token) => sendMsg({ type: 'token:create', token })}
            onUpdateToken={(tokenId, patch) => sendMsg({ type: 'token:update', tokenId, patch })}
            onDeleteToken={(tokenId) => sendMsg({ type: 'token:delete', tokenId })}
            onUpdateBoard={(patch) => sendMsg({ type: 'board:update', patch })}
            onLoadMapText={(payload) => sendMsg({ type: 'board:loadText', ...payload })}
          />
        )}
      </div>
    </div>
  );
};
