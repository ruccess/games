/** Picker order. Native names are what the button and the list show. */
export const LANGS = [
  { id: "en", name: "English" },
  { id: "es", name: "Español" },
  { id: "pt-BR", name: "Português (Brasil)" },
  { id: "tr", name: "Türkçe" },
  { id: "fr", name: "Français" },
  { id: "de", name: "Deutsch" },
  { id: "ru", name: "Русский" },
  { id: "ja", name: "日本語" },
  { id: "ko", name: "한국어" },
];

/**
 * Character names. en and ko on screen come from jelly_radii; these copies
 * keep the same words in the font subset. The game title stays Latin.
 */
export const JELLY_NAMES = {
  en: {
    tier1: "Shy Pip",
    tier2: "Mew Bounce",
    tier3: "Cheeky Tuft",
    tier4: "Sprout Smirk",
    tier5: "Zippy Antenna",
    tier6: "Headband Hero",
    tier7: "Angel Whisper",
    tier8: "Jelly King",
    boom: "Boom Jelly",
  },
  es: {
    tier1: "Pip Tímido",
    tier2: "Miau Rebote",
    tier3: "Mechón Pillo",
    tier4: "Brote Pícaro",
    tier5: "Antena Zip",
    tier6: "Héroe Cinta",
    tier7: "Ángel Suave",
    tier8: "Rey Gelatina",
    boom: "Gelatina Boom",
  },
  "pt-BR": {
    tier1: "Pip Tímido",
    tier2: "Miau Pulo",
    tier3: "Tufo Sapeca",
    tier4: "Broto Maroto",
    tier5: "Antena Zip",
    tier6: "Herói Faixa",
    tier7: "Anjo Sussurro",
    tier8: "Rei Gelatina",
    boom: "Gelatina Boom",
  },
  tr: {
    tier1: "Utangaç Pip",
    tier2: "Miyav Zıp",
    tier3: "Yaramaz Tutam",
    tier4: "Filiz Sırıtış",
    tier5: "Hızlı Anten",
    tier6: "Bant Kahraman",
    tier7: "Melek Fısıltı",
    tier8: "Jöle Kral",
    boom: "Patlama Jölesi",
  },
  fr: {
    tier1: "Pip Timide",
    tier2: "Miaou Rebond",
    tier3: "Touffe Maline",
    tier4: "Pousse Malice",
    tier5: "Antenne Zip",
    tier6: "Héros Bandeau",
    tier7: "Ange Murmure",
    tier8: "Roi Gelée",
    boom: "Gelée Boum",
  },
  de: {
    tier1: "Scheuer Pip",
    tier2: "Miau Hüpfer",
    tier3: "Frecher Schopf",
    tier4: "Spross Grinser",
    tier5: "Flinke Antenne",
    tier6: "Stirnband-Held",
    tier7: "Engel Flüster",
    tier8: "Gelee-König",
    boom: "Bumm-Gelee",
  },
  ru: {
    tier1: "Скромный Пип",
    tier2: "Мяу Прыг",
    tier3: "Хитрый Хохолок",
    tier4: "Росток Ухмылка",
    tier5: "Шустрая Антенна",
    tier6: "Герой Повязка",
    tier7: "Ангел Шёпот",
    tier8: "Желейный Король",
    boom: "Желе-Бум",
  },
  ja: {
    tier1: "はずかしピップ",
    tier2: "ニャンバウンド",
    tier3: "いたずらふさ",
    tier4: "めばえニコ",
    tier5: "ぴかぴかアンテナ",
    tier6: "はちまきヒーロー",
    tier7: "てんしのささやき",
    tier8: "ゼリーキング",
    boom: "ボムゼリー",
  },
  ko: {
    tier1: "수줍 방울이",
    tier2: "뽀잉냥",
    tier3: "장난 삐삐",
    tier4: "새싹 능청이",
    tier5: "반짝 더듬이",
    tier6: "불끈 머리띠",
    tier7: "살랑 날개",
    tier8: "젤리 대왕",
    boom: "펑 젤리",
  },
};

