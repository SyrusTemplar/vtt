import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, FileText, Globe, Grid3X3, GripVertical, Plus, Trash2, Upload, Users, X } from 'lucide-react';
import type { BoardToken, MapFileSummary, PlayerInfo, RoomConfig } from '../types';
import { MAP_PRESETS, PLAYER_COLORS, resolveStaticAssetUrl, TOKEN_PRESETS } from '../constants/presets';
import { chessCoordToGrid, gridToChessCoord, serializeMapConfigText } from '../utils/mapConfigParser';
import { listStaticPremadeMaps } from '../utils/staticMaps';
import { setActiveDragToken, TOKEN_DRAG_MIME, type DragNewTokenPayload } from '../utils/tokenDrag';

interface DmPanelProps {
  isOpen: boolean;
  onClose: () => void;
  room: RoomConfig;
  players: PlayerInfo[];
  tokens: BoardToken[];
  selectedToken: BoardToken | null;
  dmPasscode?: string;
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
      gridColor: string;
      gridOpacity: number;
    }>
  ) => void;
  onLoadMapText: (payload: { configText?: string; mapFilename?: string; configUrl?: string }) => void;
  onDownloadMapText: () => void;
}

export const DmPanel: React.FC<DmPanelProps> = ({
  isOpen,
  onClose,
  room,
  players,
  tokens,
  selectedToken,
  dmPasscode,
  onCreateToken,
  onUpdateToken,
  onDeleteToken,
  onUpdateBoard,
  onLoadMapText,
  onDownloadMapText,
}) => {
  const [activeTab, setActiveTab] = useState<'tokens' | 'board' | 'textfile'>('tokens');
  const [premadeMaps, setPremadeMaps] = useState<MapFileSummary[]>([]);
  const [textDraft, setTextDraft] = useState('');
  const [remoteTxtUrl, setRemoteTxtUrl] = useState('');
  const [copiedText, setCopiedText] = useState(false);

  // New Token Form (using chessboard coordinate string)
  const [newName, setNewName] = useState('Goblin Skirmisher');
  const [newImageUrl, setNewImageUrl] = useState(TOKEN_PRESETS[2].url);
  const [newSizeCells, setNewSizeCells] = useState(1);
  const [newOwnerId, setNewOwnerId] = useState<string>('');
  const [newRingColor, setNewRingColor] = useState('#ef4444');
  const [newHp, setNewHp] = useState(18);
  const [newInit, setNewInit] = useState(12);
  const [newChessCoord, setNewChessCoord] = useState('I6');
  const [newNotes, setNewNotes] = useState('');

  // Selected Token Edit state
  const [editName, setEditName] = useState('');
  const [editImageUrl, setEditImageUrl] = useState('');
  const [editOwnerId, setEditOwnerId] = useState('');
  const [editRingColor, setEditRingColor] = useState('#3b82f6');
  const [editSizeCells, setEditSizeCells] = useState(1);
  const [editChessCoord, setEditChessCoord] = useState('A1');
  const [editHpCurrent, setEditHpCurrent] = useState(20);
  const [editHpMax, setEditHpMax] = useState(20);
  const [editInit, setEditInit] = useState(10);
  const [editNotes, setEditNotes] = useState('');

  // Board Settings state
  const [roomTitle, setRoomTitle] = useState(room.name);
  const [bgImageUrl, setBgImageUrl] = useState(room.bgImageUrl);
  const [gridCols, setGridCols] = useState(room.gridCols);
  const [gridRows, setGridRows] = useState(room.gridRows);
  const [squareDpi, setSquareDpi] = useState(room.cellSize);
  const [gridColor, setGridColor] = useState(room.gridColor);
  const [gridOpacity, setGridOpacity] = useState(room.gridOpacity);

  useEffect(() => {
    setRoomTitle(room.name);
    setBgImageUrl(room.bgImageUrl);
    setGridCols(room.gridCols);
    setGridRows(room.gridRows);
    setSquareDpi(room.cellSize);
    setGridColor(room.gridColor);
    setGridOpacity(room.gridOpacity);
  }, [room]);

  useEffect(() => {
    if (selectedToken) {
      setEditName(selectedToken.name);
      setEditImageUrl(selectedToken.imageUrl);
      setEditOwnerId(selectedToken.ownerPlayerId || '');
      setEditRingColor(selectedToken.ringColor);
      setEditSizeCells(selectedToken.sizeCells);
      setEditChessCoord(gridToChessCoord(selectedToken.gridX, selectedToken.gridY));
      setEditHpCurrent(selectedToken.hpCurrent);
      setEditHpMax(selectedToken.hpMax);
      setEditInit(selectedToken.initiative);
      setEditNotes(selectedToken.notes);
    }
  }, [selectedToken]);

  useEffect(() => {
    if (isOpen && activeTab === 'textfile') {
      setTextDraft(serializeMapConfigText(room, tokens));
      listStaticPremadeMaps()
        .then(({ summaries }) => setPremadeMaps(summaries))
        .catch(() => {});
    }
  }, [isOpen, activeTab, room, tokens]);

  if (!isOpen) return null;

  const handleSpawnToken = (e: React.FormEvent) => {
    e.preventDefault();
    const pos = chessCoordToGrid(
      newChessCoord,
      Math.max(1, room.gridCols - newSizeCells + 1),
      Math.max(1, room.gridRows - newSizeCells + 1)
    );
    onCreateToken({
      name: newName,
      imageUrl: newImageUrl,
      gridX: pos.gridX,
      gridY: pos.gridY,
      sizeCells: newSizeCells,
      ownerPlayerId: newOwnerId || null,
      ringColor: newRingColor,
      hpCurrent: newHp,
      hpMax: newHp,
      initiative: newInit,
      notes: newNotes,
    });
  };

  const handleSaveSelectedToken = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedToken) return;
    const pos = chessCoordToGrid(
      editChessCoord,
      Math.max(1, room.gridCols - editSizeCells + 1),
      Math.max(1, room.gridRows - editSizeCells + 1)
    );
    onUpdateToken(selectedToken.id, {
      name: editName,
      imageUrl: editImageUrl,
      ownerPlayerId: editOwnerId || null,
      ringColor: editRingColor,
      sizeCells: editSizeCells,
      gridX: pos.gridX,
      gridY: pos.gridY,
      hpCurrent: editHpCurrent,
      hpMax: editHpMax,
      initiative: editInit,
      notes: editNotes,
    });
  };

  const handleSaveBoardConfig = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateBoard({
      name: roomTitle,
      bgImageUrl,
      gridCols,
      gridRows,
      cellSize: squareDpi,
      gridColor,
      gridOpacity,
    });
  };

  const handleUploadLocalTxt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setTextDraft(text);
    onLoadMapText({ configText: text });
    e.target.value = '';
  };

  const handleCopyText = () => {
    const currentText = textDraft || serializeMapConfigText(room, tokens);
    navigator.clipboard?.writeText(currentText).catch(() => {});
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 1800);
  };

  const startTokenDrag = (e: React.DragEvent, payload: DragNewTokenPayload) => {
    setActiveDragToken(payload);
    try {
      const json = JSON.stringify(payload);
      e.dataTransfer.setData(TOKEN_DRAG_MIME, json);
      e.dataTransfer.setData('text/plain', json);
      e.dataTransfer.effectAllowed = 'copy';
    } catch {
      // Fallback relies on in-memory activeDragToken
    }
  };

  const buildCustomDragPayload = (): DragNewTokenPayload => ({
    name: newName.trim() || 'Token',
    imageUrl: newImageUrl.trim() || TOKEN_PRESETS[0].url,
    sizeCells: Math.max(1, Math.min(4, Number(newSizeCells) || 1)),
    ownerPlayerId: newOwnerId || null,
    ringColor: newRingColor,
    hpCurrent: Math.max(1, Number(newHp) || 20),
    hpMax: Math.max(1, Number(newHp) || 20),
    initiative: Number(newInit) || 0,
    notes: newNotes.trim(),
  });

  return (
    <div className="fixed inset-y-0 left-0 z-40 w-full max-w-md bg-[var(--color-surface)] border-r border-[var(--color-border)] shadow-2xl flex flex-col text-[var(--color-font)]">
      {/* Header */}
      <div className="px-5 py-4 border-b border-[var(--color-border)] bg-[var(--color-background-nav)] flex items-center justify-between gap-4 shrink-0">
        <div>
          <h2 className="font-display text-lg font-bold text-[var(--color-accent)]">DM Manager</h2>
          {dmPasscode && (
            <p className="text-xs text-[var(--color-font-muted)] font-mono-tabular mt-0.5">
              DM Passcode: <span className="text-[var(--color-font)] font-semibold">{dmPasscode}</span>
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close DM panel"
          className="p-2 rounded-lg text-[var(--color-font)] hover:bg-[var(--color-background-subnav)] transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Tabs */}
      <div className="px-5 py-2.5 border-b border-[var(--color-border)] bg-[var(--color-background-primary)] shrink-0">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)]">
          <button
            type="button"
            onClick={() => setActiveTab('tokens')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'tokens'
                ? 'bg-[var(--color-accent)] text-[var(--color-accent-contrast)] font-semibold'
                : 'text-[var(--color-font-muted)] hover:text-[var(--color-font)]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Tokens ({tokens.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('board')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'board'
                ? 'bg-[var(--color-accent)] text-[var(--color-accent-contrast)] font-semibold'
                : 'text-[var(--color-font-muted)] hover:text-[var(--color-font)]'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            Grid &amp; Map
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('textfile')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'textfile'
                ? 'bg-[var(--color-accent)] text-[var(--color-accent-contrast)] font-semibold'
                : 'text-[var(--color-font-muted)] hover:text-[var(--color-font)]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Text (.txt)
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {activeTab === 'tokens' && (
          <>
            {selectedToken && (
              <form
                onSubmit={handleSaveSelectedToken}
                className="p-4 rounded-xl bg-[var(--color-input)] border border-[var(--color-accent)] space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--color-accent)]">
                    Selected: {selectedToken.name}
                  </h3>
                  <button
                    type="button"
                    onClick={() => onDeleteToken(selectedToken.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs text-red-500 hover:bg-[var(--color-danger-bg)] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Name</label>
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-xs text-[var(--color-font)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Assigned Player</label>
                    <select
                      value={editOwnerId}
                      onChange={(e) => setEditOwnerId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-xs text-[var(--color-font)]"
                    >
                      <option value="">DM Controlled</option>
                      {players.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.role === 'dm' ? 'DM' : 'Player'})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">
                    Token Image URL (remote web URL)
                  </label>
                  <input
                    type="text"
                    required
                    value={editImageUrl}
                    onChange={(e) => setEditImageUrl(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                  />
                </div>

                <div className="grid grid-cols-5 gap-2">
                  <div>
                    <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Cell</label>
                    <input
                      type="text"
                      value={editChessCoord}
                      onChange={(e) => setEditChessCoord(e.target.value.toUpperCase())}
                      placeholder="E6"
                      className="w-full px-2 py-1.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-xs font-mono-tabular uppercase text-[var(--color-font)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">HP</label>
                    <input
                      type="number"
                      value={editHpCurrent}
                      onChange={(e) => setEditHpCurrent(Number(e.target.value))}
                      className="w-full px-2 py-1.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Max</label>
                    <input
                      type="number"
                      min={1}
                      value={editHpMax}
                      onChange={(e) => setEditHpMax(Number(e.target.value))}
                      className="w-full px-2 py-1.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Init</label>
                    <input
                      type="number"
                      value={editInit}
                      onChange={(e) => setEditInit(Number(e.target.value))}
                      className="w-full px-2 py-1.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Size</label>
                    <select
                      value={editSizeCells}
                      onChange={(e) => setEditSizeCells(Number(e.target.value))}
                      className="w-full px-1.5 py-1.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                    >
                      <option value={1}>1×1</option>
                      <option value={2}>2×2</option>
                      <option value={3}>3×3</option>
                      <option value={4}>4×4</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-1.5">
                    {PLAYER_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setEditRingColor(hex)}
                        className={`w-5 h-5 rounded-full border ${
                          editRingColor === hex ? 'border-[var(--color-accent)] scale-110' : 'border-transparent opacity-70'
                        }`}
                        style={{ backgroundColor: hex }}
                        aria-label={`Color ${hex}`}
                      />
                    ))}
                  </div>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-md bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-xs font-semibold text-[var(--color-accent-contrast)] whitespace-nowrap cursor-pointer"
                  >
                    Apply Changes
                  </button>
                </div>
              </form>
            )}

            <form onSubmit={handleSpawnToken} className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--color-accent)]">Add Token to Board</h3>
                <span className="text-[11px] text-[var(--color-font-muted)]">Click or drag onto map</span>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {TOKEN_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    draggable
                    title="Click to load preset or drag onto the battle map"
                    onDragStart={(e) =>
                      startTokenDrag(e, {
                        name: preset.label,
                        imageUrl: preset.url,
                        sizeCells: 1,
                        ownerPlayerId: null,
                        ringColor: preset.defaultColor,
                        hpCurrent: 24,
                        hpMax: 24,
                        initiative: 12,
                        notes: '',
                      })
                    }
                    onDragEnd={() => setActiveDragToken(null)}
                    onClick={() => {
                      setNewImageUrl(preset.url);
                      setNewRingColor(preset.defaultColor);
                    }}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs transition-colors cursor-grab active:cursor-grabbing ${
                      newImageUrl === preset.url
                        ? 'bg-[var(--color-secret-bg)] border-[var(--color-accent)] text-[var(--color-accent)] font-semibold'
                        : 'bg-[var(--color-input)] border-[var(--color-border)] text-[var(--color-font)] hover:border-[var(--color-accent)]'
                    }`}
                  >
                    <GripVertical className="w-3 h-3 text-[var(--color-font-muted)] shrink-0" />
                    <img
                      src={resolveStaticAssetUrl(preset.url)}
                      alt={preset.label}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      className="w-4 h-4 rounded-full object-cover"
                    />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Token Name</label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-xs text-[var(--color-font)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Assign Owner</label>
                  <select
                    value={newOwnerId}
                    onChange={(e) => setNewOwnerId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-xs text-[var(--color-font)]"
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
                  Remotely Hosted Token Image Link
                </label>
                <input
                  type="text"
                  required
                  value={newImageUrl}
                  onChange={(e) => setNewImageUrl(e.target.value)}
                  placeholder="https://example.com/character-token.png"
                  className="w-full px-3 py-2 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                />
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Location (e.g. I6)</label>
                  <input
                    type="text"
                    required
                    value={newChessCoord}
                    onChange={(e) => setNewChessCoord(e.target.value.toUpperCase())}
                    placeholder="I6"
                    className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular uppercase text-[var(--color-font)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">HP</label>
                  <input
                    type="number"
                    min={1}
                    value={newHp}
                    onChange={(e) => setNewHp(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Init</label>
                  <input
                    type="number"
                    value={newInit}
                    onChange={(e) => setNewInit(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--color-font-muted)] mb-1">Size</label>
                  <select
                    value={newSizeCells}
                    onChange={(e) => setNewSizeCells(Number(e.target.value))}
                    className="w-full px-2 py-2 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                  >
                    <option value={1}>1×1</option>
                    <option value={2}>2×2</option>
                    <option value={3}>3×3</option>
                    <option value={4}>4×4</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                <div className="flex items-center gap-1.5">
                  {PLAYER_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setNewRingColor(hex)}
                      className={`w-6 h-6 rounded-full border ${
                        newRingColor === hex ? 'border-[var(--color-accent)] scale-110' : 'border-transparent opacity-70'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Ring color ${hex}`}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <div
                    draggable
                    onDragStart={(e) => startTokenDrag(e, buildCustomDragPayload())}
                    onDragEnd={() => setActiveDragToken(null)}
                    title="Drag this custom token onto any battle map square"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] hover:border-[var(--color-accent)] text-xs font-medium text-[var(--color-accent)] cursor-grab active:cursor-grabbing whitespace-nowrap select-none"
                  >
                    <GripVertical className="w-3.5 h-3.5 text-[var(--color-accent)]" />
                    <span>Drag to Map</span>
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-xs font-semibold text-[var(--color-accent-contrast)] whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Place Token
                  </button>
                </div>
              </div>
            </form>
          </>
        )}

        {activeTab === 'board' && (
          <form onSubmit={handleSaveBoardConfig} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--color-font)] mb-1.5">Room Name</label>
              <input
                type="text"
                required
                value={roomTitle}
                onChange={(e) => setRoomTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-sm text-[var(--color-font)]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[var(--color-font)]">
                  Battlemap Link (remote URL or starter map)
                </label>
                <button
                  type="button"
                  onClick={() => setBgImageUrl(MAP_PRESETS[0].url)}
                  className="text-xs text-[var(--color-accent)] hover:underline cursor-pointer"
                >
                  Use Starter Map
                </button>
              </div>
              <input
                type="text"
                required
                value={bgImageUrl}
                onChange={(e) => setBgImageUrl(e.target.value)}
                placeholder="https://example.com/map.jpg"
                className="w-full px-3 py-2 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-[var(--color-font)] mb-1">Columns (A..)</label>
                <input
                  type="number"
                  min={4}
                  max={52}
                  value={gridCols}
                  onChange={(e) => setGridCols(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--color-font)] mb-1">Lines (1..)</label>
                <input
                  type="number"
                  min={4}
                  max={40}
                  value={gridRows}
                  onChange={(e) => setGridRows(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--color-font)] mb-1">Square DPI</label>
                <input
                  type="number"
                  min={28}
                  max={160}
                  value={squareDpi}
                  onChange={(e) => setSquareDpi(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--color-font)] mb-1">Grid Line Color</label>
                <input
                  type="color"
                  value={gridColor}
                  onChange={(e) => setGridColor(e.target.value)}
                  className="w-full h-9 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--color-font)] mb-1">
                  Grid Opacity ({Math.round(gridOpacity * 100)}%)
                </label>
                <input
                  type="range"
                  min={0}
                  max={0.85}
                  step={0.05}
                  value={gridOpacity}
                  onChange={(e) => setGridOpacity(Number(e.target.value))}
                  className="w-full mt-2 accent-[var(--color-accent)]"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-sm font-semibold text-[var(--color-accent-contrast)] transition-colors cursor-pointer"
            >
              Update Board for All Players
            </button>
          </form>
        )}

        {activeTab === 'textfile' && (
          <div className="space-y-5">
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-[var(--color-accent)]">
                Export Current Setup to Text File
              </h3>
              <p className="text-xs text-[var(--color-font-muted)]">
                Download this setup as a plain <code className="text-[var(--color-font)]">.txt</code> file to store in your <code className="text-[var(--color-font)]">maps/</code> subfolder for future sessions.
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onDownloadMapText}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-xs font-semibold text-[var(--color-accent-contrast)] whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download .txt File
                </button>
                <button
                  type="button"
                  onClick={handleCopyText}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] hover:border-[var(--color-accent)] text-xs font-medium text-[var(--color-font)] whitespace-nowrap cursor-pointer"
                >
                  {copiedText ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedText ? 'Copied' : 'Copy Text'}
                </button>
              </div>
            </div>

            <div className="border-t border-[var(--color-border)] pt-4 space-y-2.5">
              <h3 className="text-sm font-semibold text-[var(--color-accent)]">Load Remote .txt URL</h3>
              <p className="text-xs text-[var(--color-font-muted)]">
                Fetch an initialization text file hosted on an external HTTP/HTML server.
              </p>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Globe className="w-3.5 h-3.5 text-[var(--color-font-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="url"
                    value={remoteTxtUrl}
                    onChange={(e) => setRemoteTxtUrl(e.target.value)}
                    placeholder="https://example.com/maps/encounter.txt"
                    className="w-full pl-8 pr-3 py-2 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-xs font-mono-tabular text-[var(--color-font)] placeholder:text-[var(--color-font-muted)] focus:outline-none focus:border-[var(--color-accent)]"
                  />
                </div>
                <button
                  type="button"
                  disabled={!remoteTxtUrl.trim()}
                  onClick={() => onLoadMapText({ configUrl: remoteTxtUrl.trim() })}
                  className="px-3.5 py-2 rounded-lg bg-[var(--color-background-nav)] hover:bg-[var(--color-background-subnav)] disabled:opacity-40 border border-[var(--color-border)] hover:border-[var(--color-accent)] text-xs font-medium text-[var(--color-font)] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Load URL
                </button>
              </div>
            </div>

            {premadeMaps.length > 0 && (
              <div className="border-t border-[var(--color-border)] pt-4 space-y-2.5">
                <h3 className="text-sm font-semibold text-[var(--color-accent)]">Load from maps/ Subfolder</h3>
                <div className="space-y-2">
                  {premadeMaps.map((m) => (
                    <div
                      key={m.filename}
                      className="p-3 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-mono-tabular font-semibold text-[var(--color-accent)] truncate">
                          {m.filename}
                        </div>
                        <div className="text-[11px] text-[var(--color-font-muted)] truncate">
                          {m.roomName} · {m.gridCols}×{m.gridRows} · {m.squareDpi} DPI · {m.tokenCount} tokens
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onLoadMapText({ mapFilename: m.filename })}
                        className="px-3 py-1.5 rounded bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-xs font-semibold text-[var(--color-accent-contrast)] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Load
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="border-t border-[var(--color-border)] pt-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--color-accent)]">Load or Edit .txt Data</h3>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--color-input)] border border-[var(--color-border)] hover:border-[var(--color-accent)] text-xs text-[var(--color-font)] cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[var(--color-accent)]" />
                  <span>Upload .txt</span>
                  <input
                    type="file"
                    accept=".txt,text/plain"
                    onChange={handleUploadLocalTxt}
                    className="hidden"
                  />
                </label>
              </div>
              <textarea
                rows={10}
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                spellCheck={false}
                className="w-full p-3 rounded-lg bg-[var(--color-input)] border border-[var(--color-border)] text-[11px] leading-relaxed font-mono-tabular text-[var(--color-font)] focus:outline-none focus:border-[var(--color-accent)]"
              />
              <button
                type="button"
                onClick={() => onLoadMapText({ configText: textDraft })}
                className="w-full py-2.5 rounded-lg bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-xs font-semibold text-[var(--color-accent-contrast)] transition-colors cursor-pointer"
              >
                Apply Text Config to Board
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
