import { useState, useCallback, useEffect, useRef } from 'react';

export const LEFT_COL_BOUNDS = { min: 200, default: 248, max: 380 };
export const RIGHT_COL_BOUNDS = { min: 300, default: 360, max: 680 };
export const CENTER_COL_MIN = 380;

const STORAGE_KEY_LEFT = 'classroom_left_sidebar_width';
const STORAGE_KEY_RIGHT = 'classroom_right_panel_width';

function readStoredWidth(key, bounds) {
  try {
    const raw = Number(localStorage.getItem(key));
    if (Number.isFinite(raw) && raw >= bounds.min && raw <= bounds.max) {
      return Math.round(raw);
    }
  } catch {
    // ignore storage errors
  }
  return bounds.default;
}

/**
 * 三栏拖拽调宽 Hook（带最小/最大上限、中间栏防挤压保护、双击复位与 localStorage 持久化）
 */
export function useColumnResize({ leftCollapsed = false, rightCollapsed = false } = {}) {
  const [leftWidth, setLeftWidth] = useState(() => readStoredWidth(STORAGE_KEY_LEFT, LEFT_COL_BOUNDS));
  const [rightWidth, setRightWidth] = useState(() => readStoredWidth(STORAGE_KEY_RIGHT, RIGHT_COL_BOUNDS));
  const [draggingSide, setDraggingSide] = useState(null); // 'left' | 'right' | null

  const stateRef = useRef({ leftWidth, rightWidth, leftCollapsed, rightCollapsed });
  stateRef.current = { leftWidth, rightWidth, leftCollapsed, rightCollapsed };

  const startResize = useCallback((side, event) => {
    event.preventDefault();
    const startX = event.clientX;
    const { leftWidth: initLeft, rightWidth: initRight } = stateRef.current;
    setDraggingSide(side);

    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMouseMove = (moveEv) => {
      const dx = moveEv.clientX - startX;
      const viewportWidth = window.innerWidth || 1440;
      const { leftCollapsed: lCol, rightCollapsed: rCol, leftWidth: curLeft, rightWidth: curRight } = stateRef.current;

      if (side === 'left') {
        const rightOccupied = rCol ? 0 : curRight;
        const dynamicMax = Math.max(LEFT_COL_BOUNDS.min, Math.min(LEFT_COL_BOUNDS.max, viewportWidth - rightOccupied - CENTER_COL_MIN));
        const next = Math.round(Math.min(dynamicMax, Math.max(LEFT_COL_BOUNDS.min, initLeft + dx)));
        setLeftWidth(next);
      } else {
        const leftOccupied = lCol ? 0 : curLeft;
        const dynamicMax = Math.max(RIGHT_COL_BOUNDS.min, Math.min(RIGHT_COL_BOUNDS.max, viewportWidth - leftOccupied - CENTER_COL_MIN));
        const next = Math.round(Math.min(dynamicMax, Math.max(RIGHT_COL_BOUNDS.min, initRight - dx)));
        setRightWidth(next);
      }
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      setDraggingSide(null);
      try {
        localStorage.setItem(STORAGE_KEY_LEFT, String(stateRef.current.leftWidth));
        localStorage.setItem(STORAGE_KEY_RIGHT, String(stateRef.current.rightWidth));
      } catch {
        // ignore storage errors
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }, []);

  const resetWidth = useCallback((side) => {
    if (side === 'left') {
      setLeftWidth(LEFT_COL_BOUNDS.default);
      try { localStorage.setItem(STORAGE_KEY_LEFT, String(LEFT_COL_BOUNDS.default)); } catch {}
    } else {
      setRightWidth(RIGHT_COL_BOUNDS.default);
      try { localStorage.setItem(STORAGE_KEY_RIGHT, String(RIGHT_COL_BOUNDS.default)); } catch {}
    }
  }, []);

  // 窗口缩放时自动防止中间栏被挤压过窄
  useEffect(() => {
    const onResize = () => {
      const vw = window.innerWidth || 1440;
      if (vw <= 900) return;
      const { leftWidth: lw, rightWidth: rw, leftCollapsed: lc, rightCollapsed: rc } = stateRef.current;
      const usedLeft = lc ? 0 : lw;
      const usedRight = rc ? 0 : rw;
      if (vw - usedLeft - usedRight < CENTER_COL_MIN) {
        if (!rc) {
          const clampedRight = Math.max(RIGHT_COL_BOUNDS.min, Math.min(rw, vw - usedLeft - CENTER_COL_MIN));
          if (clampedRight !== rw) setRightWidth(Math.round(clampedRight));
        }
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return {
    leftWidth,
    rightWidth,
    draggingSide,
    startLeftResize: (e) => startResize('left', e),
    startRightResize: (e) => startResize('right', e),
    resetLeftWidth: () => resetWidth('left'),
    resetRightWidth: () => resetWidth('right'),
  };
}
