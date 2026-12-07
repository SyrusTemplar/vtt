export type PlayerRole = 'dm' | 'player';

export type DieSides = 4 | 6 | 8 | 10 | 12 | 20 | 100;

export const DIE_TYPES: DieSides[] = [4, 6, 8, 10, 12, 20, 100];

export type DiceCounts = Record<DieSides, number>;

export interface DiceRollGroup {
  sides: DieSides;
  count: number;
  rolls: number[];
  subtotal: number;
}

export interface DicePayload {
  groups: DiceRollGroup[];
  modifier: number;
  total: number;
  label: string;
}

export type MessageVisibility = 'public' | 'dm_only';
export type MessageType = 'chat' | 'dice' | 'system';

export interface RoomConfig {
  id: string;
  name: string;
  bgImageUrl: string;
  gridCols: number;
  gridRows: number;
  cellSize: number; // Square size in px / DPI scale
  gridColor: string;
  gridOpacity: number;
  turnLock: boolean;
  activeTurnIndex: number;
  roundNumber: number;
  createdAt: string;
  updatedAt: string;
}

export interface PlayerInfo {
  id: string;
  roomId: string;
  name: string;
  role: PlayerRole;
  color: string;
  isOnline: boolean;
  lastSeenAt: string;
}

export interface BoardToken {
  id: string;
  roomId: string;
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
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderPlayerId: string | null;
  senderName: string;
  senderRole: PlayerRole;
  messageType: MessageType;
  visibility: MessageVisibility;
  content: string;
  dicePayload: DicePayload | null;
  createdAt: string;
}

export interface MapFileSummary {
  filename: string;
  roomName: string;
  gridCols: number;
  gridRows: number;
  squareDpi: number;
  tokenCount: number;
  battlemapUrl: string;
}

export interface RoomStatePayload {
  room: RoomConfig;
  players: PlayerInfo[];
  tokens: BoardToken[];
  messages: ChatMessage[];
}

export interface RoomSummary {
  id: string;
  name: string;
  gridCols: number;
  gridRows: number;
  playerCount: number;
  onlineCount: number;
  tokenCount: number;
  updatedAt: string;
}

export interface SessionAuth {
  roomId: string;
  playerId: string;
  sessionToken: string;
  role: PlayerRole;
  playerName: string;
  dmPasscode?: string;
}

// Client -> Server WebSocket messages
export type ClientWsMessage =
  | { type: 'auth'; roomId: string; token: string }
  | { type: 'token:move'; tokenId: string; gridX: number; gridY: number }
  | {
      type: 'token:create';
      token: {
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
      };
    }
  | {
      type: 'token:update';
      tokenId: string;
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
      }>;
    }
  | { type: 'token:delete'; tokenId: string }
  | {
      type: 'board:update';
      patch: Partial<{
        name: string;
        bgImageUrl: string;
        gridCols: number;
        gridRows: number;
        cellSize: number;
        gridColor: string;
        gridOpacity: number;
        clearTokens: boolean;
      }>;
    }
  | { type: 'board:loadText'; configText?: string; mapFilename?: string; configUrl?: string }
  | { type: 'turn:next' }
  | { type: 'turn:prev' }
  | { type: 'turn:set'; index: number; roundNumber?: number }
  | { type: 'turn:toggleLock'; turnLock: boolean }
  | { type: 'chat:send'; content: string }
  | {
      type: 'dice:roll';
      counts: DiceCounts;
      modifier: number;
      visibility: MessageVisibility;
      label: string;
    };

// Server -> Client WebSocket messages
export type ServerWsMessage =
  | { type: 'room:state'; state: RoomStatePayload }
  | { type: 'players:updated'; players: PlayerInfo[] }
  | { type: 'token:created'; token: BoardToken }
  | { type: 'token:updated'; token: BoardToken }
  | { type: 'token:deleted'; tokenId: string }
  | { type: 'board:updated'; room: RoomConfig }
  | { type: 'chat:message'; message: ChatMessage }
  | { type: 'error'; message: string };
