/** Atlas drawing. Whole sprites for a still face; part layers only while the expression changes. */

export function drawFrameRect(ctx, atlas, name, x, y, w, h) {
  if (!atlas) return false;
  const f = atlas.frames[name];
  if (!f) return false;
  const img = atlas.pages[f.page];
  if (!img) return false;
  ctx.drawImage(img, f.x, f.y, f.w, f.h, x, y, w, h);
  return true;
}

export function blit(ctx, atlas, name, cx, cy) {
  if (!atlas) return false;
  const f = atlas.frames[name];
  if (!f) return false;
  const img = atlas.pages[f.page];
  if (!img) return false;
  const lw = f.w * 0.5;
  const lh = f.h * 0.5;
  ctx.drawImage(img, f.x, f.y, f.w, f.h, cx - f.pivot[0] * lw, cy - f.pivot[1] * lh, lw, lh);
  return true;
}

function glassPixel(r, g, b, a) {
  if (a < 8) return true;
  return r > 200 && g > 210 && b > 210;
}

const strokeByName = new Map();

function strokeCanvas(img, f, name) {
  const cached = strokeByName.get(name);
  if (cached) return cached;
  const c = document.createElement("canvas");
  c.width = f.w;
  c.height = f.h;
  const g = c.getContext("2d");
  g.drawImage(img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
  const image = g.getImageData(0, 0, f.w, f.h);
  const d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    if (glassPixel(d[i], d[i + 1], d[i + 2], d[i + 3])) d[i + 3] = 0;
  }
  g.putImageData(image, 0, 0);
  strokeByName.set(name, c);
  return c;
}

function nineSlice(ctx, img, sx0, sy0, fw, fh, slice, x, y, w, h) {
  const [L, T, R, B] = slice;
  if (fw < L + R || fh < T + B) return false;
  const sw = [L, fw - L - R, R];
  const sh = [T, fh - T - B, B];
  const dw = [L * 0.5, w - (L + R) * 0.5, R * 0.5];
  const dh = [T * 0.5, h - (T + B) * 0.5, B * 0.5];
  const sx = [sx0, sx0 + L, sx0 + fw - R];
  const sy = [sy0, sy0 + T, sy0 + fh - B];
  const dx = [x, x + dw[0], x + w - dw[2]];
  const dy = [y, y + dh[0], y + h - dh[2]];
  for (let iy = 0; iy < 3; iy++) {
    for (let ix = 0; ix < 3; ix++) {
      ctx.drawImage(img, sx[ix], sy[iy], sw[ix], sh[iy], dx[ix], dy[iy], dw[ix], dh[iy]);
    }
  }
  return true;
}

/** Glass and inner fill. Drawn behind the jellies. */
export function drawJarBack(ctx, atlas, x, y, w, h) {
  if (!atlas) return false;
  const f = atlas.frames.ui_jar_frame;
  if (!f) return false;
  const img = atlas.pages[f.page];
  if (!img) return false;
  const slice = f.slice_px || [100, 56, 100, 100];
  return nineSlice(ctx, img, f.x, f.y, f.w, f.h, slice, x, y, w, h);
}

/** Opaque rim only, so the bottom curve does not wash the jellies. */
export function drawJarFront(ctx, atlas, x, y, w, h) {
  if (!atlas) return false;
  const f = atlas.frames.ui_jar_frame;
  if (!f) return false;
  const img = atlas.pages[f.page];
  if (!img) return false;
  const slice = f.slice_px || [100, 56, 100, 100];
  const stroke = strokeCanvas(img, f, "ui_jar_frame");
  return nineSlice(ctx, stroke, 0, 0, f.w, f.h, slice, x, y, w, h);
}

/** 2x insets L100 T56 R100 B100. Center slice is the glass fill, so only the rim is drawn. */
export function drawJarRim(ctx, atlas, x, y, w, h) {
  if (!atlas) return false;
  const f = atlas.frames.ui_jar_frame;
  if (!f) return false;
  const img = atlas.pages[f.page];
  if (!img) return false;
  const L = 100;
  const T = 56;
  const R = 100;
  const B = 100;
  if (f.w < L + R || f.h < T + B) return false;
  const sw = [L, f.w - L - R, R];
  const sh = [T, f.h - T - B, B];
  const dw = [L * 0.5, w - (L + R) * 0.5, R * 0.5];
  const dh = [T * 0.5, h - (T + B) * 0.5, B * 0.5];
  const sx = [f.x, f.x + L, f.x + f.w - R];
  const sy = [f.y, f.y + T, f.y + f.h - B];
  const dx = [x, x + dw[0], x + w - dw[2]];
  const dy = [y, y + dh[0], y + h - dh[2]];
  for (let iy = 0; iy < 3; iy++) {
    for (let ix = 0; ix < 3; ix++) {
      if (ix === 1 && iy === 1) continue;
      ctx.drawImage(img, sx[ix], sy[iy], sw[ix], sh[iy], dx[ix], dy[iy], dw[ix], dh[iy]);
    }
  }
  return true;
}

