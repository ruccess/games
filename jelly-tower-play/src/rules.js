/** Radii JSON + drop table. Pure: no DOM. */

export function applyRadii(cfg, json) {
  const tiers = [];
  for (let i = 1; i <= 8; i++) {
    const key = "tier" + i;
    const entry = json[key];
    if (!entry || typeof entry.logical_radius_px !== "number") {
      throw new Error("jelly_radii.json missing " + key);
    }
    const radius = entry.logical_radius_px;
    tiers.push({
      key,
      tier: i,
      radius,
      mass: radius * radius,
      name_en: entry.name_en || key,
      name_ko: entry.name_ko || key,
      color: entry.body_hex_sampled || "",
      pad: entry.juice_pad_logical_px,
    });
    if (cfg && cfg.tiers && cfg.tiers[i - 1]) {
      cfg.tiers[i - 1].radius_px = radius;
      cfg.tiers[i - 1].name_en = entry.name_en;
      cfg.tiers[i - 1].name_ko = entry.name_ko;
      if (entry.body_hex_sampled && cfg.tiers[i - 1].colors) {
        cfg.tiers[i - 1].colors.base = entry.body_hex_sampled;
      }
    }
  }
  const boom = json.explosion;
  if (!boom || typeof boom.logical_radius_px !== "number") {
    throw new Error("jelly_radii.json missing explosion");
  }
  if (cfg && cfg.explosion_jelly) cfg.explosion_jelly.radius_px = boom.logical_radius_px;
  return {
    tiers,
    explosion: {
      radius: boom.logical_radius_px,
      mass: boom.logical_radius_px * boom.logical_radius_px,
      name_en: boom.name_en || "Boom Jelly",
      name_ko: boom.name_ko || "펑 젤리",
      pad: boom.juice_pad_logical_px,
    },
  };
}

/**
 * ctx: { playSec, roundIndex, dropIndex, dropsWithoutMerge, topTier, nearDanger }
 * rng returns [0, 1).
 */
export function chooseTier(balance, ctx, rng) {
  if (ctx.dropIndex < balance.firstDrops.length) return balance.firstDrops[ctx.dropIndex];
  if (ctx.dropsWithoutMerge >= balance.assist.noMergeDropsLimit && ctx.topTier) return ctx.topTier;
  let probs = probsFor(balance, ctx.playSec, ctx.roundIndex);
  const boost = ctx.nearDangerDropsLeft != null ? ctx.nearDangerDropsLeft > 0 : !!ctx.nearDanger;
  if (boost) {
    probs = probs.slice();
    const m = balance.assist.nearDangerProbMult;
    probs[0] *= m;
    if (probs.length > 1) probs[1] *= m;
  }
  return weighted(probs, rng());
}

export function probsFor(balance, playSec) {
  const t = playSec;
  const b = balance.breather;
  if (t >= b.everySec && t % b.everySec < b.lengthSec) return b.probs;
  let probs = balance.dropTierTable[0].probs;
  for (let i = 0; i < balance.dropTierTable.length; i++) {
    if (t >= balance.dropTierTable[i].fromSec) probs = balance.dropTierTable[i].probs;
  }
  return probs;
}

function weighted(probs, r) {
  let sum = 0;
  for (let i = 0; i < probs.length; i++) sum += probs[i];
  if (sum <= 0) return 1;
  let x = r * sum;
  for (let i = 0; i < probs.length; i++) {
    x -= probs[i];
    if (x < 0) return i + 1;
  }
  return probs.length;
}

/**
 * Settled pile only. A jelly still falling through the top of the board is not
 * "near the line": that used to arm the easy-drop boost on the opening drop,
 * while the table was still tier 1–2, and then leave wasNear latched so the
 * boost never re-armed when the pile actually reached the line.
 */
export function pileNearDanger(bodies, lineY, marginPx) {
  const limit = lineY + marginPx;
  for (const b of bodies || []) {
    if (!b || b.explosive || b.falling) continue;
    if (Math.hypot(b.vx || 0, b.vy || 0) >= 80) continue;
    if (b.y - (b.r || 0) < limit) return true;
  }
  return false;
}

/**
 * The warning band: a jelly that has sat still long enough and whose top is
 * within marginPx of the danger line. This is the loop the pause menu stops.
 */
export function dangerState(bodies, lineY, marginPx, now, graceMs) {
  let warn = false;
  let over = false;
  for (const b of bodies || []) {
    if (!b || b.busy) continue;
    const age = (now || 0) - (b.born || 0);
    if (age < graceMs) continue;
    if (Math.hypot(b.vx || 0, b.vy || 0) > 40 && !b.frozen) continue;
    const top = b.y - b.r;
    if (top < lineY + marginPx) warn = true;
    if (top < lineY) over = true;
  }
  return { warn, over };
}

/** Edge-trigger. `drops` easy drops arm only when the settled pile becomes near. */
export function stepDangerAssist(state, near, drops) {
  let left = state.dropsLeft || 0;
  if (near && !state.wasNear) left = drops;
  if (!near) left = 0;
  return { wasNear: !!near, dropsLeft: left };
}

export function roundCoinReward(balance, score, flags) {
  flags = flags || {};
  const per = balance.coins.perRound;
  let n = Math.min(per.cap, Math.floor(score / per.divisor));
  if (flags.newRecord) n += balance.coins.newRecord || 0;
  if (flags.firstTier8) n += balance.coins.firstTier8Once || 0;
  if (flags.dailyFirst) n += balance.coins.dailyFirstRound || 0;
  return n;
}
