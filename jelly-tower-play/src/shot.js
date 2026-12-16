/**
 * Store-screenshot scenes. Nothing here runs unless the page URL has ?shot=.
 * An empty or unknown value stays null so the game boots as usual.
 */
export const NEW_BEST_SCORE = 2400;

/** Eight settled jellies, mixed tiers, small enough to sit in the jar. */
export const AIM_TIERS = [1, 2, 3, 4, 2, 5, 3, 1];

export const AIM_POINT = { x: 180, y: 280 };

export function shotFromSearch(search) {
  if (search == null || search === "") return null;
  const text = String(search);
  const params = new URLSearchParams(text.charAt(0) === "?" ? text.slice(1) : text);
  const shot = params.get("shot");
  if (!shot) return null;
  if (shot === "newbest") {
    return {
      id: "newbest",
      score: NEW_BEST_SCORE,
      bestBefore: 0,
      watchAd: false,
      showCoins: true,
    };
  }
  if (shot === "aim") {
    return { id: "aim", tiers: AIM_TIERS.slice(), aim: { x: AIM_POINT.x, y: AIM_POINT.y } };
  }
  return null;
}

/**
 * Resting spots for the aim scene. radii is tier → radius.
 * bounds is the jar interior { left, right, floor }.
 */
export function aimBodies(radii, bounds, tiers = AIM_TIERS) {
  const rad = (tier) => radii[tier];
  const gap = 4;
  const left = bounds.left + 8;
  const right = bounds.right - 8;
  const bottom = tiers.slice(0, 4);
  const top = tiers.slice(4);
  const rowWidth = (row) => row.reduce((sum, tier) => sum + rad(tier) * 2, 0) + gap * (row.length - 1);
  const placeRow = (row, yFor) => {
    let x = (left + right) / 2 - rowWidth(row) / 2;
    const out = [];
    for (const tier of row) {
      const r = rad(tier);
      x += r;
      out.push({ tier, x, y: yFor(r), r });
      x += r + gap;
    }
    return out;
  };
  const lower = placeRow(bottom, (r) => bounds.floor - r);
  const ceiling = Math.min(...lower.map((body) => body.y - body.r));
  const upper = placeRow(top, (r) => ceiling - 2 - r);
  return lower.concat(upper).map(({ tier, x, y }) => ({ tier, x, y }));
}
