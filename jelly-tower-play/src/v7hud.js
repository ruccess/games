/** Round 7 HUD and aim-zone drawing. juice-v7 draws markers, rings, and the quest badge. */

import { drawFrameRect } from "./art.js";

const CHIP_FIT = 0.78;
const CHIP_W = 60 * CHIP_FIT;
const CHIP_H = 65 * CHIP_FIT;
const PRICE_BADGE_W = 60 * 0.6 * CHIP_FIT;
const PRICE_BADGE_CX = 104 * (CHIP_W / 120);
const PRICE_BADGE_PAST = Math.max(0, PRICE_BADGE_CX + PRICE_BADGE_W / 2 - CHIP_W);
const CHIP_GAP = 8;
export const BOMB_CHIP = { x: 308, y: 48, w: CHIP_W, h: CHIP_H };
// The 70 badge is anchored above the chip. Sharing the bomb's y puts that badge on the
// landscape coin's lower-right corner, so this chip sits just low enough for the badge
// to clear the widest landscape coin (capped at the 8px gap before the next slot).
const LANDSCAPE_COIN_BOTTOM = 6 + 48 * (120 / 126);
const BADGE_H = 42 * 0.6 * CHIP_FIT;
const BADGE_TOP = 16 * (CHIP_H / 130) - BADGE_H / 2;
const COIN_CLEAR = 2;
export const REMOVE_CHIP = {
  x: BOMB_CHIP.x - CHIP_GAP - PRICE_BADGE_PAST - CHIP_W,
  y: Math.round((LANDSCAPE_COIN_BOTTOM - BADGE_TOP + COIN_CLEAR) * 10) / 10,
  w: CHIP_W,
  h: CHIP_H,
};
export const HINT_BANNER = { y: 104, h: 28, right: 300 };

export function removeChipHit() {
  const padW = Math.max(52, REMOVE_CHIP.w);
  const padH = Math.max(56, REMOVE_CHIP.h);
  return {
    x: REMOVE_CHIP.x - (padW - REMOVE_CHIP.w) / 2,
    y: REMOVE_CHIP.y - (padH - REMOVE_CHIP.h) / 2,
    w: padW,
    h: padH,
  };
}

/** Content-box top of a lower-edge badge. bh is the badge body height, without the transparent pad. */
export function questBadgeLowerTop(centerY, radius, offsetR) {
  return centerY + radius * offsetR;
}

export function questBadgeLowerCenter(centerY, radius, contentH, offsetR) {
  return questBadgeLowerTop(centerY, radius, offsetR) + contentH / 2;
}

function sprite(ctx, atlas, name, x, y, w, h) {
  return drawFrameRect(ctx, atlas, name, x, y, w, h);
}

/**
 * Red destroy zone under the striped aim ring.
 * ctx is already translated to the aim centre, with globalAlpha = aim.a.
 */