export const STR = {
  en: {
    retry: "Retry",
    continueAd: "Watch ad to continue",
    continueLeft: "1/1",
    coinAd: "Ad: remove 1",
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
    adCoins: "Remove 1",
    toBest: "{n} to best",
    toBoom: "{n} merges to boom",
    boomReady: "A boom was right there",
    coinFail: "Not enough coins",
    adFail: "Ad didn't play. Coins still work.",
    adMock: "Ad",
    removeHint: "Tap a jelly to remove",
    removeAgain: "Tap again to remove",
    removeNo: "Can't remove this one",
  },
  es: {
    retry: "Otra vez",
    continueAd: "Ver anuncio y seguir",
    continueLeft: "1/1",
    coinAd: "Anuncio: quita 1",
    orCoins: "o {n} monedas",
    prepAsk: "¿Empiezas con una bomba?",
    bombAd: "Ver anuncio",
    bombHint: "Toca dónde soltar",
    bombFull: "Puedes llevar 2 bombas",
    bombCoin: "{n} monedas",
    gameOverTitle: "FIN",
    scoreWord: "PUNTOS",
    newBestBanner: "¡NUEVO RÉCORD!",
    best: "Mejor",
    menu: "Menú",
    resume: "Seguir",
    soundOn: "Sonido sí",
    soundOff: "Sonido no",
    hint: "Toca para soltar",
    bombStart: "Gelatina boom",
    adCoins: "Quita 1",
    toBest: "{n} para el récord",
    toBoom: "{n} fusiones al boom",
    boomReady: "El boom estaba ahí",
    coinFail: "Faltan monedas",
    adFail: "El anuncio falló. Las monedas sirven.",
    adMock: "Anuncio",
    removeHint: "Toca una gelatina para quitarla",
    removeAgain: "Toca otra vez para quitarla",
    removeNo: "Esta no se puede quitar",
  },
  "pt-BR": {
    retry: "De novo",
    continueAd: "Ver anúncio e seguir",
    continueLeft: "1/1",
    coinAd: "Anúncio: tira 1",
    orCoins: "ou {n} moedas",
    prepAsk: "Começar com uma bomba?",
    bombAd: "Ver anúncio",
    bombHint: "Toque onde soltar",
    bombFull: "Dá para levar 2 bombas",
    bombCoin: "{n} moedas",
    gameOverTitle: "FIM",
    scoreWord: "PONTOS",
    newBestBanner: "NOVO RECORDE!",
    best: "Recorde",
    menu: "Menu",
    resume: "Continuar",
    soundOn: "Som ligado",
    soundOff: "Som desligado",
    hint: "Toque para soltar",
    bombStart: "Gelatina boom",
    adCoins: "Tira 1",
    toBest: "{n} para o recorde",
    toBoom: "{n} fusões até o boom",
    boomReady: "O boom estava ali",
    coinFail: "Moedas insuficientes",
    adFail: "O anúncio falhou. As moedas servem.",
    adMock: "Anúncio",
    removeHint: "Toque uma gelatina para tirar",
    removeAgain: "Toque de novo para tirar",
    removeNo: "Essa não dá para tirar",
  },
  tr: {
    retry: "Tekrar",
    continueAd: "Reklam izle, devam",
    continueLeft: "1/1",
    coinAd: "Reklam: 1 sil",
    orCoins: "veya {n} jeton",
    prepAsk: "Bomba ile başla?",
    bombAd: "Reklam izle",
    bombHint: "Bırakacağın yere dokun",
    bombFull: "En fazla 2 bomba",
    bombCoin: "{n} jeton",
    gameOverTitle: "OYUN BİTTİ",
    scoreWord: "SKOR",
    newBestBanner: "YENİ REKOR!",
    best: "Rekor",
    menu: "Menü",
    resume: "Devam",
    soundOn: "Ses açık",
    soundOff: "Ses kapalı",
    hint: "Dokun ve bırak",
    bombStart: "Patlama jölesi",
    adCoins: "1 sil",
    toBest: "Rekora {n} kaldı",
    toBoom: "Patlamaya {n} birleşme",
    boomReady: "Patlama çok yakındı",
    coinFail: "Jeton yetmiyor",
    adFail: "Reklam açılmadı. Jeton olur.",
    adMock: "Reklam",
    removeHint: "Silmek için bir jöleye dokun",
    removeAgain: "Silmek için tekrar dokun",
    removeNo: "Bu jöle silinemez",
  },
  fr: {
    retry: "Rejouer",
    continueAd: "Une pub pour continuer",
    continueLeft: "1/1",
    coinAd: "Pub : retire 1",
    orCoins: "ou {n} pièces",
    prepAsk: "Commencer avec une bombe ?",
    bombAd: "Voir une pub",
    bombHint: "Touche où lâcher",
    bombFull: "Tu peux garder 2 bombes",
    bombCoin: "{n} pièces",
    gameOverTitle: "FIN",
    scoreWord: "SCORE",
    newBestBanner: "NOUVEAU RECORD !",
    best: "Record",
    menu: "Menu",
    resume: "Reprendre",
    soundOn: "Son activé",
    soundOff: "Son coupé",
    hint: "Touche pour lâcher",
    bombStart: "Gelée boum",
    adCoins: "Retire 1",
    toBest: "{n} avant le record",
    toBoom: "{n} fusions avant le boum",
    boomReady: "Le boum était là",
    coinFail: "Pas assez de pièces",
    adFail: "La pub a raté. Les pièces marchent.",
    adMock: "Pub",
    removeHint: "Touche une gelée à retirer",
    removeAgain: "Touche encore pour retirer",
    removeNo: "Celle-là ne part pas",
  },
  de: {
    retry: "Nochmal",
    continueAd: "Werbung, dann weiter",
    continueLeft: "1/1",
    coinAd: "Werbung: 1 weg",
    orCoins: "oder {n} Münzen",
    prepAsk: "Mit einer Bombe starten?",
    bombAd: "Werbung schauen",
    bombHint: "Tippe, wo sie fällt",
    bombFull: "Du kannst 2 Bomben haben",
    bombCoin: "{n} Münzen",
    gameOverTitle: "VORBEI",
    scoreWord: "PUNKTE",
    newBestBanner: "NEUER REKORD!",
    best: "Rekord",
    menu: "Menü",
    resume: "Weiter",
    soundOn: "Ton an",
    soundOff: "Ton aus",
    hint: "Tippen zum Fallen",
    bombStart: "Bumm-Gelee",
    adCoins: "1 weg",
    toBest: "noch {n} zum Rekord",
    toBoom: "noch {n} bis zum Bumm",
    boomReady: "Der Bumm war so nah",
    coinFail: "Zu wenig Münzen",
    adFail: "Werbung ging nicht. Münzen gehen.",
    adMock: "Werbung",
    removeHint: "Tippe ein Gelee zum Entfernen",
    removeAgain: "Nochmal tippen zum Entfernen",
    removeNo: "Dieses Gelee geht nicht",
  },
  ru: {
    retry: "Ещё раз",
    continueAd: "Реклама и дальше",
    continueLeft: "1/1",
    coinAd: "Реклама: убрать 1",
    orCoins: "или {n} монет",
    prepAsk: "Начать с бомбы?",
    bombAd: "Смотреть рекламу",
    bombHint: "Нажми, куда бросить",
    bombFull: "Можно держать 2 бомбы",
    bombCoin: "{n} монет",
    gameOverTitle: "КОНЕЦ",
    scoreWord: "СЧЁТ",
    newBestBanner: "НОВЫЙ РЕКОРД!",
    best: "Рекорд",
    menu: "Меню",
    resume: "Дальше",
    soundOn: "Звук вкл",
    soundOff: "Звук выкл",
    hint: "Нажми, чтобы бросить",
    bombStart: "Желе-бум",
    adCoins: "Убрать 1",
    toBest: "{n} до рекорда",
    toBoom: "{n} до бума",
    boomReady: "Бум был рядом",
    coinFail: "Мало монет",
    adFail: "Реклама не вышла. Монеты работают.",
    adMock: "Реклама",
    removeHint: "Нажми на желе, чтобы убрать",
    removeAgain: "Нажми ещё раз, чтобы убрать",
    removeNo: "Это желе нельзя убрать",
  },
  ja: {
    retry: "もう一回",
    continueAd: "広告を見て続ける",
    continueLeft: "1/1",
    coinAd: "広告で1つ消す",
    orCoins: "またはコイン{n}",
    prepAsk: "ボムで始める？",
    bombAd: "広告を見る",
    bombHint: "落とす場所をタップ",
    bombFull: "ボムは2つまで",
    bombCoin: "コイン{n}",
    gameOverTitle: "ゲームオーバー",
    scoreWord: "スコア",
    newBestBanner: "しんきろく！",
    best: "ベスト",
    menu: "メニュー",
    resume: "つづける",
    soundOn: "サウンドオン",
    soundOff: "サウンドオフ",
    hint: "タップして落とす",
    bombStart: "ボムゼリー",
    adCoins: "1つ消す",
    toBest: "ベストまで{n}",
    toBoom: "ボムまであと{n}",
    boomReady: "もう少しでボムだった",
    coinFail: "コインが足りない",
    adFail: "広告が失敗。コインは使える",
    adMock: "広告",
    removeHint: "消すジェリーをタップ",
    removeAgain: "もう一度タップして消す",
    removeNo: "このジェリーは消せない",
  },
  ko: {
    retry: "다시 하기",
    continueAd: "광고 보고 이어하기",
    continueLeft: "1/1",
    coinAd: "광고로 하나 지우기",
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
    adCoins: "하나 지우기",
    toBest: "신기록까지 {n}점",
    toBoom: "폭발까지 {n}번 남았어요",
    boomReady: "폭발이 코앞이었어요!",
    coinFail: "코인이 부족해요",
    adFail: "광고를 불러오지 못했어요. 코인으로 할 수 있어요",
    adMock: "광고",
    removeHint: "지울 젤리를 골라요",
    removeAgain: "한 번 더 눌러 지워요",
    removeNo: "이 젤리는 지울 수 없어요",
  },
};

