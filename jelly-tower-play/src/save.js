import { isLang } from "./i18n.js";

const KEY = "jtm.save.v1";

export function emptySave() {
  return {
    best: 0,
    coins: 0,
    lang: null,
    langManual: false,
    tier8Claimed: false,
    roundsStarted: 0,
    dailyDate: "",
    dailyFirstClaimed: false,
    adCoinsToday: 0,
    adCoinAt: 0,
    bombs: 0,
  };
}

export function loadSave() {
  const base = emptySave();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (raw && typeof raw === "object") {
      if (typeof raw.best === "number") base.best = raw.best;
      if (typeof raw.coins === "number") base.coins = raw.coins;
      if (isLang(raw.lang)) base.lang = raw.lang;
      if (raw.langManual) base.langManual = true;
      if (raw.tier8Claimed) base.tier8Claimed = true;
      if (typeof raw.roundsStarted === "number") base.roundsStarted = raw.roundsStarted;
      if (typeof raw.dailyDate === "string") base.dailyDate = raw.dailyDate;
      if (raw.dailyFirstClaimed) base.dailyFirstClaimed = true;
      if (typeof raw.adCoinsToday === "number") base.adCoinsToday = raw.adCoinsToday;
      if (typeof raw.adCoinAt === "number") base.adCoinAt = raw.adCoinAt;
      if (typeof raw.bombs === "number" && raw.bombs > 0) base.bombs = raw.bombs;
    }
  } catch (e) { /* keep defaults */ }
  return base;
}

export function writeSave(save) {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* private mode */ }
}

export function todayKey(date) {
  const d = date || new Date();
  return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
}

export function rollDaily(save, date) {
  const key = todayKey(date);
  if (save.dailyDate !== key) {
    save.dailyDate = key;
    save.dailyFirstClaimed = false;
    save.adCoinsToday = 0;
  }
  return save;
}
