/** One coin quest at a time. Pure: the caller owns the board and the clock. */

export function createQuest() {
  return {
    active: null,
    dropsLeft: 0,
    expiring: false,
    expireAtSec: 0,
  };
}

export function questTurns(tier, tuning) {
  return tier + tuning.quest.turnsPlus;
}

export function questCoins(tier, tuning) {
  const table = tuning.quest.coinsFromTier2;
  const i = tier - 2;
  if (i < 0 || i >= table.length) return 0;
  return table[i];
}

/** Top of the jelly is within margin px below the danger line, or already over it. */
export function tooNearDanger(body, dangerY, marginPx) {
  return body.y - (body.r || 0) < dangerY + marginPx;
}

/**
 * Mergeable when another jelly of this tier is already on the board,
 * or this tier can still show up in the next `lookahead` drops.
 * `upcoming` is the drops already rolled (the held jelly, then the preview).
 */
export function isMergeable(body, bodies, upcoming, probs, lookahead) {
  const tier = body.tier;
  for (let i = 0; i < bodies.length; i++) {
    const other = bodies[i];
    if (other !== body && other.tier === tier && !other.explosive) return true;
  }
  const queued = (upcoming || []).slice(0, lookahead);
  if (queued.indexOf(tier) >= 0) return true;
  if (queued.length >= lookahead) return false;
  return (probs[tier - 1] || 0) > 0;
}

export function eligibleQuestBodies(bodies, ctx) {
  const q = ctx.tuning.quest;
  const out = [];
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (!b || b.explosive || b.clearing || b.playerBomb) continue;
    if (q.tiers.indexOf(b.tier) < 0) continue;
    if (b.tier === q.kingTier) continue;
    if (ctx.activeId != null && b.id === ctx.activeId) continue;
    if (tooNearDanger(b, ctx.dangerY, q.dangerMarginPx)) continue;
    if (!isMergeable(b, bodies, ctx.upcoming, ctx.probs, q.lookaheadDrops)) continue;
    if (!nearTop(b, bodies, q.target)) continue;
    out.push(b);
  }
  return out;
}

export function pickQuestBody(bodies, ctx, rng) {
  const pool = eligibleQuestBodies(bodies, ctx);
  if (!pool.length) return null;
  let i = Math.floor(rng() * pool.length);
  if (i >= pool.length) i = pool.length - 1;
  if (i < 0) i = 0;
  return pool[i];
}

export function questDue(state, playSec, tuning) {
  if (state.active) return false;
  if (playSec < tuning.quest.firstAtSec) return false;
  if (state.dropsLeft > 0) return false;
  return true;
}

export function startQuest(state, body, tuning) {
  state.active = {
    id: body.id,
    tier: body.tier,
    turns: questTurns(body.tier, tuning),
  };
  state.expiring = false;
  state.dropsLeft = 0;
  return { event: "quest_start", turns: state.active.turns, tier: body.tier };
}

/**
 * One committed drop.
 * An active quest spends a turn. Reaching 0 waits expireGraceMs (in play seconds)
 * so that drop can still merge. With no quest, the drop spends the cooldown.
 */
export function onQuestDrop(state, playSec, tuning) {
  if (state.active) {
    state.active.turns -= 1;
    if (state.active.turns <= 0) {
      state.active.turns = 0;
      state.expiring = true;
      state.expireAtSec = playSec + tuning.quest.expireGraceMs / 1000;
      return { event: "quest_tick", turns: 0, last: false };
    }
    const last = state.active.turns <= tuning.quest.lastTurnAt;
    return { event: last ? "quest_last_turn" : "quest_tick", turns: state.active.turns, last };
  }
  if (state.dropsLeft > 0) state.dropsLeft -= 1;
  return null;
}

export function onQuestMerge(state, bodyIds, tuning) {
  if (!state.active || bodyIds.indexOf(state.active.id) < 0) return null;
  const coins = questCoins(state.active.tier, tuning);
  const tier = state.active.tier;
  endQuest(state, tuning);
  return { event: "quest_success", coins, tier };
}

export function onQuestDestroyed(state, bodyIds, tuning) {
  if (!state.active || bodyIds.indexOf(state.active.id) < 0) return null;
  endQuest(state, tuning);
  return { event: "quest_fail", coins: 0 };
}

export function tickQuestExpire(state, playSec, tuning) {
  if (!state.active || !state.expiring) return null;
  if (playSec < state.expireAtSec) return null;
  endQuest(state, tuning);
  return { event: "quest_fail", coins: 0 };
}

/** Target rule: nothing rests on it, and its top is within maxRowsFromTop rows of the pile top. */
export function nearTop(b, bodies, cfg) {
  if (!cfg) return true;
  if (cfg.requireUncovered) {
    for (const o of bodies) {
      if (o === b || o.busy || o.clearing || o.falling) continue;
      if (o.y >= b.y) continue;
      const rr = o.r + b.r + 3;
      const dx = o.x - b.x;
      const dy = o.y - b.y;
      if (dx * dx + dy * dy <= rr * rr) return false;
    }
  }
  if (cfg.maxRowsFromTop > 0) {
    let top = Infinity;
    for (const o of bodies) {
      if (o.busy || o.falling || o.explosive) continue;
      top = Math.min(top, o.y - o.r);
    }
    if (b.y - b.r - top > cfg.maxRowsFromTop * (cfg.rowPx || 36)) return false;
  }
  return true;
}

function endQuest(state, tuning) {
  state.active = null;
  state.expiring = false;
  state.dropsLeft = tuning.quest.dropsAfterEnd;
}
