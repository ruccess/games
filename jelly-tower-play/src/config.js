/**
 * Starting balance + ad policy. Round 7 numbers live in tuning.js.
 * Radii of the jellies are NOT authoritative here — design/jelly_radii.json is.
 * The two blast radii below are the ones to retune: boom jelly (every 10th merge)
 * and the purchased bomb. The aim ring is drawn at the bomb radius from tuning.
 */
import { TUNING, frictionAt } from "./tuning.js";

export const BUILD = "7g";
export const BOOM_JELLY_RADIUS = 110;
export const BOMB_BLAST_RADIUS = TUNING.bomb.radiusPx;
export const BALANCE = {
  mergeScore: [10, 30, 60, 100, 150, 210, 280, 360],
  tier8VanishBonus: 500,
  comboMult: [1, 1, 1.25, 1.5, 1.75, 2, 2, 2],
  comboWindowMs: 800,
  radiusRatio: [1.0, 1.33, 1.72, 2.17, 2.67, 3.22, 3.83, 4.56],
  explosion: {
    everyNthMerge: 10,
    radiusRatio: 1.7,
    chargeMs: 600,
    boomRadiusPx: BOOM_JELLY_RADIUS,
    bombRadiusPx: BOMB_BLAST_RADIUS,
    impulsePxPerS: 520,
    bombImpulsePxPerS: 700,
    bombRemoveMaxTier: TUNING.bomb.removeMaxTier,
    hitScorePerJelly: TUNING.bomb.pointsPerJelly,
    hitScoreCap: TUNING.bomb.pointsCap,
    spawnLockMs: 1500,
  },
  physics: {
    fixedDtMs: 8.333,
    substeps: 2,
    gravityPxPerS2: TUNING.physics.gravityPxPerS2,
    restitution: TUNING.physics.restitution,
    friction: TUNING.physics.frictionRamp[0].friction,
    frictionAt,
    frictionAir: TUNING.physics.frictionAir,
    mergeDelayMs: 40,
    mergePopImpulsePxPerS: 120,
    dropCooldownMs: TUNING.physics.dropCooldownMs,
    mergeSlopPx: 4,
    tier8MergeSlopPx: 14,
  },
  // The over-line timer lives in anim-config effects.danger.over_line.game_over_timer_ms.
  danger: { lineY: 120, warnMarginPx: 40, graceAfterSpawnMs: 3000 },
  dropTierTable: TUNING.dropTierTable,
  firstDrops: [1, 1, 2],
  breather: { everySec: 45, lengthSec: 12, probs: [70, 30, 0, 0, 0] },
  assist: { noMergeDropsLimit: 8, nearDangerProbMult: 8, nearDangerDrops: 5, nearDangerMarginPx: 90 },
  coins: {
    perRound: { divisor: 100, cap: 60 },
    newRecord: 20,
    perMerge: 0,
    firstTier8Once: 0,
    dailyFirstRound: 0,
  },
};

export const CFG = {
  ADS_ENABLED: true,
  INTERSTITIAL_MIN_INTERVAL_SEC: 180,
  REWARDED_INTERSTITIAL_BLOCK_SEC: 60,
  SKIP_INTERSTITIAL_WHEN_CONTINUE_OFFERED: true,
  CONTINUE_OFFER_MIN_RATIO: 0.7,
};

/** Coin prices. Drawn in code. Rewarded rewards are also buyable with coins. Swap is not in v1. */
export const SHOP = {
  continue: 150,
  bomb: 100,
  playBombMax: 2,
  remove: TUNING.remove.price,
  adCoinsPerDay: TUNING.rewardedRemove.perDay,
  adCoinCooldownSec: TUNING.rewardedRemove.cooldownSec,
};

export const BOARD = {
  w: 360,
  h: 640,
  left: 33,
  right: 327,
  floor: 610,
  // Drawn so the 9-slice inner edge sits on the walls and the floor.
  // Left stroke is sprite x=23 of the 100px slice (11.5 logical). The bottom
  // stroke starts 16 logical px above the outer bottom (sprite y=328 of 360).
  jar: { x: 21.5, y: 96, w: 317.5, h: 530 },
  dangerY: 120,
};