export function drawBombZone(ctx, aim, pulse, radius) {
  const R = radius || (aim && aim.R) || 130;
  const s = R / 130;
  const p = pulse || 1;
  const base = ctx.globalAlpha || 1;
  ctx.save();
  ctx.scale(p, p);
  ctx.beginPath();
  ctx.globalAlpha = base * 0.2;
  ctx.fillStyle = "#FF3B52";
  ctx.arc(0, 0, 126 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.globalAlpha = base * 0.92;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 6 * s;
  ctx.arc(0, 0, 121 * s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.globalAlpha = base;
  ctx.strokeStyle = "#FF3B52";
  ctx.lineWidth = 3.2 * s;
  ctx.arc(0, 0, 121 * s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  ctx.rotate(((aim && aim.t) || 0) / 1000 * 6 * Math.PI / 180);
  ctx.beginPath();
  ctx.globalAlpha = base * 0.9;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2 * s;
  const rr = 113 * s;
  ctx.setLineDash([rr * 10 * Math.PI / 180, rr * 8 * Math.PI / 180]);
  ctx.arc(0, 0, rr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.globalAlpha = base;
  ctx.setLineDash([]);
}

export function drawRemoveVeil(ctx) {
  ctx.save();
  ctx.fillStyle = "rgba(30,42,74,0.18)";
  ctx.fillRect(0, 0, 360, 640);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Hint pill under the portrait coin chip and left of the remove chip. */
export function drawRemoveHint(ctx, text, kind, fontFn) {
  const fill = kind === "blocked" ? "#FFE3E7" : kind === "again" ? "#E4F9EC" : "#ffffff";
  const y = HINT_BANNER.y;
  const h = HINT_BANNER.h;
  let size = 15;
  ctx.font = fontFn(size);
  let width = ctx.measureText(text).width;
  const maxW = HINT_BANNER.right - 8;
  while (size > 11 && width + 36 > maxW) {
    size -= 1;
    ctx.font = fontFn(size);
    width = ctx.measureText(text).width;
  }
  const w = Math.min(maxW, width + 36);
  const x = Math.max(8, Math.min(180 - w / 2, HINT_BANNER.right - w));
  ctx.save();
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#1E2A4A";
  ctx.stroke();
  ctx.fillStyle = "#1E2A4A";
  ctx.fillRect(x + 10, y + 8, 3, h - 16);
  ctx.fillRect(x + 16, y + 8, 3, h - 16);
  ctx.fillStyle = "#1E2A4A";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + (w + 22) / 2, y + h / 2 + 1);
  ctx.restore();
  return { x, y, w, h, textW: width };
}

export function drawRemoveChip(ctx, atlas, state) {
  const fit = 0.78;
  const base = atlas && atlas.frames && atlas.frames.v7_btn_hud_remove_available;
  const w = (base ? base.w / 2 : 60) * fit;
  const h = (base ? base.h / 2 : 65) * fit;
  const pulse = state.pulse || 1;
  const x = REMOVE_CHIP.x;
  const y = REMOVE_CHIP.y;
  ctx.save();
  if (pulse !== 1) {
    ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(pulse, pulse);
    ctx.translate(-(x + w / 2), -(y + h / 2));
  }
  const key = state.key || "v7_btn_hud_remove_available";
  if (!sprite(ctx, atlas, key, x, y, w, h)) {
    roundRect(ctx, x, y, w, h, 16);
    ctx.fillStyle = state.disabled ? "#C5CDD8" : "#FFD21F";
    ctx.fill();
  }
  if (state.badge) {
    const frame = (atlas && atlas.frames && atlas.frames[key]) || base;
    const anchor = (frame && frame.badge_anchor_px) || [104, 16];
    const badge = atlas && atlas.frames && atlas.frames[state.badge];
    const bw = (badge ? badge.w / 2 : 60) * 0.6 * fit;
    const bh = (badge ? badge.h / 2 : 42) * 0.6 * fit;
    const cx = x + anchor[0] * (w / (base ? base.w : 120));
    const cy = y + anchor[1] * (h / (base ? base.h : 130));
    sprite(ctx, atlas, state.badge, cx - bw / 2, cy - bh / 2, bw, bh);
  }
  ctx.restore();
  return removeChipHit();
}

export function drawRemoveActions(ctx, atlas, show) {
  if (!show) return;
  const confirm = atlas && atlas.frames && atlas.frames.v7_btn_remove_confirm;
  const cancel = atlas && atlas.frames && atlas.frames.v7_btn_remove_cancel;
  const cw = confirm ? confirm.logical[0] : 64;
  const ch = confirm ? confirm.logical[1] : 66;
  const xw = cancel ? cancel.logical[0] : 56;
  const xh = cancel ? cancel.logical[1] : 58;
  sprite(ctx, atlas, "v7_btn_remove_confirm", 214 - cw / 2, 166 - ch / 2, cw, ch);
  sprite(ctx, atlas, "v7_btn_remove_cancel", 146 - xw / 2, 166 - xh / 2, xw, xh);
}
