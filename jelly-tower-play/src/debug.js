/**
 * Debug overlay. When `enabled` is false the overlay is not created and tick is a no-op.
 */
export function createDebugOverlay(enabled, doc) {
  if (!enabled) return { enabled: false, tick() {} };
  const root = doc || document;
  const el = root.createElement("pre");
  el.id = "jtm-debug";
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:9;margin:0;padding:6px 8px;background:rgba(10,16,32,.72);color:#d7ecff;font:11px/1.35 ui-monospace,monospace;pointer-events:none;white-space:pre;border-radius:8px";
  (root.body || root.documentElement).appendChild(el);
  return {
    enabled: true,
    el,
    tick(info) {
      el.textContent = formatDebug(info);
    },
  };
}

export function formatDebug(info) {
  const lines = [];
  const sec = Math.max(0, info.secondsUntilInterstitial);
  lines.push("interstitial " + sec.toFixed(1) + "s");
  const ratio = info.best > 0 ? info.score / info.best : null;
  lines.push(
    "continue " + (info.wouldOffer ? "yes" : "no") +
    "  score " + info.score +
    " / best " + info.best +
    "  ratio " + (ratio == null ? "n/a" : ratio.toFixed(3)) +
    "  min " + info.minRatio
  );
  lines.push("ads:");
  const events = info.events || [];
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    const ts = new Date(e.t).toISOString();
    lines.push(e.phase + " " + e.type + " " + ts + (e.code ? " " + e.code : ""));
  }
  return lines.join("\n");
}
