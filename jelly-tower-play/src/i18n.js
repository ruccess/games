export const STR = {
  en: {
    retry: "Retry",
    continueAd: "Watch ad to continue",
    continueLeft: "1/1",
    coinAd: "Ad +{n}",
    orCoins: "or {n} coins",
    prepAsk: "Start with a bomb?",
    bombAd: "Watch ad",
    bombHint: "Tap where to drop",
    bombFull: "You can hold 2 bombs",
    bombCoin: "{n} coins",
    gameOverTitle: "GAME OVER",
    scoreWord: "SCORE",
    newBestBanner: "NEW BEST!",
    best: "Best",
    menu: "Menu",
    resume: "Resume",
    soundOn: "Sound on",
    soundOff: "Sound off",
    hint: "Tap to drop",
    bombStart: "Boom jelly",
    adCoins: "+{n}",
    toBest: "{n} to best",
    toBoom: "{n} merges to boom",
    boomReady: "A boom was right there",
    coinFail: "Not enough coins",
    adFail: "Ad didn't play. Coins still work.",
    adMock: "Ad",
  },
  ko: {
    retry: "다시 하기",
    continueAd: "광고 보고 이어하기",
    continueLeft: "1/1",
    coinAd: "광고 보고 +{n}",
    orCoins: "또는 코인 {n}",
    prepAsk: "폭탄으로 시작할까요?",
    bombAd: "광고 보고 받기",
    bombHint: "놓을 곳을 누르세요",
    bombFull: "폭탄은 최대 2개까지 가질 수 있어요",
    bombCoin: "코인 {n}",
    gameOverTitle: "게임 오버",
    scoreWord: "점수",
    newBestBanner: "신기록!",
    best: "최고",
    menu: "메뉴",
    resume: "계속",
    soundOn: "소리 켜짐",
    soundOff: "소리 꺼짐",
    hint: "눌러서 떨어뜨리기",
    bombStart: "펑 젤리",
    adCoins: "+{n}",
    toBest: "신기록까지 {n}점",
    toBoom: "폭발까지 {n}번 남았어요",
    boomReady: "폭발이 코앞이었어요!",
    coinFail: "코인이 부족해요",
    adFail: "광고를 불러오지 못했어요. 코인으로 할 수 있어요",
    adMock: "광고",
  },
};

/** ko* → ko, everything else → en. */
export function langFromTag(tag) {
  return String(tag || "en").toLowerCase().startsWith("ko") ? "ko" : "en";
}

/**
 * Real SDK: systemInfo.locale. Mock or missing SDK (adstub / localhost): navigator.language.
 * A real SDK with no locale stays English and does not read the browser language.
 */
export function pickLang(sdk, navigatorLanguage) {
  const unavailable = !sdk || sdk.__mock;
  if (unavailable) return langFromTag(navigatorLanguage);
  const info = sdk.user && sdk.user.systemInfo;
  return langFromTag(info && info.locale);
}

export function t(lang, key, vars) {
  const table = STR[lang] || STR.en;
  let s = table[key] != null ? table[key] : STR.en[key] || key;
  if (vars) {
    for (const k of Object.keys(vars)) s = s.replaceAll("{" + k + "}", String(vars[k]));
  }
  return s;
}

/** Continue-card coin line. "or" / "또는" only sits beside the rewarded-ad button. */
export function continueCoinLabel(lang, n, showAd) {
  const full = t(lang, "orCoins", { n });
  if (showAd) return full;
  return full.replace(/^(?:또는|or)\s+/, "");
}
