/**
 * Round 7 starting values (청4, 2026-12-16).
 * Change numbers here. The game and the bomb ring read this file.
 *
 * Friction follows the spec ramp: 0.25 until 60s, then 0.12.
 * The old constant 0.4 is the previous build, not a third step.
 */
export const TUNING = {
  physics: {
    frictionRamp: [
      { untilSec: 60, friction: 0.25 },
      { untilSec: Infinity, friction: 0.12 },
    ],
    restitution: 0.28,
    frictionAir: 0.006,
    gravityPxPerS2: 1550,
    spawnSpinRadPerS: 1.2,
    dropCooldownMs: 450,
    // Collision radius stays 1 until 60s, then grows to 1.06 at 120s. Drawn size does not change.
    collisionScaleRamp: [
      { atSec: 60, scale: 1.0 },
      { atSec: 120, scale: 1.06 },
    ],
  },
  dropTierTable: [
    { fromSec: 0, probs: [60, 40, 0, 0, 0] },
    { fromSec: 30, probs: [55, 38, 7, 0, 0] },
    { fromSec: 45, probs: [52, 38, 10, 0, 0] },
    { fromSec: 60, probs: [44, 34, 18, 4, 0] },
    { fromSec: 90, probs: [34, 30, 22, 10, 4] },
    { fromSec: 120, probs: [30, 28, 22, 13, 7] },
    { fromSec: 180, probs: [26, 26, 23, 15, 10] },
  ],
  quest: {
    tiers: [2, 3, 4, 5],
    turnsPlus: 4,
    coinsFromTier2: [5, 8, 12, 16],
    firstAtSec: 60,
    dropsAfterEnd: 14,
    target: { requireUncovered: true, maxRowsFromTop: 3, rowPx: 36 },
    dangerMarginPx: 90,
    lookaheadDrops: 3,
    kingTier: 8,
    lastTurnAt: 2,
    // The drop that spends the last turn can still merge before the quest fails.
    expireGraceMs: 1500,
    // Lower-edge fallback: the badge's top sits this many radii below the jelly centre.
    questBadgeLowerOffsetR: 0.8,
  },
  bomb: {
    radiusPx: 130,
    removeMaxTier: 6,
    pointsPerJelly: 20,
    pointsCap: 10,
  },
  remove: {
    price: 70,
    maxPerRun: 2,
    adPerRun: 1,
    kingTier: 8,
  },
  rewardedRemove: {
    perDay: 5,
    cooldownSec: 60,
  },
  // Danger-line free remove stays hidden until the run is this old.
  removeAdOfferMinSec: 90,
  // bomb_destroy is the only effect timing kept here. The other effect timings live in anim/v7/anim-v7-config.js.
  fx: {
    bomb_destroy: { staggerMs: 40, durationMs: 280 },
  },
};

/** Friction at this many seconds of play. The ramp is closed at the start and open at the end. */
export function frictionAt(playSec) {
  const t = playSec > 0 ? playSec : 0;
  const ramp = TUNING.physics.frictionRamp;
  for (let i = 0; i < ramp.length; i++) {
    if (t < ramp[i].untilSec) return ramp[i].friction;
  }
  return ramp[ramp.length - 1].friction;
}

/** Signed spin in rad/s, uniform in [-max, max]. rng returns [0, 1). */
export function spawnSpin(rng, max = TUNING.physics.spawnSpinRadPerS) {
  return (rng() * 2 - 1) * max;
}

/** Collision radius scale. 1 until the first key, then linear to the next, then the last value. */
export function collisionScaleAt(sec) {
  const r = TUNING.physics.collisionScaleRamp;
  if (!r || !r.length) return 1;
  const t = sec > 0 ? sec : 0;
  if (t <= r[0].atSec) return r[0].scale;
  for (let i = 1; i < r.length; i++) {
    if (t < r[i].atSec) {
      const a = r[i - 1];
      const b = r[i];
      return a.scale + (b.scale - a.scale) * (t - a.atSec) / (b.atSec - a.atSec);
    }
  }
  return r[r.length - 1].scale;
}
