/** Round-end and bomb rules that tests can run without a page. */

import { JELLY_NAMES } from "./i18n.js";

export function shouldStartCharge(body) {
  if (!body || !body.playerBomb || body.armed || body.falling) return false;
  const speed = Math.hypot(body.vx || 0, body.vy || 0);
  return speed < 45;
}

/** Pay only the part of this round's coin reward that has not been paid yet. */
export function settleRoundCoins(run, due) {
  const paid = run.coinsPaid || 0;
  const coins = Math.max(0, due - paid);
  run.coinsPaid = paid + coins;
  return coins;
}

/**
 * Score for one jelly a purchased bomb removes.
 * Flat points from tuning, and nothing once `alreadyCleared` reaches the cap.
 * The tier is unused: a bomb is not a merge.
 */
export function clearPoints(balance, tier, alreadyCleared) {
  const cap = balance && balance.explosion ? balance.explosion.hitScoreCap : 0;
  const each = balance && balance.explosion ? balance.explosion.hitScorePerJelly : 0;
  if ((alreadyCleared || 0) >= cap) return 0;
  return each;
}

export function bombsAtCap(bombs, max) {
  return (bombs | 0) >= max;
}

/** Saved stock, including a tampered value, never sits above the shop cap. */
export function clampBombStock(bombs, max) {
  const n = bombs | 0;
  if (n < 0) return 0;
  return Math.min(max, n);
}

/** One more bomb, still capped. A tampered count above the cap stays at the cap. */
export function grantBombStock(bombs, max) {
  return Math.min(max, (bombs | 0) + 1);
}

/**
 * Coin and retry touch bands. The drawn buttons stay on the layout rects.
 * The shared boundary belongs to the coin so the two ranges do not overlap.
 */
export function overButtonBands(mode) {
  if (mode === "record" || mode === "newbest") {
    return {
      coin: { y0: 371.5, y1: 447 },
      retry: { y0: 447, y1: 526.25 },
    };
  }
  if (mode === "continue") {
    return {
      coin: { y0: 379.5, y1: 455 },
      retry: { y0: 455, y1: 534.25 },
    };
  }
  return null;
}

export function overTouchTarget(mode, y) {
  const bands = overButtonBands(mode);
  if (!bands) return null;
  if (y >= bands.coin.y0 && y <= bands.coin.y1) return "coin";
  if (y > bands.retry.y0 && y <= bands.retry.y1) return "retry";
  return null;
}

/**
 * Jellies a purchased bomb removes: tier <= maxTier, center within radius.
 * Tier 7 and 8, and the bomb itself, stay.
 */
export function bombCleared(bodies, x, y, radius, maxTier) {
  const gone = [];
  for (const b of bodies) {
    if (!b || b.explosive || !b.tier || b.tier > maxTier) continue;
    if (Math.hypot(b.x - x, b.y - y) <= radius) gone.push(b);
  }
  return gone;
}

/**
 * One line on a game-over card, or null on a new best.
 * 1. boomReady when the next boom is 1 or 2 merges away
 * 2. toBest when the score is at least 80% of the best
 * 3. toBoom otherwise
 */
export function oneMoreLine(state) {
  if (!state || state.newBest) return null;
  const every = state.everyNth || 10;
  const count = state.mergeCount || 0;
  const since = ((count % every) + every) % every;
  const away = since === 0 ? every : every - since;
  if (away <= 2) return { key: "boomReady" };
  const best = state.best || 0;
  if (best > 0 && state.score >= best * 0.8) {
    return { key: "toBest", vars: { n: Math.max(0, Math.round(best - state.score)) } };
  }
  return { key: "toBoom", vars: { n: away } };
}

/** Format every numeric placeholder before it goes into a hint string. */
export function hintVars(vars, commas) {
  if (!vars) return null;
  const out = {};
  for (const key of Object.keys(vars)) {
    const value = vars[key];
    out[key] = typeof value === "number" ? commas(value) : value;
  }
  return out;
}

/** One language, from the tier key in jelly_radii (tier1..tier8). */
export function tierDisplayName(model, tier, lang) {
  const row = model && model.tiers && model.tiers.find((t) => t.key === "tier" + tier);
  if (!row) return "";
  if (lang === "ko") return row.name_ko || "";
  if (lang === "en") return row.name_en || "";
  const names = JELLY_NAMES[lang];
  return (names && names["tier" + tier]) || row.name_en || "";
}
