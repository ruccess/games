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

/** Fit the board in the visible box left after the notch and the system toolbar. */
export function placeBoardIn(viewW, viewH, insets) {
  const pad = insets || {};
  const left = Math.max(0, Number(pad.left) || 0);
  const right = Math.max(0, Number(pad.right) || 0);
  const top = Math.max(0, Number(pad.top) || 0);
  const bottom = Math.max(0, Number(pad.bottom) || 0);
  const innerW = Math.max(1, (Number(viewW) || 1) - left - right);
  const innerH = Math.max(1, (Number(viewH) || 1) - top - bottom);
  const placed = placeBoard(innerW, innerH);
  return {
    scale: placed.scale,
    boardX: placed.boardX + left,
    boardY: placed.boardY + top,
    boardW: placed.boardW,
    boardH: placed.boardH,
    viewW: Number(viewW) || 1,
    viewH: Number(viewH) || 1,
    safe: { left, right, top, bottom },
  };
}

/**
 * Canvas CSS size that stays inside the visible viewport.
 * visual is visualViewport, client is documentElement.clientWidth/Height
 * (a classic scrollbar makes client smaller than innerWidth / 100vw).
 * cssZoom is the used CSS zoom (1 for "normal"). Dividing by it keeps a
 * zoomed border box from growing past the viewport and getting cropped.
 */
export function cssZoomFactor(raw) {
  if (raw == null) return 1;
  const text = String(raw).trim();
  if (!text || text === "normal" || text === "auto") return 1;
  const percent = text.endsWith("%");
  const n = parseFloat(text);
  if (!(n > 0)) return 1;
  const z = percent ? n / 100 : n;
  if (z < 0.25 || z > 8) return 1;
  return z;
}

export function visibleCanvasSize(visual, client, cssZoom) {
  const vw = Math.max(1, Number(visual && visual.w) || Number(client && client.w) || 1);
  const vh = Math.max(1, Number(visual && visual.h) || Number(client && client.h) || 1);
  const cw = Math.max(1, Number(client && client.w) || vw);
  const ch = Math.max(1, Number(client && client.h) || vh);
  const zoom = cssZoomFactor(cssZoom);
  return {
    w: Math.min(vw, cw) / zoom,
    h: Math.min(vh, ch) / zoom,
    zoom,
  };
}

/** Alpha bbox of a frame. alphaAt(x, y) is the pixel alpha, 0–255. */
export function opaqueBounds(width, height, alphaAt) {
  const w = Math.max(0, width | 0);
  const h = Math.max(0, height | 0);
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (alphaAt(x, y) > 0) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return { x: 0, y: 0, w: Math.max(1, w), h: Math.max(1, h) };
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * Opaque components. alphaAt(x, y) is 0–255. Small specks under 80 pixels
 * are dropped by wordmarkGlyphBounds, not here.
 */
export function opaqueComponents(width, height, alphaAt) {
  const w = Math.max(0, width | 0);
  const h = Math.max(0, height | 0);
  const parts = [];
  if (!w || !h) return parts;
  const seen = new Uint8Array(w * h);
  const stack = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const start = y * w + x;
      if (seen[start] || alphaAt(x, y) <= 0) continue;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let n = 0;
      stack.push(x, y);
      seen[start] = 1;
      while (stack.length) {
        const cy = stack.pop();
        const cx = stack.pop();
        n += 1;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        const next = [cx - 1, cy, cx + 1, cy, cx, cy - 1, cx, cy + 1];
        for (let k = 0; k < 8; k += 2) {
          const nx = next[k];
          const ny = next[k + 1];
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const ni = ny * w + nx;
          if (seen[ni] || alphaAt(nx, ny) <= 0) continue;
          seen[ni] = 1;
          stack.push(nx, ny);
        }
      }
      parts.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, n });
    }
  }
  return parts;
}

/**
 * Bounds of the wordmark glyphs. Side mascots (the cat, the crowned jelly)
 * are separate opaque blobs and are smaller than the lettering, so they are
 * left out. The result is in source pixels and includes each glyph's stroke.
 */