/** Dropped from orCoins when the rewarded button is hidden. */
const OR_PREFIX = {
  en: "or ",
  es: "o ",
  "pt-BR": "ou ",
  tr: "veya ",
  fr: "ou ",
  de: "oder ",
  ru: "или ",
  ja: "または",
  ko: "또는 ",
};

export function langName(id) {
  const row = LANGS.find((item) => item.id === id);
  return row ? row.name : "English";
}

export function isLang(id) {
  return LANGS.some((item) => item.id === id);
}

/** Body copy. es, pt-BR, de, fr and tr share Fredoka. ja and ru use the rounded face. */
export function bodyFamily(lang) {
  if (lang === "ko") return '"Do Hyeon", Jua, sans-serif';
  if (lang === "ja" || lang === "ru") return '"M PLUS Rounded 1c", Fredoka, sans-serif';
  return "Fredoka, sans-serif";
}

export function titleFamily(lang) {
  if (lang === "ko") return 'Jua, "Do Hyeon", sans-serif';
  return bodyFamily(lang);
}

/** Face token for one row of the picker, independent of the active language. */
export function faceFor(lang) {
  if (lang === "ko") return "dohyeon";
  if (lang === "ja" || lang === "ru") return "rounded";
  return "fredoka";
}

/**
 * pt-* → pt-BR, es-* → es, and the other seven tags.
 * zh and anything else stay English.
 */
export function langFromTag(tag) {
  const lower = String(tag || "").trim().replace(/_/g, "-").toLowerCase();
  if (!lower) return "en";
  if (lower.startsWith("pt")) return "pt-BR";
  if (lower.startsWith("es")) return "es";
  if (lower.startsWith("zh")) return "en";
  if (lower.startsWith("ko")) return "ko";
  if (lower.startsWith("ja")) return "ja";
  if (lower.startsWith("ru")) return "ru";
  if (lower.startsWith("tr")) return "tr";
  if (lower.startsWith("fr")) return "fr";
  if (lower.startsWith("de")) return "de";
  if (lower.startsWith("en")) return "en";
  return "en";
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

/** Continue-card coin line. The "or" word only sits beside the rewarded-ad button. */
export function continueCoinLabel(lang, n, showAd) {
  const full = t(lang, "orCoins", { n });
  if (showAd) return full;
  const prefix = OR_PREFIX[lang] || OR_PREFIX.en;
  return full.startsWith(prefix) ? full.slice(prefix.length) : full;
}
