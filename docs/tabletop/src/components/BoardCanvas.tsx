import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Hand, Maximize2, MousePointer, ZoomIn, ZoomOut } from 'lucide-react';
import type { BoardToken, PlayerRole, RoomConfig } from '../types';
import {
  getActiveDragToken,
  setActiveDragToken,
  TOKEN_DRAG_MIME,
  type DragNewTokenPayload,
} from '../utils/tokenDrag';
import { resolveStaticAssetUrl } from '../constants/presets';
import { useVttTheme } from '../utils/theme';

export interface DmContextMenuRequest {
  clientX: number;
  clientY: number;
  gridX: number;
  gridY: number;
  token: BoardToken | null;
}

interface BoardCanvasProps {
  room: RoomConfig;
  tokens: BoardToken[];
  activeTokenId: string | null;
  selectedTokenId: string | null;
  currentPlayerId: string;
  currentPlayerRole: PlayerRole;
  onSelectToken: (tokenId: string | null) => void;
  onMoveToken: (tokenId: string, gridX: number, gridY: number) => void;
  onDropNewToken?: (token: DragNewTokenPayload, gridX: number, gridY: number) => void;
  onDmContextMenu?: (request: DmContextMenuRequest) => void;
}

interface ImageEntry {
  status: 'loading' | 'loaded' | 'error';
  img: HTMLImageElement;
}

interface DragState {
  mode: 'token' | 'pan';
  tokenId?: string;
  startClientX: number;
  startClientY: number;
  startPanX: number;
  startPanY: number;
  pointerWorldX: number;
  pointerWorldY: number;
  offsetWorldX: number;
  offsetWorldY: number;
  targetGridX: number;
  targetGridY: number;
  hasMoved: boolean;
}

