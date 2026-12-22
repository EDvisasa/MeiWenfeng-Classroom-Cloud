import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { useColumnResize, LEFT_COL_BOUNDS, RIGHT_COL_BOUNDS } from './useColumnResize';

function Harness({ leftCollapsed = false, rightCollapsed = false }) {
  const {
    leftWidth,
    rightWidth,
    startLeftResize,
    startRightResize,
    resetLeftWidth,
    resetRightWidth,
  } = useColumnResize({ leftCollapsed, rightCollapsed });

  return (
    <div>
      <div data-testid="left-width">{leftWidth}</div>
      <div data-testid="right-width">{rightWidth}</div>
      <div data-testid="left-sep" onMouseDown={startLeftResize} onDoubleClick={resetLeftWidth} />
      <div data-testid="right-sep" onMouseDown={startRightResize} onDoubleClick={resetRightWidth} />
    </div>
  );
}

describe('useColumnResize', () => {
  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1440 });
  });

  it('clamps left and right column widths within min/max bounds and resets on double-click', () => {
    const { getByTestId } = render(<Harness />);
    expect(Number(getByTestId('left-width').textContent)).toBe(LEFT_COL_BOUNDS.default);
    expect(Number(getByTestId('right-width').textContent)).toBe(RIGHT_COL_BOUNDS.default);

    // Drag left resizer far right -> capped at LEFT_COL_BOUNDS.max
    fireEvent.mouseDown(getByTestId('left-sep'), { clientX: 248 });
    fireEvent.mouseMove(window, { clientX: 900 });
    fireEvent.mouseUp(window);
    expect(Number(getByTestId('left-width').textContent)).toBe(LEFT_COL_BOUNDS.max);

    // Double-click resets left to default
    fireEvent.doubleClick(getByTestId('left-sep'));
    expect(Number(getByTestId('left-width').textContent)).toBe(LEFT_COL_BOUNDS.default);

    // Drag right resizer far left -> capped at RIGHT_COL_BOUNDS.max
    fireEvent.mouseDown(getByTestId('right-sep'), { clientX: 1080 });
    fireEvent.mouseMove(window, { clientX: 100 });
    fireEvent.mouseUp(window);
    expect(Number(getByTestId('right-width').textContent)).toBe(RIGHT_COL_BOUNDS.max);

    // Drag right resizer far right -> clamped to RIGHT_COL_BOUNDS.min
    fireEvent.mouseDown(getByTestId('right-sep'), { clientX: 760 });
    fireEvent.mouseMove(window, { clientX: 1400 });
    fireEvent.mouseUp(window);
    expect(Number(getByTestId('right-width').textContent)).toBe(RIGHT_COL_BOUNDS.min);

    // Double-click resets right to default
    fireEvent.doubleClick(getByTestId('right-sep'));
    expect(Number(getByTestId('right-width').textContent)).toBe(RIGHT_COL_BOUNDS.default);
  });
});
