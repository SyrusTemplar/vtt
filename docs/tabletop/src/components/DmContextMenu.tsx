import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Compass,
  Crown,
  Globe,
  Grid3X3,
  Plus,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type { BoardToken, MapFileSummary, PlayerInfo, RoomConfig } from '../types';
import type { DmContextMenuRequest } from './BoardCanvas';
import { MAP_PRESETS, PLAYER_COLORS, resolveStaticAssetUrl, TOKEN_PRESETS } from '../constants/presets';
import { gridToChessCoord } from '../utils/mapConfigParser';
import { listStaticPremadeMaps } from '../utils/staticMaps';

type ContextView = 'menu' | 'import' | 'assign' | 'board' | 'jump';

interface DmContextMenuProps {
  context: DmContextMenuRequest;
  room: RoomConfig;
  players: PlayerInfo[];
  tokens: BoardToken[];
  onClose: () => void;
  onCreateToken: (token: {
    name: string;
    imageUrl: string;
    gridX: number;
    gridY: number;
    sizeCells: number;
    ownerPlayerId: string | null;
    ringColor: string;
    hpCurrent: number;
    hpMax: number;
    initiative: number;
    notes: string;
  }) => void;
  onUpdateToken: (
    tokenId: string,
    patch: Partial<{
      ownerPlayerId: string | null;
    }>
  ) => void;
  onDeleteToken: (tokenId: string) => void;
  onUpdateBoard: (
    patch: Partial<{
      name: string;
      bgImageUrl: string;
      gridCols: number;
      gridRows: number;
      cellSize: number;
      clearTokens: boolean;
    }>
  ) => void;
  onLoadMapText: (payload: { configText?: string; mapFilename?: string; configUrl?: string }) => void;
}

