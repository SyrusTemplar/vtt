import {
  DIE_TYPES,
  type ClientWsMessage,
  type DiceCounts,
  type DicePayload,
  type DiceRollGroup,
  type DieSides,
  type PlayerRole,
  type RoomStatePayload,
  type ServerWsMessage,
  type SessionAuth,
} from '../types';

export const PEER_PREFIX = 'ironbound-vtt-';

export const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export type P2PInboundEnvelope =
  | { type: 'p2p:join'; playerName: string; role: PlayerRole; dmPasscode?: string; color?: string }
  | { type: 'p2p:reauth'; roomId: string; sessionToken: string }
  | ClientWsMessage;

export type P2POutboundEnvelope =
  | { type: 'p2p:joined'; auth: SessionAuth; state: RoomStatePayload }
  | { type: 'p2p:error'; message: string }
  | ServerWsMessage;

export interface RoomTransport {
  send: (msg: ClientWsMessage) => void;
  subscribe: (handler: (msg: ServerWsMessage) => void) => () => void;
  onConnectionChange: (handler: (connected: boolean) => void) => () => void;
  isConnected: () => boolean;
  close: () => void;
}

export interface ActiveRoomSession {
  auth: SessionAuth;
  initialState: RoomStatePayload;
  transport: RoomTransport;
}

export function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function generateRoomCode(length = 6): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < length; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

export function generateToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generatePasscode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

export function sanitizeText(value: unknown, maxLen = 120, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  const rounded = Math.round(num);
  return Math.max(min, Math.min(max, rounded));
}

export function clampFloat(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function isValidHexColor(value: unknown, fallback = '#d97706'): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

function cryptoRandomInt(minInclusive: number, maxExclusive: number): number {
  const range = maxExclusive - minInclusive;
  const arr = new Uint32Array(1);
  const limit = Math.floor(0xffffffff / range) * range;
  while (true) {
    crypto.getRandomValues(arr);
    if (arr[0] < limit) {
      return minInclusive + (arr[0] % range);
    }
  }
}

export function rollDiceCrypto(counts: DiceCounts, modifier: number, label: string): DicePayload {
  const groups: DiceRollGroup[] = [];
  let totalDice = 0;
  let sum = 0;

  for (const sides of DIE_TYPES) {
    const rawCount = counts?.[sides] ?? 0;
    const count = clampInt(rawCount, 0, 30, 0);
    if (count <= 0) continue;
    if (totalDice + count > 100) {
      throw new Error('Maximum 100 dice per roll.');
    }
    totalDice += count;
    const rolls: number[] = [];
    let subtotal = 0;
    for (let i = 0; i < count; i++) {
      const r = cryptoRandomInt(1, sides + 1);
      rolls.push(r);
      subtotal += r;
    }
    sum += subtotal;
    groups.push({ sides: sides as DieSides, count, rolls, subtotal });
  }

  if (groups.length === 0) {
    throw new Error('Select at least one die to roll.');
  }

  const cleanMod = clampInt(modifier, -999, 999, 0);
  return {
    groups,
    modifier: cleanMod,
    total: sum + cleanMod,
    label: sanitizeText(label, 48, ''),
  };
}
