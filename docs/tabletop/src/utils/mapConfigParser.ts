import type { BoardToken, RoomConfig } from '../types.ts';

export interface ParsedTokenInit {
  name: string;
  imageUrl: string;
  sizeCells: number;
  gridX: number;
  gridY: number;
  ringColor: string;
  hpMax: number;
  initiative: number;
  notes: string;
}

export interface ParsedMapConfig {
  roomName: string;
  gridCols: number;
  gridRows: number;
  squareDpi: number;
  gridColor: string;
  gridOpacity: number;
  battlemapUrl: string;
  tokens: ParsedTokenInit[];
}

export function colIndexToLetters(idx: number): string {
  let n = Math.max(0, Math.floor(idx));
  let s = '';
  while (n >= 0) {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

export function lettersToColIndex(letters: string): number {
  const clean = letters.trim().toUpperCase();
  if (!/^[A-Z]+$/.test(clean)) return 0;
  let result = 0;
  for (let i = 0; i < clean.length; i++) {
    result = result * 26 + (clean.charCodeAt(i) - 64);
  }
  return result - 1;
}

export function gridToChessCoord(gridX: number, gridY: number): string {
  return `${colIndexToLetters(gridX)}${Math.max(1, Math.floor(gridY) + 1)}`;
}

export function chessCoordToGrid(coord: string, maxCols: number, maxRows: number): { gridX: number; gridY: number } {
  const trimmed = coord.trim().toUpperCase();
  const match = /^([A-Z]+)(\d+)$/.exec(trimmed);
  if (match) {
    const col = lettersToColIndex(match[1]);
    const row = parseInt(match[2], 10) - 1;
    return {
      gridX: Math.max(0, Math.min(maxCols - 1, col)),
      gridY: Math.max(0, Math.min(maxRows - 1, row)),
    };
  }
  // Fallback: support "x,y" numeric pair (1-based or 0-based)
  const numMatch = /^(\d+)\s*,\s*(\d+)$/.exec(trimmed);
  if (numMatch) {
    const col = Math.max(0, parseInt(numMatch[1], 10) - 1);
    const row = Math.max(0, parseInt(numMatch[2], 10) - 1);
    return {
      gridX: Math.max(0, Math.min(maxCols - 1, col)),
      gridY: Math.max(0, Math.min(maxRows - 1, row)),
    };
  }
  return { gridX: 0, gridY: 0 };
}

function clamp(n: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function parseMapConfigText(rawText: string): ParsedMapConfig {
  const config: ParsedMapConfig = {
    roomName: 'Tabletop Encounter',
    gridCols: 30,
    gridRows: 30,
    squareDpi: 70,
    gridColor: '#e2e8f0',
    gridOpacity: 0.28,
    battlemapUrl: 'images/battlemap_stone_keep_1796366930073.jpg',
    tokens: [],
  };

  const pendingTokens: string[] = [];
  const lines = rawText.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;

    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;

    const key = line.slice(0, eqIdx).trim().toUpperCase();
    const val = line.slice(eqIdx + 1).trim();

    switch (key) {
      case 'ROOM_NAME':
      case 'NAME':
        if (val) config.roomName = val.slice(0, 60);
        break;
      case 'GRID_COLS':
      case 'COLS':
      case 'COLUMNS':
        config.gridCols = clamp(Math.round(Number(val)), 4, 52, config.gridCols);
        break;
      case 'GRID_ROWS':
      case 'ROWS':
      case 'LINES':
        config.gridRows = clamp(Math.round(Number(val)), 4, 40, config.gridRows);
        break;
      case 'SQUARE_DPI':
      case 'MAP_DPI':
      case 'CELL_SIZE':
      case 'SQUARE_PX':
        config.squareDpi = clamp(Math.round(Number(val)), 28, 160, config.squareDpi);
        break;
      case 'GRID_COLOR':
        if (/^#[0-9a-fA-F]{6}$/.test(val)) config.gridColor = val;
        break;
      case 'GRID_OPACITY':
        config.gridOpacity = clamp(Number(val), 0, 0.85, config.gridOpacity);
        break;
      case 'BATTLEMAP_URL':
      case 'MAP_URL':
      case 'BG_URL':
        if (val) config.battlemapUrl = val;
        break;
      case 'TOKEN':
        pendingTokens.push(val);
        break;
      default:
        break;
    }
  }

  for (const tokenLine of pendingTokens) {
    const parts = tokenLine.split('|').map((p) => p.trim());
    const name = (parts[0] || 'Token').slice(0, 48);
    const imageUrl = parts[1] || 'images/token_paladin_knight_1796366930701.jpg';
    const rawSize = (parts[2] || '1').toLowerCase().replace(/x\d+$/, '');
    const sizeCells = clamp(Math.round(Number(rawSize)), 1, 4, 1);
    const loc = parts[3] || 'A1';
    const pos = chessCoordToGrid(loc, Math.max(1, config.gridCols - sizeCells + 1), Math.max(1, config.gridRows - sizeCells + 1));
    const ringColor = parts[4] && /^#[0-9a-fA-F]{6}$/.test(parts[4]) ? parts[4] : '#d97706';
    const hpMax = parts[5] ? clamp(Math.round(Number(parts[5])), 1, 9999, 20) : 20;
    const initiative = parts[6] ? clamp(Math.round(Number(parts[6])), -20, 99, 10) : 10;
    const notes = (parts[7] || '').slice(0, 200);

    config.tokens.push({
      name,
      imageUrl,
      sizeCells,
      gridX: pos.gridX,
      gridY: pos.gridY,
      ringColor,
      hpMax,
      initiative,
      notes,
    });
  }

  return config;
}

export function serializeMapConfigText(room: RoomConfig, tokens: BoardToken[]): string {
  const header = [
    '# Ironbound Table - Map Initialization File',
    '# Generated from board configuration. Drop into the maps/ subfolder or load anytime.',
    `ROOM_NAME=${room.name}`,
    `GRID_COLS=${room.gridCols}`,
    `GRID_ROWS=${room.gridRows}`,
    `SQUARE_DPI=${room.cellSize}`,
    `GRID_COLOR=${room.gridColor}`,
    `GRID_OPACITY=${room.gridOpacity}`,
    `BATTLEMAP_URL=${room.bgImageUrl}`,
    '',
    '# TOKENS: Name | ImageURL | Size | ChessLocation | RingColor | HP | Initiative | Notes',
  ];

  const tokenLines = tokens.map((t) => {
    const coord = gridToChessCoord(t.gridX, t.gridY);
    const safeName = t.name.replace(/\|/g, '-');
    const safeNotes = (t.notes || '').replace(/\|/g, '-');
    return `TOKEN=${safeName} | ${t.imageUrl} | ${t.sizeCells} | ${coord} | ${t.ringColor} | ${t.hpMax} | ${t.initiative}${
      safeNotes ? ` | ${safeNotes}` : ''
    }`;
  });

  return [...header, ...tokenLines, ''].join('\n');
}