export function wordmarkGlyphBounds(width, height, alphaAt) {
  const parts = opaqueComponents(width, height, alphaAt);
  const solid = parts.filter((part) => part.n >= 80);
  if (!solid.length) return opaqueBounds(width, height, alphaAt);
  let maxN = 0;
  for (const part of solid) if (part.n > maxN) maxN = part.n;
  const glyphs = solid.filter((part) => part.n >= maxN * 0.35);
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (const part of glyphs) {
    if (part.x < minX) minX = part.x;
    if (part.y < minY) minY = part.y;
    if (part.x + part.w - 1 > maxX) maxX = part.x + part.w - 1;
    if (part.y + part.h - 1 > maxY) maxY = part.y + part.h - 1;
  }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * Place the logo so the wordmark glyphs are on the viewport's horizontal
 * center. content is the whole opaque group (glyphs plus mascots) and glyphs
 * is the wordmark only; both are source pixels. The title slot picks the
 * preferred size. A mascot that would leave the 4% margin shrinks the group
 * around the glyph center instead of sliding the text.
 * slot and the result are logical pixels.
 */
export function fitLogoGroup(content, glyphs, frame, slot, view) {
  const viewW = Math.max(1, Number(view.viewW) || 1);
  const viewH = Math.max(1, Number(view.viewH) || 1);
  const boardScale = view.scale > 0 ? view.scale : 1;
  const boardX = Number(view.boardX) || 0;
  const boardY = Number(view.boardY) || 0;
  const marginX = viewW * 0.04;
  const marginY = viewH * 0.04;
  const safe = {
    x: (marginX - boardX) / boardScale,
    y: (marginY - boardY) / boardScale,
    w: Math.max(1, (viewW - marginX * 2) / boardScale),
    h: Math.max(1, (viewH - marginY * 2) / boardScale),
  };
  const cx = Number(content.x) || 0;
  const cy = Number(content.y) || 0;
  const cw = Math.max(1, Number(content.w) || 1);
  const ch = Math.max(1, Number(content.h) || 1);
  const gx = Number(glyphs.x) || 0;
  const gy = Number(glyphs.y) || 0;
  const gw = Math.max(1, Number(glyphs.w) || 1);
  const gh = Math.max(1, Number(glyphs.h) || 1);
  const slotW = Math.max(1, Number(slot.w) || 1);
  const slotH = Math.max(1, Number(slot.h) || 1);
  const slotY = Number(slot.y) || 0;
  const centerX = (viewW * 0.5 - boardX) / boardScale;
  const glyphMid = gx + gw / 2;
  const leftSrc = Math.max(0.001, glyphMid - cx);
  const rightSrc = Math.max(0.001, cx + cw - glyphMid);
  const availL = Math.max(0.001, centerX - safe.x);
  const availR = Math.max(0.001, safe.x + safe.w - centerX);
  let s = Math.min(slotW / cw, slotH / ch);
  const sFit = Math.min(availL / leftSrc, availR / rightSrc, safe.h / ch);
  if (s > sFit) s = sFit;
  const groupW = cw * s;
  const groupH = ch * s;
  const textX = centerX - (gw * s) / 2;
  const groupX = textX - (gx - cx) * s;
  let groupY = slotY + (slotH - groupH) / 2;
  if (groupY < safe.y) groupY = safe.y;
  if (groupY + groupH > safe.y + safe.h) groupY = safe.y + safe.h - groupH;
  return {
    x: groupX - cx * s,
    y: groupY - cy * s,
    w: frame.w * s,
    h: frame.h * s,
    ink: { x: groupX, y: groupY, w: groupW, h: groupH },
    text: { x: textX, y: groupY + (gy - cy) * s, w: gw * s, h: gh * s },
  };
}

/**
 * Backing-store size. Low quality stays at 1x. Every other quality uses the
 * device pixel ratio, capped at 3, so a 2.625–3x phone is not painted at 1.5x.
 */
export function canvasBacking(cssW, cssH, deviceDpr, quality) {
  const device = deviceDpr > 0 ? deviceDpr : 1;
  const dpr = quality === "low" ? Math.min(device, 1) : Math.min(device, 3);
  return {
    dpr,
    w: Math.max(1, Math.round((Number(cssW) || 1) * dpr)),
    h: Math.max(1, Math.round((Number(cssH) || 1) * dpr)),
  };
}

/** In-game HUD, logical pixels. The next preview stays top-right on every viewport. */
export const HUD_SCORE = { x: 50, y: 8, w: 100, h: 46 };
export const HUD_NEXT = { x: 286, y: 2, w: 70, h: 44 };
/** Sound toggle on the pause card, which is on screen together with this HUD. */
export const HUD_SOUND = { x: 60, y: 306, w: 240, h: 52 };

const COIN_FRAME_W = 252;
const COIN_LOGICAL_W = 126;
const COIN_LOGICAL_H = 48;
const COIN_TEXT_W = 140;
const COIN_TEXT_PAD = 8;
const COIN_SAMPLE = "123,456";
const HUD_GAP = 8;
/**
 * Advance of "123,456" at 24px. Fredoka is en/es/pt-BR/tr/fr/de, M PLUS Rounded
 * is ja/ru, Jua is ko. Wider faces need a wider chip or the number spills out.
 */
const COIN_ADVANCE_24 = {
  fredoka: 82.34,
  rounded: 99.86,
  jua: 87.7,
};

export function coinFace(lang) {
  if (lang === "ko") return "jua";
  if (lang === "ja" || lang === "ru") return "rounded";
  return "fredoka";
}

export function coinLabelWidth(lang, label, px) {
  const at24 = COIN_ADVANCE_24[coinFace(lang)] || COIN_ADVANCE_24.fredoka;
  const per = at24 / COIN_SAMPLE.length;
  const text = label == null ? COIN_SAMPLE : String(label);
  return (per * text.length * (px || 24)) / 24;
}

function chipWidthForLabel(lang, px) {
  return (coinLabelWidth(lang, COIN_SAMPLE, px) + COIN_TEXT_PAD) * (COIN_FRAME_W / COIN_TEXT_W);
}

/** Separation between two rects. Negative when they overlap. */
export function gap(a, b) {
  const ax2 = a.x + a.w;
  const ay2 = a.y + a.h;
  const bx2 = b.x + b.w;
  const by2 = b.y + b.h;
  const dx = Math.max(0, Math.max(a.x - bx2, b.x - ax2));
  const dy = Math.max(0, Math.max(a.y - by2, b.y - ay2));
  if (dx > 0 && dy > 0) return Math.hypot(dx, dy);
  if (dx > 0) return dx;
  if (dy > 0) return dy;
  const ox = Math.min(ax2, bx2) - Math.max(a.x, b.x);
  const oy = Math.min(ay2, by2) - Math.max(a.y, b.y);
  return -Math.min(ox, oy);
}

/** Where flying coins land. drawCoinChip writes this into fx.hud each frame. */
export function coinFlyTarget(coin) {
  return { x: coin.x + coin.w * 0.28, y: coin.y + coin.h / 2 };
}

/**
 * Play HUD. Portrait (tall phones) puts a smaller coin chip under the score.
 * Landscape and desktop keep the chip on the top row, only as wide as the
 * language's digits allow while leaving HUD_GAP before the next preview.
 */
export function playHudLayout(viewW, viewH, lang) {
  const w = Math.max(1, Number(viewW) || 1);
  const h = Math.max(1, Number(viewH) || 1);
  const portrait = h > w;
  const score = HUD_SCORE;
  const next = HUD_NEXT;
  const sound = HUD_SOUND;
  let coin;
  if (portrait) {
    const width = chipWidthForLabel(lang, 13);
    const maxW = next.x - HUD_GAP - score.x;
    coin = {
      x: score.x,
      y: score.y + score.h + HUD_GAP,
      w: Math.min(width, maxW),
      h: 30,
    };
  } else {
    const x = score.x + score.w + HUD_GAP;
    const maxW = next.x - HUD_GAP - x;
    const cw = Math.min(chipWidthForLabel(lang, 16), maxW);
    coin = {
      x,
      y: 6,
      w: cw,
      h: COIN_LOGICAL_H * (cw / COIN_LOGICAL_W),
    };
  }
  return { portrait, score, next, sound, coin, viewW: w, viewH: h };
}
