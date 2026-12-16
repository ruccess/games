import { JELLY_NAMES, LANGS, STR } from "./i18n.js";

/** Glyphs that show up only after a number is formatted, or as a hardcoded mark. */
export const EXTRA = "0123456789,+x!%";

const LATIN = ["en", "es", "pt-BR", "tr", "fr", "de"];
const ROUNDED = ["ja", "ru"];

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

function textsFor(id) {
  const native = LANGS.find((row) => row.id === id);
  const names = JELLY_NAMES[id] ? Object.values(JELLY_NAMES[id]) : [];
  return [...Object.values(STR[id] || {}), ...names, native ? native.name : ""];
}

/**
 * Which shipped face draws which copy.
 * Do Hyeon and Jua: Korean body, titles, and the Korean picker name.
 * Fredoka: English and the Latin languages, including Turkish. ğ, ş and İ
 * are not in the source font; the subsetter builds them from base + mark.
 * M PLUS Rounded 1c: Japanese and Russian only, loaded when one of those is active.
 */
export function coverage(extra = { ko: [], en: [] }) {
  const ko = textsFor("ko").concat(extra.ko || [], "x1");
  const fredoka = ["x1"].concat(extra.en || []);
  for (const id of LATIN) fredoka.push(...textsFor(id));
  const rounded = ["x1"];
  for (const id of ROUNDED) rounded.push(...textsFor(id));
  return {
    "Do Hyeon": charsIn(ko),
    Jua: charsIn(ko),
    Fredoka: charsIn(fredoka).filter((ch) => !isHangul(ch)),
    "M PLUS Rounded 1c": charsIn(rounded).filter((ch) => !isHangul(ch)),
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
