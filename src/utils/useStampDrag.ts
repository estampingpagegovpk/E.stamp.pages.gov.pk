import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getElementOffsetMm, StampElementId, StampTemplateConfig } from '../types';

export interface StampDragProps {
  editMode?: boolean;
  selectedElement?: StampElementId | null;
  onSelectElement?: (id: StampElementId | null) => void;
  onMoveElement?: (id: StampElementId, xMm: number, yMm: number) => void;
}

interface ActiveDrag {
  id: StampElementId;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  originXMm: number;
  originYMm: number;
  mmPerPx: number;
}

/**
 * Shared pointer-based drag-and-drop hook for stamp live previews.
 * Maps pointer movement in screen pixels directly to exact A4 millimeters (210mm width),
 * and exposes a live `--mm` CSS unit so screen preview, mobile, print, and PDF stay synced.
 */
export function useStampDrag(
  tpl: StampTemplateConfig,
  { editMode = false, selectedElement = null, onSelectElement, onMoveElement }: StampDragProps,
  defaultPxPerMm = 3.6,
) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<ActiveDrag | null>(null);
  const [pxPerMm, setPxPerMm] = useState(defaultPxPerMm);
  const [draggingId, setDraggingId] = useState<StampElementId | null>(null);

  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const update = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 40) {
        setPxPerMm(w / 210);
      }
    };
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const handlePointerMove = useCallback(
    (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      const dxMm = (e.clientX - drag.startClientX) * drag.mmPerPx;
      const dyMm = (e.clientY - drag.startClientY) * drag.mmPerPx;
      const nextX = Math.round((drag.originXMm + dxMm) * 2) / 2;
      const nextY = Math.round((drag.originYMm + dyMm) * 2) / 2;
      onMoveElement?.(drag.id, nextX, nextY);
    },
    [onMoveElement],
  );

  const handlePointerUp = useCallback(
    (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      dragRef.current = null;
      setDraggingId(null);
    },
    [],
  );

  useEffect(() => {
    if (!draggingId) return;
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [draggingId, handlePointerMove, handlePointerUp]);

  const startDrag = useCallback(
    (id: StampElementId, e: React.PointerEvent) => {
      if (!editMode || e.button > 0) return;
      e.stopPropagation();
      e.preventDefault();
      const sheetW = sheetRef.current?.getBoundingClientRect().width || 760;
      const origin = getElementOffsetMm(tpl, id);
      dragRef.current = {
        id,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originXMm: origin.x,
        originYMm: origin.y,
        mmPerPx: 210 / sheetW,
      };
      onSelectElement?.(id);
      setDraggingId(id);
    },
    [editMode, tpl, onSelectElement],
  );

  const translateStyle = (id: StampElementId): React.CSSProperties => {
    const off = getElementOffsetMm(tpl, id);
    if (off.x === 0 && off.y === 0) return {};
    return {
      transform: `translate(calc(var(--mm, ${pxPerMm.toFixed(4)}px) * ${off.x}), calc(var(--mm, ${pxPerMm.toFixed(4)}px) * ${off.y}))`,
    };
  };

  const getDragProps = (id: StampElementId, label: string) => {
    if (!editMode) {
      return {
        onPointerDown: undefined,
        className: '',
        badge: null as React.ReactNode,
      };
    }
    const isSelected = selectedElement === id;
    const isDragging = draggingId === id;
    return {
      onPointerDown: (e: React.PointerEvent) => startDrag(id, e),
      className: `cursor-move touch-none select-none transition-shadow ${
        isDragging || isSelected
          ? 'ring-[1.5px] ring-[#1a7a3a] ring-offset-1 ring-offset-transparent rounded-[2px]'
          : 'hover:ring-1 hover:ring-dashed hover:ring-[#1a7a3a]/70 rounded-[2px]'
      }`,
      badge:
        isSelected || isDragging
          ? React.createElement(
              'span',
              {
                className:
                  'no-print pointer-events-none absolute -top-4 left-0 z-50 px-1.5 py-[1px] text-[9px] font-bold leading-tight bg-[#1a7a3a] text-white rounded-[2px] whitespace-nowrap shadow-xs',
              },
              label,
            )
          : null,
    };
  };

  const sheetStyle = {
    '--mm': `${pxPerMm.toFixed(4)}px`,
  } as React.CSSProperties;

  return {
    sheetRef,
    sheetStyle,
    draggingId,
    translateStyle,
    getDragProps,
    clearSelection: () => {
      if (editMode && !draggingId) onSelectElement?.(null);
    },
  };
}