export const DmContextMenu: React.FC<DmContextMenuProps> = ({
  context,
  room,
  players,
  tokens,
  onClose,
  onCreateToken,
  onUpdateToken,
  onDeleteToken,
  onUpdateBoard,
  onLoadMapText,
}) => {
  const [view, setView] = useState<ContextView>('menu');
  const [premadeMaps, setPremadeMaps] = useState<MapFileSummary[]>([]);

  // Import token state (automatically uses room.cellSize as the map's set DPI)
  const [tokenName, setTokenName] = useState('New Token');
  const [tokenImageUrl, setTokenImageUrl] = useState(TOKEN_PRESETS[0].url);
  const [tokenSizeCells, setTokenSizeCells] = useState(1);
  const [tokenOwnerId, setTokenOwnerId] = useState<string>('');
  const [tokenRingColor, setTokenRingColor] = useState(TOKEN_PRESETS[0].defaultColor);
  const [tokenHp, setTokenHp] = useState(24);
  const [tokenInit, setTokenInit] = useState(12);

  // Assign player control state
  const [assignTokenId, setAssignTokenId] = useState<string>(
    context.token?.id || tokens[0]?.id || ''
  );

  // Change map background / grid dimensions / DPI state
  const [bgImageUrl, setBgImageUrl] = useState(room.bgImageUrl);
  const [gridCols, setGridCols] = useState(room.gridCols);
  const [gridRows, setGridRows] = useState(room.gridRows);
  const [squareDpi, setSquareDpi] = useState(room.cellSize);

  // Jump DM & players to another map state
  const [remoteTxtUrl, setRemoteTxtUrl] = useState('');
  const [jumpName, setJumpName] = useState(room.name);
  const [jumpBgUrl, setJumpBgUrl] = useState(room.bgImageUrl);
  const [jumpCols, setJumpCols] = useState(room.gridCols);
  const [jumpRows, setJumpRows] = useState(room.gridRows);
  const [jumpDpi, setJumpDpi] = useState(room.cellSize);
  const [clearTokensOnJump, setClearTokensOnJump] = useState(true);

  useEffect(() => {
    setView('menu');
    setAssignTokenId(context.token?.id || tokens[0]?.id || '');
  }, [context, tokens]);

  useEffect(() => {
    if (view === 'jump' && premadeMaps.length === 0) {
      listStaticPremadeMaps()
        .then(({ summaries }) => setPremadeMaps(summaries))
        .catch(() => {});
    }
  }, [view, premadeMaps.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const chessCoord = gridToChessCoord(context.gridX, context.gridY);
  const activeAssignToken = tokens.find((t) => t.id === assignTokenId) ?? null;

  // Viewport-safe popover position (supports both desktop right-click and tablet long-press)
  const menuW = view === 'menu' ? 300 : 370;
  const estH = view === 'menu' ? 340 : 480;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.max(12, Math.min(context.clientX, vw - menuW - 12));
  const top = Math.max(12, Math.min(context.clientY, vh - estH - 12));

  const handleImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const maxX = Math.max(0, room.gridCols - tokenSizeCells);
    const maxY = Math.max(0, room.gridRows - tokenSizeCells);
    onCreateToken({
      name: tokenName.trim() || 'New Token',
      imageUrl: tokenImageUrl.trim(),
      gridX: Math.min(context.gridX, maxX),
      gridY: Math.min(context.gridY, maxY),
      sizeCells: tokenSizeCells,
      ownerPlayerId: tokenOwnerId || null,
      ringColor: tokenRingColor,
      hpCurrent: Math.max(1, Number(tokenHp) || 20),
      hpMax: Math.max(1, Number(tokenHp) || 20),
      initiative: Number(tokenInit) || 0,
      notes: '',
    });
    onClose();
  };

  const handleApplyBoardSettings = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateBoard({
      bgImageUrl: bgImageUrl.trim(),
      gridCols,
      gridRows,
      cellSize: squareDpi,
    });
    onClose();
  };

  const handleJumpCustomMap = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateBoard({
      name: jumpName.trim() || room.name,
      bgImageUrl: jumpBgUrl.trim(),
      gridCols: jumpCols,
      gridRows: jumpRows,
      cellSize: jumpDpi,
      clearTokens: clearTokensOnJump,
    });
    onClose();
  };

  const handleUploadJumpTxt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    onLoadMapText({ configText: text });
    e.target.value = '';
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50"
      onClick={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="DM Map Actions"
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.stopPropagation()}
        style={{ left, top, width: Math.min(menuW, vw - 24) }}
        className="fixed rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] shadow-2xl text-[var(--color-font)] overflow-hidden max-h-[82dvh] flex flex-col"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--color-border)] bg-[var(--color-background-nav)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {view !== 'menu' && (
              <button
                type="button"
                onClick={() => setView('menu')}
                aria-label="Back to menu"
                className="p-1 rounded hover:bg-[var(--color-background-subnav)] text-[var(--color-font)] cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <div className="text-xs font-bold text-[var(--color-accent)] truncate">
                {view === 'menu' && (context.token ? context.token.name : `Square ${chessCoord}`)}
                {view === 'import' && `Import Token at ${chessCoord}`}
                {view === 'assign' && 'Assign Token Control'}
                {view === 'board' && 'Map Background, Grid & DPI'}
                {view === 'jump' && 'Jump Table to Another Map'}
              </div>
              <div className="text-[11px] font-mono-tabular text-[var(--color-font-muted)] truncate">
                {context.token ? `Cell ${chessCoord} · ` : ''}Map DPI {room.cellSize}px
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="p-1 rounded text-[var(--color-font)] hover:bg-[var(--color-background-subnav)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-3 space-y-2">
          {view === 'menu' && (
            <>
              <button
                type="button"
                onClick={() => setView('import')}
                className="w-full min-h-[42px] px-3 py-2.5 rounded-lg bg-[var(--color-input)] hover:border-[var(--color-accent)] border border-[var(--color-border)] flex items-center gap-3 text-left transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[var(--color-accent)] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--color-font)]">
                    Import Token at {chessCoord}
                  </div>
                  <div className="text-[11px] text-[var(--color-font-muted)]">
                    Scaled to active map DPI ({room.cellSize} px/sq)
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setView('assign')}
                className="w-full min-h-[42px] px-3 py-2.5 rounded-lg bg-[var(--color-input)] hover:border-[var(--color-accent)] border border-[var(--color-border)] flex items-center gap-3 text-left transition-colors cursor-pointer"
              >
                <UserCheck className="w-4 h-4 text-[var(--color-accent)] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--color-font)]">
                    Assign Token Control to Player
                  </div>
                  <div className="text-[11px] text-[var(--color-font-muted)] truncate">
                    {context.token
                      ? `Target: ${context.token.name}`
                      : `${tokens.length} tokens on board`}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setView('board')}
                className="w-full min-h-[42px] px-3 py-2.5 rounded-lg bg-[var(--color-input)] hover:border-[var(--color-accent)] border border-[var(--color-border)] flex items-center gap-3 text-left transition-colors cursor-pointer"
              >
                <Grid3X3 className="w-4 h-4 text-[var(--color-accent)] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--color-font)]">
                    Map Background, Grid &amp; DPI
                  </div>
                  <div className="text-[11px] font-mono-tabular text-[var(--color-font-muted)]">
                    {room.gridCols} cols × {room.gridRows} rows · {room.cellSize} DPI
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setView('jump')}
                className="w-full min-h-[42px] px-3 py-2.5 rounded-lg bg-[var(--color-input)] hover:border-[var(--color-accent)] border border-[var(--color-border)] flex items-center gap-3 text-left transition-colors cursor-pointer"
              >
                <Compass className="w-4 h-4 text-[var(--color-accent)] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--color-font)]">
                    Jump DM &amp; Players to Another Map
                  </div>
                  <div className="text-[11px] text-[var(--color-font-muted)]">
                    Load .txt preset, remote URL, or new map
                  </div>
                </div>
              </button>

              {context.token && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteToken(context.token!.id);
                    onClose();
                  }}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[var(--color-danger-bg)] border border-[var(--color-danger-border)] text-xs font-semibold text-[var(--color-danger-text)] flex items-center gap-2.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">Remove {context.token.name}</span>
                </button>
              )}
            </>
          )}

          {view === 'import' && (
            <form onSubmit={handleImportSubmit} className="space-y-3 p-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                {TOKEN_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setTokenImageUrl(preset.url);
                      setTokenRingColor(preset.defaultColor);
                      if (tokenName === 'New Token' || TOKEN_PRESETS.some((p) => p.label === tokenName)) {
                        setTokenName(preset.label);
                      }
                    }}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded border text-[11px] cursor-pointer ${
                      tokenImageUrl === preset.url
                        ? 'bg-[var(--color-secret-bg)] border-[var(--color-accent)] text-[var(--color-accent)] font-semibold'
                        : 'bg-[var(--color-input)] border-[var(--color-border)] text-[var(--color-font)]'
                    }`}
                  >
                    <img
                      src={resolveStaticAssetUrl(preset.url)}
                      alt={preset.label}
                      referrerPolicy="no-referrer"
                      className="w-4 h-4 rounded-full object-cover"
                    />
                    <span>{preset.label.split(' ')[0]}</span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Token Name</label>
                  <input
                    type="text"
                    required
                    value={tokenName}
                    onChange={(e) => setTokenName(e.target.value)}
                    className="w-full px-2.5 py-2 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs text-[var(--color-font)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Assign Control</label>
                  <select
                    value={tokenOwnerId}
                    onChange={(e) => setTokenOwnerId(e.target.value)}
                    className="w-full px-2 py-2 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs text-[var(--color-font)]"
                  >
                    <option value="">DM Controlled</option>
                    {players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">
                  Token Image URL (remote web link)
                </label>
                <input
                  type="text"
                  required
                  value={tokenImageUrl}
                  onChange={(e) => setTokenImageUrl(e.target.value)}
                  placeholder="https://example.com/token.png"
                  className="w-full px-2.5 py-2 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">
                    Size (@ {room.cellSize} DPI)
                  </label>
                  <select
                    value={tokenSizeCells}
                    onChange={(e) => setTokenSizeCells(Number(e.target.value))}
                    className="w-full px-2 py-2 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                  >
                    <option value={1}>1×1 ({room.cellSize}px)</option>
                    <option value={2}>2×2 ({room.cellSize * 2}px)</option>
                    <option value={3}>3×3 ({room.cellSize * 3}px)</option>
                    <option value={4}>4×4 ({room.cellSize * 4}px)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">HP</label>
                  <input
                    type="number"
                    min={1}
                    value={tokenHp}
                    onChange={(e) => setTokenHp(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Init</label>
                  <input
                    type="number"
                    value={tokenInit}
                    onChange={(e) => setTokenInit(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1.5">
                  {PLAYER_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setTokenRingColor(hex)}
                      className={`w-5 h-5 rounded-full border cursor-pointer ${
                        tokenRingColor === hex ? 'border-[var(--color-accent)] scale-110' : 'border-transparent opacity-70'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Color ${hex}`}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-xs font-semibold text-[var(--color-accent-contrast)] whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Place at {chessCoord}
                </button>
              </div>
            </form>
          )}

          {view === 'assign' && (
            <div className="space-y-3 p-1">
              {tokens.length === 0 ? (
                <div className="py-4 text-center space-y-2">
                  <p className="text-xs text-[var(--color-font-muted)]">No tokens on the board yet.</p>
                  <button
                    type="button"
                    onClick={() => setView('import')}
                    className="px-3 py-1.5 rounded bg-[var(--color-accent)] text-xs font-semibold text-[var(--color-accent-contrast)] cursor-pointer"
                  >
                    Import Token at {chessCoord}
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Target Token</label>
                    <select
                      value={activeAssignToken?.id || ''}
                      onChange={(e) => setAssignTokenId(e.target.value)}
                      className="w-full px-2.5 py-2 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs text-[var(--color-font)]"
                    >
                      {tokens.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({gridToChessCoord(t.gridX, t.gridY)})
                        </option>
                      ))}
                    </select>
                  </div>

                  {activeAssignToken && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] text-[var(--color-font-muted)]">
                        Click a player to grant movement control:
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateToken(activeAssignToken.id, { ownerPlayerId: null });
                          onClose();
                        }}
                        className={`w-full min-h-[40px] px-3 py-2 rounded-lg border flex items-center justify-between text-xs cursor-pointer ${
                          activeAssignToken.ownerPlayerId === null
                            ? 'bg-[var(--color-secret-bg)] border-[var(--color-accent)] text-[var(--color-accent)] font-semibold'
                            : 'bg-[var(--color-input)] border-[var(--color-border)] text-[var(--color-font)] hover:border-[var(--color-accent)]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <Crown className="w-3.5 h-3.5 text-[var(--color-accent)]" />
                          DM Controlled (Default)
                        </span>
                        {activeAssignToken.ownerPlayerId === null && <Check className="w-4 h-4" />}
                      </button>

                      {players.map((p) => {
                        const isOwner = activeAssignToken.ownerPlayerId === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              onUpdateToken(activeAssignToken.id, { ownerPlayerId: p.id });
                              onClose();
                            }}
                            className={`w-full min-h-[40px] px-3 py-2 rounded-lg border flex items-center justify-between text-xs cursor-pointer ${
                              isOwner
                                ? 'bg-[var(--color-secret-bg)] border-[var(--color-accent)] text-[var(--color-accent)] font-semibold'
                                : 'bg-[var(--color-input)] border-[var(--color-border)] text-[var(--color-font)] hover:border-[var(--color-accent)]'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: p.color }}
                              />
                              <span className="truncate">{p.name}</span>
                              <span className="text-[10px] text-[var(--color-font-muted)]">
                                {p.role === 'dm' ? 'DM' : p.isOnline ? 'Online' : 'Away'}
                              </span>
                            </span>
                            {isOwner && <Check className="w-4 h-4 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {view === 'board' && (
            <form onSubmit={handleApplyBoardSettings} className="space-y-3 p-1">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] text-[var(--color-font-muted)]">Map Background Link</label>
                  <button
                    type="button"
                    onClick={() => setBgImageUrl(MAP_PRESETS[0].url)}
                    className="text-[11px] text-[var(--color-accent)] hover:underline cursor-pointer"
                  >
                    Starter Map
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={bgImageUrl}
                  onChange={(e) => setBgImageUrl(e.target.value)}
                  placeholder="https://example.com/battlemap.jpg"
                  className="w-full px-2.5 py-2 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Columns</label>
                  <input
                    type="number"
                    min={4}
                    max={52}
                    value={gridCols}
                    onChange={(e) => setGridCols(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Rows</label>
                  <input
                    type="number"
                    min={4}
                    max={40}
                    value={gridRows}
                    onChange={(e) => setGridRows(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">DPI (px/sq)</label>
                  <input
                    type="number"
                    min={28}
                    max={160}
                    value={squareDpi}
                    onChange={(e) => setSquareDpi(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-xs font-semibold text-[var(--color-accent-contrast)] cursor-pointer"
              >
                Apply Map Changes for All Players
              </button>
            </form>
          )}

          {view === 'jump' && (
            <div className="space-y-3.5 p-1">
              {premadeMaps.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[var(--color-font-muted)]">
                    Premade maps/ Files
                  </div>
                  {premadeMaps.map((m) => (
                    <div
                      key={m.filename}
                      className="p-2 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-mono-tabular font-semibold text-[var(--color-accent)] truncate">
                          {m.filename}
                        </div>
                        <div className="text-[10px] text-[var(--color-font-muted)] truncate">
                          {m.roomName} · {m.gridCols}×{m.gridRows} · {m.squareDpi} DPI
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onLoadMapText({ mapFilename: m.filename });
                          onClose();
                        }}
                        className="px-2.5 py-1.5 rounded bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-[11px] font-semibold text-[var(--color-accent-contrast)] whitespace-nowrap cursor-pointer shrink-0"
                      >
                        Jump All
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="border-t border-[var(--color-border)] pt-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[var(--color-font-muted)]">
                    Remote or Local .txt Map
                  </span>
                  <label className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--color-input)] border border-[var(--color-border)] hover:border-[var(--color-accent)] text-[11px] text-[var(--color-font)] cursor-pointer">
                    <Upload className="w-3 h-3 text-[var(--color-accent)]" />
                    <span>Upload .txt</span>
                    <input
                      type="file"
                      accept=".txt,text/plain"
                      onChange={handleUploadJumpTxt}
                      className="hidden"
                    />
                  </label>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <Globe className="w-3 h-3 text-[var(--color-font-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="url"
                      value={remoteTxtUrl}
                      onChange={(e) => setRemoteTxtUrl(e.target.value)}
                      placeholder="https://example.com/map.txt"
                      className="w-full pl-7 pr-2 py-1.5 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!remoteTxtUrl.trim()}
                    onClick={() => {
                      onLoadMapText({ configUrl: remoteTxtUrl.trim() });
                      onClose();
                    }}
                    className="px-2.5 py-1.5 rounded bg-[var(--color-background-nav)] hover:bg-[var(--color-background-subnav)] disabled:opacity-40 border border-[var(--color-border)] text-[11px] font-medium text-[var(--color-font)] whitespace-nowrap cursor-pointer shrink-0"
                  >
                    Jump URL
                  </button>
                </div>
              </div>

              <form onSubmit={handleJumpCustomMap} className="border-t border-[var(--color-border)] pt-2.5 space-y-2">
                <div className="text-[11px] font-semibold text-[var(--color-font-muted)]">
                  Or Jump to Custom Battlemap URL
                </div>
                <input
                  type="text"
                  required
                  value={jumpName}
                  onChange={(e) => setJumpName(e.target.value)}
                  placeholder="Destination map title"
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs text-[var(--color-font)]"
                />
                <input
                  type="text"
                  required
                  value={jumpBgUrl}
                  onChange={(e) => setJumpBgUrl(e.target.value)}
                  placeholder="https://example.com/new-map.jpg"
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    min={4}
                    max={52}
                    value={jumpCols}
                    onChange={(e) => setJumpCols(Number(e.target.value))}
                    aria-label="Columns"
                    title="Columns"
                    className="w-full px-2 py-1.5 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                  />
                  <input
                    type="number"
                    min={4}
                    max={40}
                    value={jumpRows}
                    onChange={(e) => setJumpRows(Number(e.target.value))}
                    aria-label="Rows"
                    title="Rows"
                    className="w-full px-2 py-1.5 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                  />
                  <input
                    type="number"
                    min={28}
                    max={160}
                    value={jumpDpi}
                    onChange={(e) => setJumpDpi(Number(e.target.value))}
                    aria-label="DPI"
                    title="DPI"
                    className="w-full px-2 py-1.5 rounded bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                  />
                </div>
                <label className="flex items-center gap-2 text-[11px] text-[var(--color-font)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={clearTokensOnJump}
                    onChange={(e) => setClearTokensOnJump(e.target.checked)}
                    className="accent-[var(--color-accent)]"
                  />
                  <span>Clear existing tokens on jump</span>
                </label>
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-xs font-semibold text-[var(--color-accent-contrast)] cursor-pointer"
                >
                  Jump DM &amp; Players Here
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