function colLabel(idx: number): string {
  let n = idx;
  let s = '';
  while (n >= 0) {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

export const BoardCanvas: React.FC<BoardCanvasProps> = ({
  room,
  tokens,
  activeTokenId,
  selectedTokenId,
  currentPlayerId,
  currentPlayerRole,
  onSelectToken,
  onMoveToken,
  onDropNewToken,
  onDmContextMenu,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageCacheRef = useRef<Map<string, ImageEntry>>(new Map());

  const [toolMode, setToolMode] = useState<'move' | 'pan'>('move');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 40, y: 40 });
  const [hoverTokenId, setHoverTokenId] = useState<string | null>(null);
  const [bgStatus, setBgStatus] = useState<'loading' | 'loaded' | 'error'>('loading');

  const { theme } = useVttTheme();
  const themeRef = useRef(theme);
  themeRef.current = theme;

  const viewRef = useRef({ zoom: 1, panX: 40, panY: 40 });
  const dragRef = useRef<DragState | null>(null);
  const dropPreviewRef = useRef<{ gridX: number; gridY: number; sizeCells: number; name: string } | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressHoldRef = useRef<{
    clientX: number;
    clientY: number;
    pointerId: number;
    startedAt: number;
  } | null>(null);
  const lastLongPressAtRef = useRef(0);
  const didInitialFitRef = useRef<string | null>(null);

  useEffect(() => {
    viewRef.current = { zoom, panX: pan.x, panY: pan.y };
  }, [zoom, pan]);

  const boardWidth = room.gridCols * room.cellSize;
  const boardHeight = room.gridRows * room.cellSize;

  const fitBoardToViewport = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const padding = 56;
    const availW = Math.max(200, rect.width - padding * 2);
    const availH = Math.max(200, rect.height - padding * 2);
    const nextZoom = Math.max(0.35, Math.min(1.6, Math.min(availW / boardWidth, availH / boardHeight)));
    const nextPanX = (rect.width - boardWidth * nextZoom) / 2;
    const nextPanY = (rect.height - boardHeight * nextZoom) / 2;

    setZoom(nextZoom);
    setPan({ x: nextPanX, y: nextPanY });
  }, [boardWidth, boardHeight]);

  useEffect(() => {
    if (didInitialFitRef.current !== room.id) {
      didInitialFitRef.current = room.id;
      fitBoardToViewport();
    }
  }, [room.id, fitBoardToViewport]);

  const canMoveToken = useCallback(
    (token: BoardToken): boolean => {
      if (currentPlayerRole === 'dm') return true;
      if (token.ownerPlayerId !== currentPlayerId) return false;
      if (!room.turnLock) return true;
      const activeToken = tokens.find((t) => t.id === activeTokenId);
      if (!activeToken) return false;
      return activeToken.id === token.id || activeToken.ownerPlayerId === currentPlayerId;
    },
    [currentPlayerRole, currentPlayerId, room.turnLock, tokens, activeTokenId]
  );

  const getOrLoadImage = useCallback((url: string, isBg = false): ImageEntry | null => {
    const resolvedUrl = resolveStaticAssetUrl(url);
    if (!resolvedUrl) return null;
    const cache = imageCacheRef.current;
    const existing = cache.get(resolvedUrl);
    if (existing) return existing;

    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    const entry: ImageEntry = { status: 'loading', img };
    cache.set(resolvedUrl, entry);

    if (isBg) setBgStatus('loading');

    img.onload = () => {
      entry.status = 'loaded';
      if (isBg) setBgStatus('loaded');
    };
    img.onerror = () => {
      entry.status = 'error';
      if (isBg) setBgStatus('error');
    };
    img.src = resolvedUrl;
    return entry;
  }, []);

  // Preload background & token images
  useEffect(() => {
    getOrLoadImage(room.bgImageUrl, true);
  }, [room.bgImageUrl, getOrLoadImage]);

  useEffect(() => {
    for (const token of tokens) {
      getOrLoadImage(token.imageUrl, false);
    }
  }, [tokens, getOrLoadImage]);

  // Continuous HTML5 Canvas render loop
  useEffect(() => {
    let rafId = 0;

    const render = (time: number) => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (canvas && container) {
        const dpr = window.devicePixelRatio || 1;
        const rect = container.getBoundingClientRect();
        const targetW = Math.max(1, Math.floor(rect.width * dpr));
        const targetH = Math.max(1, Math.floor(rect.height * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          const isLightTheme = themeRef.current === 'theme-light';

          // Outer canvas backdrop
          ctx.fillStyle = isLightTheme ? '#f7fbfc' : '#000000';
          ctx.fillRect(0, 0, rect.width, rect.height);

          const { zoom: z, panX, panY } = viewRef.current;
          ctx.translate(panX, panY);
          ctx.scale(z, z);

          // Board drop shadow frame
          ctx.fillStyle = isLightTheme ? '#dbe6ec' : '#141414';
          ctx.fillRect(0, 0, boardWidth, boardHeight);

          // Draw remotely hosted background image
          const bgEntry = getOrLoadImage(room.bgImageUrl, true);
          if (bgEntry && bgEntry.status === 'loaded') {
            ctx.drawImage(bgEntry.img, 0, 0, boardWidth, boardHeight);
          } else {
            // Subtle stone fallback checkerboard
            for (let gx = 0; gx < room.gridCols; gx++) {
              for (let gy = 0; gy < room.gridRows; gy++) {
                ctx.fillStyle = isLightTheme
                  ? (gx + gy) % 2 === 0
                    ? '#e8f0f4'
                    : '#d7e3ea'
                  : (gx + gy) % 2 === 0
                  ? '#181818'
                  : '#0f0f0f';
                ctx.fillRect(gx * room.cellSize, gy * room.cellSize, room.cellSize, room.cellSize);
              }
            }
          }

          // Draw rectangular grid lines
          ctx.save();
          ctx.strokeStyle = room.gridColor || (isLightTheme ? '#184a72' : '#e2e8f0');
          ctx.globalAlpha = room.gridOpacity;
          ctx.lineWidth = 1 / z;
          ctx.beginPath();
          for (let c = 0; c <= room.gridCols; c++) {
            const x = c * room.cellSize;
            ctx.moveTo(x, 0);
            ctx.lineTo(x, boardHeight);
          }
          for (let r = 0; r <= room.gridRows; r++) {
            const y = r * room.cellSize;
            ctx.moveTo(0, y);
            ctx.lineTo(boardWidth, y);
          }
          ctx.stroke();
          ctx.restore();

          // Board border
          ctx.strokeStyle = isLightTheme ? 'rgba(24, 74, 114, 0.35)' : 'rgba(255,255,255,0.22)';
          ctx.lineWidth = 2 / z;
          ctx.strokeRect(0, 0, boardWidth, boardHeight);

          // Chessboard coordinates along all 4 edges (Columns: A, B, C... / Rows: 1, 2, 3...)
          ctx.save();
          ctx.font = '600 12px "JetBrains Mono", monospace';
          ctx.fillStyle = isLightTheme ? '#184a72' : 'rgba(255, 255, 255, 0.88)';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (let c = 0; c < room.gridCols; c++) {
            const label = colLabel(c);
            const cx = (c + 0.5) * room.cellSize;
            ctx.fillText(label, cx, -14);
            ctx.fillText(label, cx, boardHeight + 14);
          }
          for (let r = 0; r < room.gridRows; r++) {
            const label = String(r + 1);
            const cy = (r + 0.5) * room.cellSize;
            ctx.textAlign = 'right';
            ctx.fillText(label, -10, cy);
            ctx.textAlign = 'left';
            ctx.fillText(label, boardWidth + 10, cy);
          }
          ctx.restore();

          // Draw drag target grid preview if dragging a token
          const drag = dragRef.current;
          if (drag && drag.mode === 'token' && drag.tokenId) {
            const draggedToken = tokens.find((t) => t.id === drag.tokenId);
            if (draggedToken) {
              const span = draggedToken.sizeCells * room.cellSize;
              const tx = drag.targetGridX * room.cellSize;
              const ty = drag.targetGridY * room.cellSize;
              const chessLabel = `${colLabel(drag.targetGridX)}${drag.targetGridY + 1}`;
              ctx.save();
              ctx.fillStyle = 'rgba(245, 158, 11, 0.24)';
              ctx.strokeStyle = '#f59e0b';
              ctx.lineWidth = 2.5 / z;
              ctx.fillRect(tx, ty, span, span);
              ctx.strokeRect(tx, ty, span, span);

              ctx.font = '700 12px "JetBrains Mono", monospace';
              ctx.fillStyle = '#fcd34d';
              ctx.textAlign = 'left';
              ctx.textBaseline = 'top';
              ctx.fillText(chessLabel, tx + 5, ty + 4);
              ctx.restore();
            }
          }

          // Draw external drag-and-drop new token preview
          const dropPreview = dropPreviewRef.current;
          if (dropPreview) {
            const span = dropPreview.sizeCells * room.cellSize;
            const tx = dropPreview.gridX * room.cellSize;
            const ty = dropPreview.gridY * room.cellSize;
            const chessLabel = `${colLabel(dropPreview.gridX)}${dropPreview.gridY + 1}`;
            ctx.save();
            ctx.fillStyle = 'rgba(16, 185, 129, 0.24)';
            ctx.strokeStyle = '#10b981';
            ctx.lineWidth = 2.5 / z;
            ctx.fillRect(tx, ty, span, span);
            ctx.strokeRect(tx, ty, span, span);

            ctx.font = '700 12px "JetBrains Mono", monospace';
            ctx.fillStyle = '#6ee7b7';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(`+ ${chessLabel}`, tx + 5, ty + 4);
            ctx.restore();
          }

          // Sort tokens so dragged or selected tokens draw on top
          const sortedTokens = [...tokens].sort((a, b) => {
            if (drag?.tokenId === a.id) return 1;
            if (drag?.tokenId === b.id) return -1;
            if (selectedTokenId === a.id) return 1;
            if (selectedTokenId === b.id) return -1;
            return 0;
          });

          for (const token of sortedTokens) {
            const isBeingDragged = drag?.mode === 'token' && drag.tokenId === token.id;
            const span = token.sizeCells * room.cellSize;
            const worldX = isBeingDragged
              ? drag.pointerWorldX - drag.offsetWorldX
              : token.gridX * room.cellSize;
            const worldY = isBeingDragged
              ? drag.pointerWorldY - drag.offsetWorldY
              : token.gridY * room.cellSize;

            const cx = worldX + span / 2;
            const cy = worldY + span / 2;
            const radius = span * 0.41;

            const isActiveTurn = token.id === activeTokenId;
            const isSelected = token.id === selectedTokenId;
            const isHovered = token.id === hoverTokenId;

            // Active turn animated halo
            if (isActiveTurn) {
              const pulse = 0.5 + 0.5 * Math.sin(time * 0.005);
              ctx.save();
              ctx.beginPath();
              ctx.arc(cx, cy, radius + 6 + pulse * 3, 0, Math.PI * 2);
              ctx.strokeStyle = `rgba(245, 158, 11, ${0.45 + pulse * 0.4})`;
              ctx.lineWidth = 3;
              ctx.stroke();
              ctx.restore();
            }

            // Selection ring
            if (isSelected || isHovered) {
              ctx.save();
              ctx.beginPath();
              ctx.arc(cx, cy, radius + 4, 0, Math.PI * 2);
              ctx.strokeStyle = isSelected ? '#ffffff' : 'rgba(255,255,255,0.45)';
              ctx.lineWidth = isSelected ? 2.5 : 1.5;
              if (!isSelected) ctx.setLineDash([4, 4]);
              ctx.stroke();
              ctx.restore();
            }

            // Token drop shadow
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy + 2, radius, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
            ctx.fill();
            ctx.restore();

            // Clip circle for portrait
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.closePath();
            ctx.clip();

            const entry = getOrLoadImage(token.imageUrl, false);
            if (entry && entry.status === 'loaded') {
              ctx.drawImage(entry.img, cx - radius, cy - radius, radius * 2, radius * 2);
            } else {
              ctx.fillStyle = '#1e293b';
              ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
              ctx.fillStyle = '#f8fafc';
              ctx.font = `700 ${Math.max(12, Math.round(radius * 0.72))}px "Plus Jakarta Sans", sans-serif`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              const initials = token.name
                .split(/\s+/)
                .slice(0, 2)
                .map((p) => p[0]?.toUpperCase() || '')
                .join('');
              ctx.fillText(initials || '?', cx, cy);
            }
            ctx.restore();

            // Colored medallion rim
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.strokeStyle = token.ringColor || '#d97706';
            ctx.lineWidth = Math.max(2.5, room.cellSize * 0.055);
            ctx.stroke();
            ctx.restore();

            // HP Bar + Name Label below token
            const barW = Math.max(38, span * 0.82);
            const barH = 4;
            const barX = cx - barW / 2;
            const barY = cy + radius + 4;
            const hpPct = Math.max(0, Math.min(1, token.hpMax > 0 ? token.hpCurrent / token.hpMax : 0));

            ctx.save();
            ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
            ctx.fillRect(barX, barY, barW, barH);
            ctx.fillStyle = hpPct > 0.5 ? '#10b981' : hpPct > 0.25 ? '#f59e0b' : '#ef4444';
            ctx.fillRect(barX, barY, barW * hpPct, barH);

            // Name tag
            const labelText = token.name;
            ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
            const textMetrics = ctx.measureText(labelText);
            const pillW = Math.min(span * 1.45, textMetrics.width + 10);
            const pillH = 16;
            const pillX = cx - pillW / 2;
            const pillY = barY + barH + 2;

            ctx.fillStyle = 'rgba(11, 14, 20, 0.84)';
            ctx.fillRect(pillX, pillY, pillW, pillH);
            ctx.fillStyle = isActiveTurn ? '#fcd34d' : '#e2e8f0';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(labelText, cx, pillY + pillH / 2, pillW - 6);
            ctx.restore();
          }

          ctx.restore();

          // Subtle touch long-press feedback ring in screen coordinates
          const hold = longPressHoldRef.current;
          if (hold && canvas) {
            const cRect = canvas.getBoundingClientRect();
            const hx = hold.clientX - cRect.left;
            const hy = hold.clientY - cRect.top;
            const progress = Math.min(1, (performance.now() - hold.startedAt) / 480);
            ctx.save();
            ctx.beginPath();
            ctx.arc(hx, hy, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
            ctx.strokeStyle = isLightTheme ? '#d23c27' : '#ffa500';
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.restore();
          }
        }
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [room, tokens, activeTokenId, selectedTokenId, hoverTokenId, boardWidth, boardHeight, getOrLoadImage]);

  const clientToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { zoom: z, panX, panY } = viewRef.current;
    return {
      x: (sx - panX) / z,
      y: (sy - panY) / z,
    };
  };

  const findTokenAtWorld = (wx: number, wy: number): BoardToken | null => {
    // Check top-most first (selected token first, then reverse order)
    for (let i = tokens.length - 1; i >= 0; i--) {
      const t = tokens[i];
      const span = t.sizeCells * room.cellSize;
      const x0 = t.gridX * room.cellSize;
      const y0 = t.gridY * room.cellSize;
      if (wx >= x0 && wx <= x0 + span && wy >= y0 && wy <= y0 + span) {
        return t;
      }
    }
    return null;
  };

  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressHoldRef.current = null;
  }, []);

  useEffect(() => clearLongPress, [clearLongPress]);

  const computeCellAtClient = (clientX: number, clientY: number) => {
    const world = clientToWorld(clientX, clientY);
    const gx = Math.floor(world.x / room.cellSize);
    const gy = Math.floor(world.y / room.cellSize);
    return {
      world,
      gridX: Math.max(0, Math.min(Math.max(0, room.gridCols - 1), gx)),
      gridY: Math.max(0, Math.min(Math.max(0, room.gridRows - 1), gy)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    clearLongPress();

    // Let DM right-click trigger onContextMenu cleanly without starting pan drag
    if (e.button === 2 && currentPlayerRole === 'dm' && onDmContextMenu) {
      return;
    }

    canvas.setPointerCapture(e.pointerId);

    const { world, gridX, gridY } = computeCellAtClient(e.clientX, e.clientY);
    const hitToken = findTokenAtWorld(world.x, world.y);

    // Touch long-press support for DM context menu on tablets/touchscreens
    if (e.pointerType === 'touch' && currentPlayerRole === 'dm' && onDmContextMenu) {
      const startX = e.clientX;
      const startY = e.clientY;
      const pointerId = e.pointerId;
      longPressHoldRef.current = {
        clientX: startX,
        clientY: startY,
        pointerId,
        startedAt: performance.now(),
      };
      longPressTimerRef.current = setTimeout(() => {
        longPressTimerRef.current = null;
        longPressHoldRef.current = null;
        dragRef.current = null;
        lastLongPressAtRef.current = Date.now();
        if (canvas.hasPointerCapture(pointerId)) {
          canvas.releasePointerCapture(pointerId);
        }
        try {
          navigator.vibrate?.(18);
        } catch {
          // Ignore vibrate errors
        }
        onDmContextMenu({
          clientX: startX,
          clientY: startY,
          gridX,
          gridY,
          token: hitToken,
        });
      }, 480);
    }

    const isPanButton = e.button === 1 || e.button === 2 || toolMode === 'pan' || e.shiftKey;

    if (!isPanButton) {
      if (hitToken) {
        onSelectToken(hitToken.id);
        if (canMoveToken(hitToken)) {
          const tokenOriginX = hitToken.gridX * room.cellSize;
          const tokenOriginY = hitToken.gridY * room.cellSize;
          dragRef.current = {
            mode: 'token',
            tokenId: hitToken.id,
            startClientX: e.clientX,
            startClientY: e.clientY,
            startPanX: viewRef.current.panX,
            startPanY: viewRef.current.panY,
            pointerWorldX: world.x,
            pointerWorldY: world.y,
            offsetWorldX: world.x - tokenOriginX,
            offsetWorldY: world.y - tokenOriginY,
            targetGridX: hitToken.gridX,
            targetGridY: hitToken.gridY,
            hasMoved: false,
          };
          return;
        }
        return;
      }
      onSelectToken(null);
    }

    dragRef.current = {
      mode: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: viewRef.current.panX,
      startPanY: viewRef.current.panY,
      pointerWorldX: world.x,
      pointerWorldY: world.y,
      offsetWorldX: 0,
      offsetWorldY: 0,
      targetGridX: 0,
      targetGridY: 0,
      hasMoved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const hold = longPressHoldRef.current;
    if (hold && e.pointerId === hold.pointerId) {
      if (Math.hypot(e.clientX - hold.clientX, e.clientY - hold.clientY) > 10) {
        clearLongPress();
      }
    }

    const world = clientToWorld(e.clientX, e.clientY);
    const drag = dragRef.current;

    if (!drag) {
      const hit = findTokenAtWorld(world.x, world.y);
      setHoverTokenId(hit ? hit.id : null);
      return;
    }

    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (Math.hypot(dx, dy) > 3) {
      drag.hasMoved = true;
    }

    if (drag.mode === 'pan') {
      setPan({
        x: drag.startPanX + dx,
        y: drag.startPanY + dy,
      });
    } else if (drag.mode === 'token' && drag.tokenId) {
      const token = tokens.find((t) => t.id === drag.tokenId);
      if (!token) return;
      drag.pointerWorldX = world.x;
      drag.pointerWorldY = world.y;

      const topLeftX = world.x - drag.offsetWorldX;
      const topLeftY = world.y - drag.offsetWorldY;
      const maxX = Math.max(0, room.gridCols - token.sizeCells);
      const maxY = Math.max(0, room.gridRows - token.sizeCells);
      drag.targetGridX = Math.max(0, Math.min(maxX, Math.round(topLeftX / room.cellSize)));
      drag.targetGridY = Math.max(0, Math.min(maxY, Math.round(topLeftY / room.cellSize)));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    clearLongPress();
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }

    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;

    if (e.pointerType === 'touch' && Date.now() - lastLongPressAtRef.current < 400) {
      return;
    }

    if (drag.mode === 'token' && drag.tokenId && drag.hasMoved) {
      const token = tokens.find((t) => t.id === drag.tokenId);
      if (token && (token.gridX !== drag.targetGridX || token.gridY !== drag.targetGridY)) {
        onMoveToken(drag.tokenId, drag.targetGridX, drag.targetGridY);
      }
    }
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (Date.now() - lastLongPressAtRef.current < 700) {
      return;
    }
    if (currentPlayerRole !== 'dm' || !onDmContextMenu) return;
    const { world, gridX, gridY } = computeCellAtClient(e.clientX, e.clientY);
    const hitToken = findTokenAtWorld(world.x, world.y);
    if (hitToken) {
      onSelectToken(hitToken.id);
    }
    onDmContextMenu({
      clientX: e.clientX,
      clientY: e.clientY,
      gridX,
      gridY,
      token: hitToken,
    });
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const nextZoom = Math.max(0.3, Math.min(2.5, zoom * factor));
    const scaleRatio = nextZoom / zoom;
    setPan({
      x: mx - (mx - pan.x) * scaleRatio,
      y: my - (my - pan.y) * scaleRatio,
    });
    setZoom(nextZoom);
  };

  const computeDropCell = (clientX: number, clientY: number, sizeCells: number) => {
    const world = clientToWorld(clientX, clientY);
    const maxX = Math.max(0, room.gridCols - sizeCells);
    const maxY = Math.max(0, room.gridRows - sizeCells);
    const gx = Math.floor(world.x / room.cellSize - (sizeCells - 1) / 2);
    const gy = Math.floor(world.y / room.cellSize - (sizeCells - 1) / 2);
    return {
      gridX: Math.max(0, Math.min(maxX, gx)),
      gridY: Math.max(0, Math.min(maxY, gy)),
    };
  };

  const handleDragOver = (e: React.DragEvent<HTMLCanvasElement>) => {
    if (currentPlayerRole !== 'dm' || !onDropNewToken) return;
    const active = getActiveDragToken();
    const hasMime = e.dataTransfer.types.includes(TOKEN_DRAG_MIME) || Boolean(active);
    if (!hasMime) return;

    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const sizeCells = active?.sizeCells ?? 1;
    const cell = computeDropCell(e.clientX, e.clientY, sizeCells);
    dropPreviewRef.current = {
      gridX: cell.gridX,
      gridY: cell.gridY,
      sizeCells,
      name: active?.name ?? 'Token',
    };
  };

  const handleDragLeave = () => {
    dropPreviewRef.current = null;
  };

  const handleDrop = (e: React.DragEvent<HTMLCanvasElement>) => {
    dropPreviewRef.current = null;
    if (currentPlayerRole !== 'dm' || !onDropNewToken) return;

    const raw =
      e.dataTransfer.getData(TOKEN_DRAG_MIME) || e.dataTransfer.getData('text/plain');
    let payload: DragNewTokenPayload | null = getActiveDragToken();
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as DragNewTokenPayload;
        if (parsed && parsed.name && parsed.imageUrl) {
          payload = parsed;
        }
      } catch {
        // Fallback to activeDragToken
      }
    }
    setActiveDragToken(null);
    if (!payload) return;

    e.preventDefault();
    const cell = computeDropCell(e.clientX, e.clientY, payload.sizeCells || 1);
    onDropNewToken(payload, cell.gridX, cell.gridY);
  };

  const hoveredToken = hoverTokenId ? tokens.find((t) => t.id === hoverTokenId) : null;
  const cursorClass =
    toolMode === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : hoveredToken && canMoveToken(hoveredToken)
      ? 'cursor-grab active:cursor-grabbing'
      : hoveredToken
      ? 'cursor-pointer'
      : 'cursor-default';

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden bg-[var(--color-canvas-bg)] select-none"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onContextMenu={handleContextMenu}
        className={`block w-full h-full touch-none ${cursorClass}`}
      />

      {bgStatus === 'error' && (
        <div className="absolute top-3 left-3 px-3 py-1.5 rounded-md bg-[var(--color-surface)] border border-[var(--color-accent)] text-xs text-[var(--color-accent)] pointer-events-none">
          Background URL unreachable — displaying tactical fallback grid.
        </div>
      )}

      {/* Bottom-left compact Canvas Tool & Zoom Controls */}
      <div className="absolute bottom-4 left-4 flex items-center gap-1 p-1 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] shadow-lg backdrop-blur-sm">
        <button
          type="button"
          onClick={() => setToolMode('move')}
          title="Select & Move Tokens"
          className={`flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
            toolMode === 'move'
              ? 'bg-[var(--color-accent)] text-[var(--color-accent-contrast)] font-semibold'
              : 'text-[var(--color-font)] hover:bg-[var(--color-background-subnav)]'
          }`}
        >
          <MousePointer className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Move</span>
        </button>
        <button
          type="button"
          onClick={() => setToolMode('pan')}
          title="Pan Board"
          className={`flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
            toolMode === 'pan'
              ? 'bg-[var(--color-accent)] text-[var(--color-accent-contrast)] font-semibold'
              : 'text-[var(--color-font)] hover:bg-[var(--color-background-subnav)]'
          }`}
        >
          <Hand className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Pan</span>
        </button>

        <div className="w-px h-5 bg-[var(--color-border)] mx-1" />

        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.3, Number((z - 0.15).toFixed(2))))}
          aria-label="Zoom out"
          className="p-2 rounded-md text-[var(--color-font)] hover:bg-[var(--color-background-subnav)] transition-colors cursor-pointer"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <span className="px-1.5 text-xs font-mono-tabular text-[var(--color-font)] min-w-[3.2rem] text-center">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.15).toFixed(2))))}
          aria-label="Zoom in"
          className="p-2 rounded-md text-[var(--color-font)] hover:bg-[var(--color-background-subnav)] transition-colors cursor-pointer"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={fitBoardToViewport}
          title="Fit board to view"
          className="flex items-center gap-1.5 px-2.5 py-2 rounded-md text-xs text-[var(--color-font)] hover:bg-[var(--color-background-subnav)] transition-colors whitespace-nowrap cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Fit</span>
        </button>
      </div>
    </div>
  );
};
