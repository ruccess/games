/** Remove-one-jelly item. Coin buys and the rewarded ad share one per-run cap. */

import { TUNING } from "./tuning.js";

export function createRemove() {
  return {
    used: 0,
    adUsed: false,
    free: false,
    mode: null,
    selectedId: null,
    source: null,
  };
}

export function removeOffers(run, coins, danger, adReady, playSec) {
  const room = run.used < TUNING.remove.maxPerRun && !run.mode;
  const aged = (playSec || 0) >= TUNING.removeAdOfferMinSec;
  return {
    buy: room,
    ad: room && !!danger && !!adReady && !run.adUsed && !run.free && aged,
    free: room && !!run.free,
    coins,
  };
}

export function noteRemoveAd(run) {
  run.adUsed = true;
  run.free = true;
}

export function openRemove(run, source) {
  run.mode = "select";
  run.selectedId = null;
  run.source = source;
}

export function canTargetRemove(body, ctx) {
  if (!body || body.explosive || body.playerBomb || body.clearing) return false;
  if (body.tier === ctx.kingTier) return false;
  if (ctx.questId != null && body.id === ctx.questId) return false;
  return true;
}

/** Empty body cancels. A second tap on the highlighted jelly confirms. */
export function removeTap(run, body, ctx) {
  if (!run.mode) return { event: null };
  if (!body) {
    run.mode = null;
    run.selectedId = null;
    run.source = null;
    return { event: "remove_cancel" };
  }
  if (!canTargetRemove(body, ctx)) return { event: "remove_denied", id: body.id };
  if (run.selectedId === body.id) return { event: "remove_poof", id: body.id };
  run.selectedId = body.id;
  return { event: "remove_select", id: body.id };
}

export function confirmRemove(run) {
  if (!run.mode || run.selectedId == null) return { event: null };
  return { event: "remove_poof", id: run.selectedId };
}

export function cancelRemove(run) {
  if (!run.mode) return { event: null };
  run.mode = null;
  run.selectedId = null;
  run.source = null;
  return { event: "remove_cancel" };
}

export function removePrice(run) {
  return run.source === "coin" ? TUNING.remove.price : 0;
}

/** Call after the coin spend (if any) has succeeded. */
export function finishRemove(run) {
  if (run.source === "ad") run.free = false;
  run.used += 1;
  run.mode = null;
  run.selectedId = null;
  run.source = null;
}
