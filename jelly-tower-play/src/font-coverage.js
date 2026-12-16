import { STR } from "./i18n.js";

/** Glyphs that show up only after a number is formatted, or as a hardcoded mark. */
export const EXTRA = "0123456789,+x!%";

export function isHangul(ch) {
  const c = ch.codePointAt(0);
  return (c >= 0xac00 && c <= 0xd7a3) || (c >= 0x3131 && c <= 0x318e) || (c >= 0x1100 && c <= 0x11ff);
}

/** Drop {placeholders}. The braces themselves are never drawn. */
export function plain(text) {
  return String(text).replace(/\{[a-zA-Z0-9]+\}/g, "");
}

export function charsIn(texts) {
  const set = new Set(EXTRA);
  for (const text of texts) {
    for (const ch of plain(text)) set.add(ch);
  }
  return [...set].sort();
}

/**
 * Which shipped face draws which copy.
 * Do Hyeon: Korean body (hints, buttons, toasts).
 * Jua: Korean titles and coin figures, and every juice card in both languages
 * (the card stack is Jua, then Fredoka).
 * Fredoka: English body, titles, and coin figures. It has no Hangul, so Korean
 * copy is never assigned to it.
 * Both Korean faces also carry the English letters, so a new Latin character
 * in either table cannot fall through to a system font.
 */
export function coverage(extra = { ko: [], en: [] }) {
  const ko = [...Object.values(STR.ko), ...(extra.ko || []), "English", "한국어", "x1"];
  const en = [...Object.values(STR.en), ...(extra.en || []), "x1"];
  const all = charsIn(ko.concat(en));
  const fredoka = charsIn(en).filter((ch) => !isHangul(ch));
  return {
    "Do Hyeon": all,
    Jua: all,
    Fredoka: fredoka,
  };
}

/** Labels juice draws from anim-config before the game overwrites a few of them. */
export function extraFromAnim(cfg) {
  const hero = cfg.effects.gameover.hero.labels;
  const pre = cfg.effects.prerun.labels;
  return {
    ko: Object.values(hero.ko).concat([pre.title, pre.ad, pre.coin]),
    en: Object.values(hero.en),
  };
}
