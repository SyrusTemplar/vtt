export interface DragNewTokenPayload {
  name: string;
  imageUrl: string;
  sizeCells: number;
  ownerPlayerId: string | null;
  ringColor: string;
  hpCurrent: number;
  hpMax: number;
  initiative: number;
  notes: string;
}

export const TOKEN_DRAG_MIME = 'application/x-ironbound-token';

let activeDragPayload: DragNewTokenPayload | null = null;

export function setActiveDragToken(payload: DragNewTokenPayload | null) {
  activeDragPayload = payload;
}

export function getActiveDragToken(): DragNewTokenPayload | null {
  return activeDragPayload;
}