export function drawTileH(ctx, atlas, name, x, y, w) {
  if (!atlas) return false;
  const f = atlas.frames[name];
  if (!f) return false;
  const img = atlas.pages[f.page];
  if (!img) return false;
  const lw = f.w * 0.5;
  const lh = f.h * 0.5;
  let cursor = x;
  while (cursor < x + w - 0.5) {
    const dw = Math.min(lw, x + w - cursor);
    ctx.drawImage(img, f.x, f.y, Math.max(1, f.w * (dw / lw)), f.h, cursor, y - lh * 0.5, dw, lh);
    cursor += lw;
  }
  return true;
}

function expressionMode(j) {
  const face = j.face;
  if (!face) return null;
  const blink = face.eyeOpen < 0.45;
  const st = face.state || "idle";
  if ((st === "idle" || st === "excited") && !blink) return null;
  let eyes = "default";
  let mouth = "default";
  let brows = "default";
  let sweat = false;
  if (st === "surprised") {
    eyes = "surprised";
    mouth = "surprised";
    brows = "surprised";
  } else if (st === "scared" || st === "sad") {
    eyes = "scared";
    mouth = "scared";
    brows = "scared";
    sweat = true;
  } else if (st === "happy") {
    mouth = "smile";
  } else if (st === "determined") {
    brows = "scared";
  }
  if (blink) eyes = "closed";
  return { eyes, mouth, brows, sweat, cheeks: !sweat };
}

function blitPart(ctx, atlas, part) {
  if (!part) return false;
  const f = atlas.frames[part.atlas];
  if (!f) return false;
  const img = atlas.pages[f.page];
  if (!img) return false;
  const ox = part.offset_logical[0];
  const oy = part.offset_logical[1];
  const sw = part.size_logical[0];
  const sh = part.size_logical[1];
  ctx.drawImage(img, f.x, f.y, f.w, f.h, ox - sw / 2, oy - sh / 2, sw, sh);
  return true;
}

function drawParts(ctx, atlas, spec, mode) {
  const layers = spec.layers || {};
  let drew = false;
  drew = blitPart(ctx, atlas, layers.body) || drew;
  blitPart(ctx, atlas, layers.outline);
  blitPart(ctx, atlas, layers.highlight);
  blitPart(ctx, atlas, layers.headpiece);
  const extras = spec.extras || {};
  if (mode.cheeks) blitPart(ctx, atlas, extras.cheeks);
  if (extras.sweat && (mode.sweat || spec.logical_radius === 18)) blitPart(ctx, atlas, extras.sweat);
  const eyes = spec.eyes || {};
  const mouth = spec.mouth || {};
  const brows = spec.brows || {};
  blitPart(ctx, atlas, eyes[mode.eyes] || eyes.default);
  blitPart(ctx, atlas, mouth[mode.mouth] || mouth.default);
  blitPart(ctx, atlas, brows[mode.brows] || brows.default);
  return drew;
}

export function drawActor(ctx, atlas, parts, j, color) {
  if (!j) return;
  const sc0 = j.scale == null ? 1 : j.scale;
  if (sc0 <= 0.01) return;
  ctx.save();
  ctx.translate((j.x || 0) + (j.jx || 0), (j.y || 0) + (j.jy || 0));
  if (j.alpha != null) ctx.globalAlpha *= j.alpha;
  const sq = j.sq;
  if (sq) {
    const ang = sq.angle || 0;
    ctx.rotate(ang);
    ctx.scale(sq.along || 1, sq.across || 1);
    ctx.rotate(-ang);
  }
  if (j.face && j.face.pose && j.face.pose.tremble) ctx.translate(j.face.tx || 0, j.face.ty || 0);
  const wob = j.wob;
  ctx.scale(sc0 * (wob ? wob.sx : 1) * (j.ex || 1), sc0 * (wob ? wob.sy : 1) * (j.ey || 1));
  if (j.gray > 0.02) ctx.filter = "grayscale(" + Math.round(j.gray * 100) + "%)";
  const key = j.explosive ? "explosion" : "tier" + j.tier;
  const mode = expressionMode(j);
  let drew = false;
  if (mode && parts && parts[key] && atlas) drew = drawParts(ctx, atlas, parts[key], mode);
  if (!drew && atlas) drew = blit(ctx, atlas, key, 0, 0);
  if (!drew) {
    ctx.beginPath();
    ctx.fillStyle = color || "#8FD3FF";
    ctx.arc(0, 0, j.r || 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#1E2A4A";
    ctx.stroke();
  }
  if (j.explosive && j.crackGlow > 0.35 && atlas && atlas.frames[key]) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha *= Math.min(0.85, j.crackGlow);
    blit(ctx, atlas, key, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}
