/** Logical board. Every screen is drawn in this box, then fitted to the visible canvas. */
export const BOARD_W = 360;
export const BOARD_H = 640;

/**
 * Center the 360×640 board in the canvas box that is actually on screen.
 * viewW/viewH must be that box. Centering in a stale width that is 80% of
 * the visible width puts the board's center at 40% of the screen and clips
 * the left edge.
 */
export function placeBoard(viewW, viewH) {
  const w = Math.max(1, Number(viewW) || 1);
  const h = Math.max(1, Number(viewH) || 1);
  const scale = Math.min(w / BOARD_W, h / BOARD_H);
  const boardW = BOARD_W * scale;
  const boardH = BOARD_H * scale;
  return {
    scale,
    boardX: (w - boardW) / 2,
    boardY: (h - boardH) / 2,
    boardW,
    boardH,
    viewW: w,
    viewH: h,
  };
}
