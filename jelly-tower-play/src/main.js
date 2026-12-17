import { BALANCE, BOARD, BOMB_BLAST_RADIUS, BOOM_JELLY_RADIUS, BUILD, CFG, SHOP } from "./config.js";
import { TUNING, spawnSpin } from "./tuning.js";
import { createAds, gameOverMode } from "./ads.js";
import { applyRadii, chooseTier, dangerState, pileNearDanger, probsFor, roundCoinReward, stepDangerAssist } from "./rules.js";
import { createQuest, onQuestDestroyed, onQuestDrop, onQuestMerge, pickQuestBody, questDue, startQuest, tickQuestExpire } from "./quest.js";
import { cancelRemove, confirmRemove, createRemove, finishRemove, noteRemoveAd, openRemove, removeOffers, removePrice, removeTap } from "./remove.js";
import { createSim, removeBody, stepSim } from "./physics.js";
import { loadSave, rollDaily, writeSave } from "./save.js";
import { LANGS, bodyFamily, continueCoinLabel, faceFor, langName, pickLang, t, titleFamily } from "./i18n.js";
import { createDebugOverlay } from "./debug.js";
import { aimBodies, shotFromSearch } from "./shot.js";
import { drawFrameRect, drawJarBack as paintJarBack, drawJarFront as paintJarFront } from "./art.js";
import { hudBombTap, purchaseAllowed } from "./hud.js";
import { bombsAtCap, clampBombStock, clearPoints, grantBombStock, hintVars, oneMoreLine, overButtonBands, overTouchTarget, settleRoundCoins, shouldStartCharge } from "./round.js";
import { canvasBacking, classifyLogoParts, coinFlyTarget, componentIds, composeWordmark, cssZoomFactor, fitLogoGroup, opaqueBounds, placeBoardIn, playHudLayout, visibleCanvasSize } from "./layout.js";
import { BOMB_CHIP, drawBombZone, drawRemoveActions, drawRemoveChip, drawRemoveHint, drawRemoveVeil } from "./v7hud.js";

const DEBUG = new URLSearchParams(location.search).get("debug") === "1";
const SHOT = shotFromSearch(location.search);
function watchAdShown() {
  return !!(ads && ads.rewardedOffers() && !(SHOT && SHOT.watchAd === false));
}
const JAR = BOARD.jar;
const WALLS = { left: BOARD.left, right: BOARD.right, floor: BOARD.floor };
const LINE = BOARD.dangerY;
const NAVY = "#1E2A4A";

const canvas = document.getElementById("view");
const ctx = canvas.getContext("2d");

let save = loadSave();
{
  const stock = clampBombStock(save.bombs, SHOP.playBombMax);
  if (stock !== save.bombs) {
    save.bombs = stock;
    writeSave(save);
  }
}
rollDaily(save);
let lang = save.langManual && save.lang ? save.lang : "en";

let fx = null;
let ads = null;
let audio = null;
let sim = null;
let model = null;
let sprites = null;
let uiAtlas = null;
let goLayout = null;
let preLayout = null;
let homeLayout = null;
let screenDim = 0.55;
let dimFade = null;
let bgPortrait = null;
let bgLandscape = null;
let partsWarm = false;

let screen = "home";
let score = 0;
let playSec = 0;
let dropIndex = 0;
let dropsWithoutMerge = 0;
let comboN = 1;
let lastMergeAt = -1e9;
let maxTier = 1;
let tier8ThisRound = false;
let run = null;
let held = null;
let releasing = false;
let targetX = 180;
let aiming = false;
let pressed = null;
let hits = [];
let cooldownUntil = 0;
let dropLockUntil = 0;
let queuedDrop = false;
let bombAim = null;
let aimingBomb = false;
let carryBomb = false;
let dangerBoostLeft = 0;
let dangerWarn = false;
let questRun = createQuest();
let removeRun = createRemove();
let wasNear = false;
let lastHint = { x: 40, y: 96, w: 200, h: 24 };
const heard = [];
let currentTier = 1;
let nextTier = 1;
let entryDone = false;
let langOpen = false;
let roundedFont = null;
let firstRound = true;
let hintMode = "off";
let hintA = 0;
let overInfo = null;
let toastText = "";
let toastUntil = 0;
let inputLocked = false;
let unlockAt = 0;
let gp = false;
let view = { k: 1, ox: 0, oy: 0, W: 360, H: 640, scale: 1, boardX: 0, boardY: 0, cssW: 1280, cssH: 720 };
let viewInfo = { scale: 1, boardX: 0, boardY: 0, cssW: 1280, cssH: 720, dpr: 1, safe: { left: 0, right: 0, top: 0, bottom: 0 } };
let logoDraw = null;
let overflow = [];
let frameTimes = [];
let frameCount = 0;
let lastTs = 0;
let acc = 0;
const keys = new Set();

function tabHidden() {
  try {
    return typeof document !== "undefined" && document.visibilityState === "hidden";
  } catch (e) {
    return false;
  }
}
function gameplayStart() {
  if (screen !== "play" || gp || tabHidden()) return;
  gp = true;
  const game = liveSdk();
  if (game && game.gameplayStart) game.gameplayStart();
}
function gameplayStop() {
  if (!gp) return;
  gp = false;
  const game = liveSdk();
  if (game && game.gameplayStop) game.gameplayStop();
}
function liveSdk() {
  const sdk = ads && ads.sdk;
  if (!sdk || sdk.__mock) return null;
  return sdk.game || null;
}
function happytime() {
  const game = liveSdk();
  if (game && game.happytime) game.happytime();
}

function font(px) {
  const weight = lang === "ko" ? 400 : 600;
  return weight + " " + px + "px " + bodyFamily(lang);
}
function titleFont(px) {
  const weight = lang === "ko" ? 800 : 700;
  return weight + " " + px + "px " + titleFamily(lang);
}
function faceFont(px, face) {
  if (face === "card") return titleFont(px);
  if (face === "jua") return "400 " + px + 'px Jua, "Do Hyeon", sans-serif';
  if (face === "dohyeon") return "400 " + px + 'px "Do Hyeon", Jua, sans-serif';
  if (face === "fredoka") return "600 " + px + "px Fredoka, sans-serif";
  if (face === "rounded") return '700 ' + px + 'px "M PLUS Rounded 1c", Fredoka, sans-serif';
  return font(px);
}
function coinFont(px) {
  return titleFont(px);
}
function ensureRounded() {
  if (roundedFont || typeof document === "undefined") return roundedFont;
  const style = document.createElement("style");
  style.id = "font-mplus";
  style.textContent = '@font-face{font-family:"M PLUS Rounded 1c";src:url("fonts/MplusRounded1c-subset.woff2") format("woff2");font-weight:100 900;font-display:swap;}';
  document.head.appendChild(style);
  roundedFont = document.fonts && document.fonts.load('700 32px "M PLUS Rounded 1c"');
  return roundedFont;
}
function commas(n) {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
function toast(message) {
  toastText = message;
  toastUntil = performance.now() + 1600;
}
function clampX(x, r) {
  return Math.max(WALLS.left + r, Math.min(WALLS.right - r, x));
}
function heldY(r) {
  return Math.min(62, 80 - r);
}
function topSettled() {
  let top = 0;
  if (!sim) return 0;
  for (const b of sim.bodies) {
    if (b.explosive) continue;
    if (Math.hypot(b.vx, b.vy) < 80 && b.tier > top) top = b.tier;
  }
  return top;
}
function nearDanger() {
  if (!sim) return false;
  return pileNearDanger(sim.bodies, LINE, BALANCE.assist.nearDangerMarginPx || 70);
}
function noteDanger() {
  const next = stepDangerAssist(
    { wasNear, dropsLeft: dangerBoostLeft },
    nearDanger(),
    BALANCE.assist.nearDangerDrops || 3,
  );
  wasNear = next.wasNear;
  dangerBoostLeft = next.dropsLeft;
}
function rollAt(index) {
  noteDanger();
  return chooseTier(BALANCE, {
    playSec,
    roundIndex: run ? run.roundIndex : 1,
    dropIndex: index,
    dropsWithoutMerge,
    topTier: topSettled(),
    nearDangerDropsLeft: dangerBoostLeft,
  }, Math.random);
}
function canCoinAd() {
  if (!CFG.ADS_ENABLED || !ads || !ads.sdkReady || ads.adBusy) return false;
  if (save.adCoinsToday >= SHOP.adCoinsPerDay) return false;
  if (save.adCoinAt && Date.now() - save.adCoinAt < SHOP.adCoinCooldownSec * 1000) return false;
  if (typeof ads.rewardedOffers === "function" && !ads.rewardedOffers()) return false;
  return true;
}

function makeVisual(tier, x, y, bomb) {
  const j = fx.makeJelly(bomb ? 3 : tier, x, y);
  if (bomb) {
    j.explosive = true;
    j.playerBomb = true;
    j.r = model.explosion.radius;
    j.tier = 3;
  } else {
    j.tier = tier;
    j.r = model.tiers[tier - 1].radius;
    j.explosive = false;
    j.playerBomb = false;
  }
  j.mass = j.r * j.r;
  j.x = x;
  j.y = y;
  return j;
}
function pushBody(j) {
  j.id = sim.seq++;
  if (j.busy == null) j.busy = false;
  if (j.frozen == null) j.frozen = false;
  j.born = j.born == null ? fx.clock.time : j.born;
  j.vx = j.vx || 0;
  j.vy = j.vy || 0;
  sim.bodies.push(j);
  return j;
}

function beginCharge(j) {
  const sentinel = { x: j.x, y: j.y, r: 4, explosive: false, sq: j.sq, wob: j.wob, face: { set() {} } };
  let hitsGiven = 0;
  const pack = {
    jellies: sim.bodies.concat([sentinel]),
    apply(n, vx, vy) {
      if (n === sentinel) {
        if (sim.bodies.includes(j)) removeBody(sim, j);
        return;
      }
      n.vx += vx;
      n.vy += vy;
      if (!j.playerBomb && hitsGiven < BALANCE.explosion.hitScoreCap) {
        score += BALANCE.explosion.hitScorePerJelly;
        hitsGiven += 1;
      }
    },
  };
  if (j.playerBomb) {
    let cleared = 0;
    pack.clearMaxTier = BALANCE.explosion.bombRemoveMaxTier;
    pack.pointsEach = (n) => {
      const pts = clearPoints(BALANCE, n.tier, cleared);
      if (pts > 0) cleared += 1;
      score += pts;
      return pts;
    };
    pack.onClearStart = (n) => {
      const failed = onQuestDestroyed(questRun, [n.id], TUNING);
      if (failed) noteQuestFailed();
      if (sim.bodies.includes(n)) removeBody(sim, n);
    };
  }
  fx.explosionCharge(j, pack);
  j.face.set("surprised", BALANCE.explosion.chargeMs);
  dropLockUntil = fx.clock.time + BALANCE.explosion.spawnLockMs;
}
function spawnBoom(x, y, purchased) {
  const j = makeVisual(3, x, y, true);
  j.playerBomb = !!purchased;
  j.blastRadius = purchased ? BOMB_BLAST_RADIUS : BOOM_JELLY_RADIUS;
  j.frozen = true;
  if (purchased) j.armed = true;
  pushBody(j);
  fx.explosionSpawn(j);
  beginCharge(j);
}

function finishMerge(a, b) {
  if (screen !== "play") return;
  const questHit = onQuestMerge(questRun, [a.id, b.id], TUNING);
  const tier = a.tier;
  const x = (a.x + b.x) / 2;
  const y = (a.y + b.y) / 2;
  removeBody(sim, a);
  removeBody(sim, b);
  dropsWithoutMerge = 0;
  const now = performance.now();
  if (now - lastMergeAt <= BALANCE.comboWindowMs) comboN = Math.min(BALANCE.comboMult.length, comboN + 1);
  else comboN = 1;
  lastMergeAt = now;
  const mult = BALANCE.comboMult[comboN - 1] || 1;
  let pts = Math.round((BALANCE.mergeScore[tier - 1] || 0) * mult);
  if (tier === 8) {
    pts += BALANCE.tier8VanishBonus;
    tier8ThisRound = true;
  }
  score += pts;
  if (questHit) {
    if (questHit.coins > 0) {
      save.coins += questHit.coins;
      writeSave(save);
      if (fx.questSuccess) fx.questSuccess(questHit.coins, x, y, questHit.tier);
      else fx.coins(x, y, Math.min(8, questHit.coins));
    }
  }
  const made = tier < 8 ? tier + 1 : 8;
  if (made > maxTier) {
    maxTier = made;
    audio.onEvent("levelup", { noDelay: true });
  }
  const explode = (fx.mergeCount + 1) % BALANCE.explosion.everyNthMerge === 0;
  const neighbors = sim.bodies.slice();
  if (tier === 8) {
    fx.maxClear(x, y, neighbors, BALANCE.tier8VanishBonus);
    fx.mergeCount += 1;
    fx.stats.merges += 1;
    if (explode) spawnBoom(x, y);
  } else if (explode) {
    fx.merge(tier, x, y, null, neighbors, pts);
    spawnBoom(x, y);
  } else if (tier < 8) {
    const j = makeVisual(tier + 1, x, y, false);
    j.vy = -BALANCE.physics.mergePopImpulsePxPerS;
    pushBody(j);
    fx.merge(tier, x, y, j, neighbors, pts);
  } else {
    fx.merge(tier, x, y, null, neighbors, pts);
  }
}

function spawnHold() {
  if (held || releasing || screen !== "play" || bombAim) return;
  const r = model.tiers[currentTier - 1].radius;
  held = makeVisual(currentTier, clampX(targetX, r), heldY(r), false);
  fx.spawn(held);
}
function releaseHeld() {
  if (!held || releasing || screen !== "play" || removeRun.mode) return;
  if (fx.clock.time < dropLockUntil) {
    queuedDrop = true;
    return;
  }
  if (fx.clock.time < cooldownUntil) return;
  releasing = true;
  queuedDrop = false;
  const j = held;
  if (hintMode === "show") hintMode = "fade";
  fx.release(j, () => {
    releasing = false;
    if (held !== j) return;
    held = null;
    if (screen !== "play") return;
    j.born = fx.clock.time;
    j.falling = true;
    j.landed = false;
    if (!j.playerBomb) j.vr = spawnSpin(Math.random);
    const wasBomb = !!j.playerBomb;
    pushBody(j);
    dropIndex += 1;
    if (!wasBomb) {
      dropsWithoutMerge += 1;
      if (dangerBoostLeft > 0) dangerBoostLeft -= 1;
      currentTier = nextTier;
      nextTier = rollAt(dropIndex + 1);
    }
    cooldownUntil = fx.clock.time + BALANCE.physics.dropCooldownMs;
    noteQuestDrop();
  });
}

function startRound(opts) {
  opts = opts || {};
  sim.bodies.length = 0;
  sim.contacts.clear();
  score = 0;
  playSec = 0;
  dropIndex = 0;
  dropsWithoutMerge = 0;
  comboN = 1;
  lastMergeAt = -1e9;
  maxTier = 1;
  tier8ThisRound = false;
  held = null;
  releasing = false;
  queuedDrop = false;
  acc = 0;
  save.roundsStarted += 1;
  writeSave(save);
  run = {
    continueUsed: false,
    continueOffered: false,
    roundIndex: save.roundsStarted,
    playBombs: 0,
    coinsPaid: 0,
  };
  bombAim = null;
  aimingBomb = false;
  dangerBoostLeft = 0;
  dangerWarn = false;
  questRun = createQuest();
  removeRun = createRemove();
  removeNotice = null;
  setRemoveClock(false);
  wasNear = false;
  carryBomb = false;
  const showHint = firstRound;
  firstRound = false;
  hintMode = showHint ? "show" : "off";
  hintA = showHint ? 1 : 0;
  fx.reset();
  fx.mergeCount = 0;
  fx.combo.n = 0;
  fx.combo.last = -1e9;
  currentTier = rollAt(0);
  nextTier = rollAt(1);
  screen = "play";
  entryDone = true;
  gameplayStart();
  fx.emit("game_start");
  audio.onEvent("round_start", { noDelay: true });
  spawnHold();
}

function triggerOver() {
  if (screen !== "play") return;
  if (removeRun.mode) {
    cancelRemove(removeRun);
    exitRemove();
  }
  cancelDimFade();
  const bestBefore = save.best;
  const finalScore = score;
  screen = "over";
  held = null;
  releasing = false;
  bombAim = null;
  aimingBomb = false;
  if (save.bombs > 0) carryBomb = true;
  const offer = ads.onGameOver(run, finalScore, bestBefore);
  let mode = gameOverMode(finalScore, bestBefore, run.continueUsed, CFG.CONTINUE_OFFER_MIN_RATIO);
  if (!ads.rewardedOffers()) mode = "retry";
  const record = finalScore > bestBefore;
  const due = roundCoinReward(BALANCE, finalScore, { newRecord: record });
  const coins = settleRoundCoins(run, due);
  save.coins += coins;
  if (record) save.best = finalScore;
  writeSave(save);
  overInfo = {
    score: finalScore,
    bestBefore,
    best: save.best,
    mode,
    record,
    showAd: !!offer.showAdButton && mode !== "retry",
    coins,
  };
  fx.hud.coinX = 255;
  fx.hud.coinY = 32;
  const juiceMode = mode === "record" ? "newbest" : mode === "retry" ? "nocontinue" : "continue";
  const line = oneMoreLine({
    newBest: record,
    score: finalScore,
    best: bestBefore,
    mergeCount: fx.mergeCount,
    everyNth: BALANCE.explosion.everyNthMerge,
  });
  fx.gameOver([], finalScore, bestBefore, null, {
    lang,
    labels: gameOverLabels(lang),
    mode: juiceMode,
    canContinue: mode !== "retry",
    art: true,
    hint: line ? t(lang, line.key, hintVars(line.vars, commas)) : null,
  });
  if (fx.go) fx.go.rewarded = ads.rewardedOffers();
  if (coins > 0) fx.coins(180, 220, Math.min(8, Math.ceil(coins / 8)));
}

function revive(fromAd) {
  if (!run) return;
  run.continueUsed = true;
  const above = sim.bodies.filter((b) => b.y - b.r < LINE + 90);
  const kept = fx.mergeCount;
  fx.reset();
  fx.mergeCount = kept;
  for (const j of sim.bodies) {
    j.busy = false;
    j.frozen = !!(j.playerBomb && j.armed);
    j.scale = 1;
    j.gray = 0;
    j.alpha = 1;
    j.ex = 1;
    j.ey = 1;
    if (j.face) j.face.clear("sad");
  }
  fx.revive(above, LINE);
  window.setTimeout(() => {
    for (const j of above) if (sim.bodies.includes(j)) removeBody(sim, j);
  }, 700);
  fx.dangerReset();
  carryBomb = false;
  screen = "play";
  overInfo = null;
  if (!held) spawnHold();
  gameplayStart();
}

function adsDisabledCode(err) {
  const code = err && err.code;
  return code === "adsDisabled" || code === "adsDisabledBasicLaunch";
}
function noteAdsDisabled(err) {
  if (!adsDisabledCode(err)) return false;
  if (fx && fx.pre) fx.pre.rewarded = false;
  if (fx && fx.go) {
    fx.go.rewarded = false;
    fx.go.mode = "nocontinue";
  }
  if (overInfo) {
    overInfo.mode = "retry";
    overInfo.showAd = false;
  }
  return true;
}
function watch(grant) {
  const ok = ads.rewarded(grant, (err) => {
    if (noteAdsDisabled(err)) return;
    toast(t(lang, "adFail"));
  });
  if (!ok && !(ads.rewardedOffers && !ads.rewardedOffers())) toast(t(lang, "adFail"));
}
function noteQuestFailed() {
  if (questRun.active) {
    questRun.active = null;
    questRun.expiring = false;
    questRun.dropsLeft = TUNING.quest.dropsAfterEnd;
  }
  if (run) run.questFailed = (run.questFailed || 0) + 1;
}
function questBody() {
  if (!questRun.active || !sim) return null;
  for (const b of sim.bodies) if (b.id === questRun.active.id) return b;
  return null;
}
function questContext() {
  const upcoming = [];
  if (held && !held.playerBomb) upcoming.push(held.tier);
  else if (currentTier) upcoming.push(currentTier);
  if (nextTier) upcoming.push(nextTier);
  return {
    tuning: TUNING,
    dangerY: LINE,
    upcoming,
    probs: probsFor(BALANCE, playSec),
    activeId: questRun.active ? questRun.active.id : null,
  };
}
function maybeStartQuest() {
  if (!sim || questRun.active || removeRun.mode) return;
  if (!questDue(questRun, playSec, TUNING)) return;
  const body = pickQuestBody(sim.bodies, questContext(), Math.random);
  if (!body) return;
  startQuest(questRun, body, TUNING);
  if (fx.v7 && fx.v7.setBoard) fx.v7.setBoard(sim.bodies);
  if (fx.questStart) fx.questStart(body, questRun.active.turns);
}
function noteQuestDrop() {
  const res = onQuestDrop(questRun, playSec, TUNING);
  if (!res || !fx.questTick) return;
  const b = questBody();
  if (res.turns > 0) fx.questTick(res.turns, b);
}
function resolveQuest() {
  const expired = tickQuestExpire(questRun, playSec, TUNING);
  if (!expired) return;
  if (fx.questFail) fx.questFail("timeout");
}
function removeContext() {
  return {
    kingTier: TUNING.remove.kingTier,
    questId: questRun.active ? questRun.active.id : null,
  };
}
function bodyAt(x, y) {
  if (!sim) return null;
  for (let i = sim.bodies.length - 1; i >= 0; i--) {
    const b = sim.bodies[i];
    if (!b || b.clearing) continue;
    const dx = b.x - x;
    const dy = b.y - y;
    if (dx * dx + dy * dy <= b.r * b.r) return b;
  }
  return null;
}
let removeNotice = null;
let removeBanner = null;
function setRemoveClock(paused) {
  if (!fx || !fx.clock) return;
  if (paused) fx.clock.pauseScale = 0;
  else if (!fx.adActive) fx.clock.pauseScale = 1;
}
function enterRemove(source) {
  openRemove(removeRun, source);
  removeNotice = null;
  if (fx.v7 && fx.v7.setBoard) fx.v7.setBoard(sim.bodies);
  if (fx.removeModeOn) fx.removeModeOn(sim.bodies);
  if (fx.cfg && fx.cfg.events && fx.cfg.events.remove_mode_on) fx.emit("remove_mode_on");
  else audio.onEvent("remove_mode_on", { noDelay: true });
  setRemoveClock(true);
}
function exitRemove() {
  if (fx.removeCancel) fx.removeCancel();
  if (fx.removeModeOff) fx.removeModeOff();
  setRemoveClock(false);
  removeNotice = null;
}
function showRemoveDenied(body) {
  removeNotice = { kind: "blocked", until: performance.now() + 800 };
  if (!body || !fx.removeSelect) return;
  const king = body.tier >= TUNING.remove.kingTier;
  const quest = questRun.active && body.id === questRun.active.id;
  if (king || quest) fx.removeSelect(body);
}
function poofBody(body) {
  if (!body) return;
  if (sim && sim.bodies.includes(body)) removeBody(sim, body);
  if (fx.removePoof) {
    fx.removePoof(body, { onPoofDone() {} });
    return;
  }
  if (sim && sim.bodies.includes(body)) removeBody(sim, body);
}
function applyRemoveResult(res) {
  if (!res || !res.event) return;
  if (res.event === "remove_denied") {
    showRemoveDenied(bodyAtId(res.id));
    return;
  }
  if (res.event === "remove_cancel") {
    exitRemove();
    return;
  }
  if (res.event === "remove_select") {
    const b = bodyAtId(res.id);
    if (b && fx.removeSelect) fx.removeSelect(b);
    removeNotice = null;
    return;
  }
  if (res.event === "remove_poof") {
    const price = removePrice(removeRun);
    if (price > 0 && !spend(price)) return;
    const body = bodyAtId(res.id);
    finishRemove(removeRun);
    if (fx.removeModeOff) fx.removeModeOff();
    setRemoveClock(false);
    removeNotice = null;
    poofBody(body);
  }
}
function bodyAtId(id) {
  if (!sim || id == null) return null;
  for (const b of sim.bodies) if (b.id === id) return b;
  return null;
}
function onRemoveBuy() {
  if (screen !== "play" || removeRun.mode || bombAim) return;
  const offer = removeOffers(removeRun, save.coins, dangerWarn, canCoinAd(), playSec);
  if (!offer.buy) return;
  if (save.coins < SHOP.remove) {
    toast(t(lang, "coinFail"));
    return;
  }
  enterRemove("coin");
}
function onRemoveAd() {
  if (screen !== "play" || removeRun.mode) return;
  const offer = removeOffers(removeRun, save.coins, dangerWarn, canCoinAd(), playSec);
  if (offer.free) {
    enterRemove("ad");
    return;
  }
  if (!offer.ad) return;
  watch(() => {
    if (removeRun.used >= TUNING.remove.maxPerRun || removeRun.adUsed) return;
    save.adCoinsToday += 1;
    save.adCoinAt = Date.now();
    writeSave(save);
    noteRemoveAd(removeRun);
    fx.reward(180, 220, t(lang, "adCoins"));
    enterRemove("ad");
  });
}
function onRemoveConfirm() {
  if (!removeRun.mode) return;
  applyRemoveResult(confirmRemove(removeRun));
}
function grantBomb() {
  save.bombs = grantBombStock(save.bombs, SHOP.playBombMax);
  writeSave(save);
  fx.reward(180, 280, t(lang, "bombStart"));
}
function placeBomb(x, y) {
  if (!save.bombs || screen !== "play") return;
  const r = model.explosion.radius;
  const px = clampX(x, r);
  const py = Math.max(LINE + r + 4, Math.min(WALLS.floor - r, y));
  save.bombs -= 1;
  writeSave(save);
  bombAim = null;
  aimingBomb = false;
  if (fx.bombMarkersRelease) fx.bombMarkersRelease();
  spawnBoom(px, py, true);
}
function spend(n) {
  if (save.coins < n) {
    toast(t(lang, "coinFail"));
    return false;
  }
  save.coins -= n;
  writeSave(save);
  return true;
}

let carryAnnounced = false;
function prepLabels() {
  return {
    title: t(lang, "prepAsk"),
    ad: t(lang, "bombAd"),
    coin: t(lang, "bombCoin", { n: SHOP.bomb }),
  };
}
function openPrep() {
  screen = "prep";
  overInfo = null;
  gameplayStop();
  if (fx.go) fx.go = null;
  fx.prerunOffer({ labels: prepLabels() });
  if (fx.pre) {
    fx.pre.decorate = drawPrepDecor;
    fx.pre.rewarded = ads.rewardedOffers();
  }
  if (carryBomb && save.bombs > 0 && !carryAnnounced) {
    carryAnnounced = true;
    fx.bombCarryover(248, 268);
  }
}
function goPrep() {
  openPrep();
}
function onPlay() {
  audio.onEvent("button_press", { noDelay: true });
  if (!entryDone) startRound();
  else openPrep();
}
function onRetry() {
  audio.onEvent("button_press", { noDelay: true });
  ads.onRetry(run, () => {
    if (entryDone) goPrep();
    else startRound();
  });
}
function onContinueAd() {
  if (!purchaseAllowed(screen) || !overInfo || overInfo.mode === "retry" || run.continueUsed) return;
  watch(() => revive(true));
}
function onContinueCoin() {
  if (!purchaseAllowed(screen) || !overInfo || overInfo.mode === "retry" || run.continueUsed) return;
  audio.onEvent("button_press", { noDelay: true });
  if (!spend(SHOP.continue)) return;
  revive(false);
}
function onCoinAd() {
  onRemoveAd();
}
function denyBombBuy() {
  audio.onEvent("button_denied", { noDelay: true });
  toast(t(lang, "bombFull"));
}
function onPrepBombAd() {
  if (!purchaseAllowed(screen)) return;
  if (bombsAtCap(save.bombs, SHOP.playBombMax)) {
    denyBombBuy();
    return;
  }
  watch(grantBomb);
}
function onPrepBombCoin() {
  if (!purchaseAllowed(screen)) return;
  if (bombsAtCap(save.bombs, SHOP.playBombMax)) {
    denyBombBuy();
    return;
  }
  if (!spend(SHOP.bomb)) return;
  grantBomb();
}
function onPrepStart() {
  audio.onEvent("button_press", { noDelay: true });
  startRound();
}
function cancelDimFade() {
  if (dimFade && fx) fx.tw.cancel(dimFade);
  dimFade = null;
}
function onPause() {
  if (screen !== "play") return;
  audio.onEvent("button_press", { noDelay: true });
  screen = "menu";
  gameplayStop();
  audio.warningStop();
  audio.stopBombAim();
  audio.duckBgm(0.4, 150);
  cancelDimFade();
  if (fx) fx.dim.a = screenDim;
}
function onResume() {
  audio.onEvent("button_press", { noDelay: true });
  screen = "play";
  gameplayStart();
  audio.unduckBgm(150);
  if (sim && fx && dangerState(sim.bodies, LINE, BALANCE.danger.warnMarginPx, fx.clock.time, BALANCE.danger.graceAfterSpawnMs).warn) {
    audio.warningStart();
  }
  if (!fx || fx.dim.a <= 0.004) return;
  cancelDimFade();
  dimFade = fx.tw.to(fx.dim, { a: 0 }, 150, { ease: "easeOutQuad", real: true, done() { dimFade = null; } });
}
function onBuyPlayBomb() {
  if (!purchaseAllowed(screen) || !run || run.playBombs >= SHOP.playBombMax || bombsAtCap(save.bombs, SHOP.playBombMax)) return;
  audio.onEvent("button_press", { noDelay: true });
  if (!spend(SHOP.bomb)) return;
  run.playBombs += 1;
  grantBomb();
}
function onArmBomb() {
  if (screen !== "play" || removeRun.mode) return;
  const tap = hudBombTap(save.bombs);
  audio.onEvent(tap.event, { noDelay: true });
  if (!tap.arm) return;
  if (bombAim) {
    if (fx.aim) fx.bombAimRelease();
    if (fx.bombAimMarkersClear) fx.bombAimMarkersClear();
    bombAim = null;
    aimingBomb = false;
    if (!held) spawnHold();
    return;
  }
  bombAim = { x: targetX, y: 400 };
  if (held) held = null;
  fx.bombAim(bombAim.x, bombAim.y, BOMB_BLAST_RADIUS);
}
function gameOverLabels(id) {
  return {
    title: t(id, "gameOverTitle"),
    best: t(id, "newBestBanner"),
    score: t(id, "scoreWord"),
    continue: t(id, "continueAd"),
    retry: t(id, "retry"),
    coin: t(id, "coinAd"),
  };
}
function syncLangFace() {
  if (document.documentElement) document.documentElement.lang = lang;
  if (lang === "ja" || lang === "ru" || langOpen) ensureRounded();
  if (!fx) return;
  fx.fontFamily = titleFamily(lang);
  const hero = fx.cfg && fx.cfg.effects.gameover.hero.labels;
  if (hero) {
    for (const row of LANGS) hero[row.id] = gameOverLabels(row.id);
  }
  if (fx.pre) fx.pre.lb = prepLabels();
  if (fx.go) {
    fx.go.lang = lang;
    fx.go.lb = gameOverLabels(lang);
  }
}
function applyLang(next, manual) {
  if (!LANGS.some((row) => row.id === next)) return;
  lang = next;
  if (manual) {
    save.lang = lang;
    save.langManual = true;
    writeSave(save);
  }
  if (document.documentElement) document.documentElement.lang = lang;
  syncLangFace();
}
function onLang() {
  audio.onEvent("button_press", { noDelay: true });
  langOpen = !langOpen;
  if (langOpen) ensureRounded();
}
function onPickLang(id) {
  audio.onEvent("button_press", { noDelay: true });
  langOpen = false;
  applyLang(id, true);
}
function settleShotCard(go, finalScore) {
  if (!go || !go.A) return;
  const A = go.A;
  go.started = true;
  go.ready = true;
  go.t = 2500;
  go.score = finalScore;
  go.scoreStr = commas(finalScore);
  go.scorePulse = 1;
  go.countDone = true;
  A.card.s = 1;
  A.card.a = 1;
  go.panelA = 1;
  if (A.rays) { A.rays.s = 1; A.rays.a = 1; }
  if (A.crown) { A.crown.dy = 0; A.crown.sx = 1; A.crown.sy = 1; A.crown.a = 1; A.crown.landed = true; }
  if (A.ribbon) { A.ribbon.sx = 1; A.ribbon.a = 1; A.ribbon.ta = 1; }
  if (go.btn) for (const b of go.btn) { b.s = 1; b.a = 1; b.press = 1; }
  if (go.badge) go.badge.s = 1;
  if (go.hint) go.hint.a = 0;
  fx.dim.a = screenDim;
  if (fx.tw && fx.tw.list) fx.tw.list.length = 0;
}
function applyShot(plan) {
  if (!plan) return;
  if (plan.id === "newbest") {
    save.best = plan.bestBefore;
    writeSave(save);
    startRound();
    score = plan.score;
    held = null;
    triggerOver();
    if (fx && fx.go) {
      fx.go.rewarded = false;
      settleShotCard(fx.go, plan.score);
    }
    if (overInfo) overInfo.showAd = false;
    return;
  }
  if (plan.id === "aim") {
    firstRound = false;
    startRound();
    held = null;
    hintMode = "off";
    hintA = 0;
    if (save.bombs < 1) save.bombs = 1;
    const radii = {};
    for (let tier = 1; tier <= model.tiers.length; tier++) radii[tier] = model.tiers[tier - 1].radius;
    const spots = aimBodies(radii, { left: WALLS.left, right: WALLS.right, floor: WALLS.floor }, plan.tiers);
    for (const spot of spots) {
      const j = makeVisual(spot.tier, spot.x, spot.y, false);
      j.frozen = true;
      j.falling = false;
      j.vx = 0;
      j.vy = 0;
      pushBody(j);
    }
    bombAim = { x: plan.aim.x, y: plan.aim.y };
    if (fx && fx.bombAim) fx.bombAim(bombAim.x, bombAim.y, BOMB_BLAST_RADIUS);
  }
}
function onMute() {
  audio.toggleMuted();
  audio.onEvent("toggle_sound", { noDelay: true });
}

const ACTIONS = {
  play: onPlay,
  retry: onRetry,
  continueAd: onContinueAd,
  continueCoin: onContinueCoin,
  coinAd: onCoinAd,
  prepBombAd: onPrepBombAd,
  prepBombCoin: onPrepBombCoin,
  prepStart: onPrepStart,
  pause: onPause,
  resume: onResume,
  menuBomb: onBuyPlayBomb,
  armBomb: onArmBomb,
  removeBuy: onRemoveBuy,
  removeAd: onRemoveAd,
  removeChip: onRemoveChip,
  removeConfirm: onRemoveConfirm,
  removeCancel() { if (removeRun.mode) applyRemoveResult(cancelRemove(removeRun)); },
  lang: onLang,
  mute: onMute,
};

function stepPlay(dtMs) {
  if (screen !== "play" || !sim) return;
  if (removeRun.mode) return;
  playSec += dtMs / 1000;
  sim.playSec = playSec;
  if (held && !releasing) {
    const r = held.r;
    const x = clampX(targetX, r);
    if (keys.has("arrowleft")) targetX = clampX(targetX - 4.5, r);
    if (keys.has("arrowright")) targetX = clampX(targetX + 4.5, r);
    fx.hoverUpdate(held, clampX(targetX, r), heldY(r), dtMs, fx.clock.real);
  }
  const stepped = stepSim(sim, dtMs / 1000, fx.clock.time);
  for (const hit of stepped.impacts) {
    const b = hit.b;
    if (!b || b.lastLand && fx.clock.time - b.lastLand < 90) continue;
    b.lastLand = fx.clock.time;
    b.falling = false;
    fx.land(b, hit.speed, hit.nx, hit.ny);
  }
  for (const pair of stepped.merges) finishMerge(pair[0], pair[1]);
  if (screen !== "play") return;
  for (const b of sim.bodies) {
    if (b.falling && b.vy > 40) fx.fallStretch(b, b.vy);
    if (shouldStartCharge(b)) {
      b.armed = true;
      b.frozen = true;
      b.explosive = true;
      beginCharge(b);
    }
  }
  const danger = dangerState(sim.bodies, LINE, BALANCE.danger.warnMarginPx, fx.clock.time, BALANCE.danger.graceAfterSpawnMs);
  const warn = danger.warn;
  const over = danger.over;
  dangerWarn = warn || over;
  maybeStartQuest();
  resolveQuest();
  for (const b of sim.bodies) {
    if (!b.face) continue;
    if (warn) b.face.set("scared", 500);
    else b.face.clear("scared");
  }
  if (fx.updateDanger(dtMs, warn, over)) triggerOver();
  if (screen === "play" && !held && !releasing && fx.clock.time >= cooldownUntil) spawnHold();
  if (queuedDrop && fx.clock.time >= dropLockUntil) releaseHeld();
}

function hit(id, x, y, w, h) {
  hits.push({ id, x, y, w, h });
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function ink(text, x, y, size, fill, maxW, face) {
  ctx.font = faceFont(size, face);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let px = size;
  if (maxW) {
    while (px > 10 && ctx.measureText(text).width > maxW) {
      px -= 1;
      ctx.font = faceFont(px, face);
    }
    if (ctx.measureText(text).width > maxW + 0.5) overflow.push(text);
  }
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(2, px * 0.12);
  ctx.strokeStyle = NAVY;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill || "#ffffff";
  ctx.fillText(text, x, y);
}
function button(id, frame, x, y, w, h, lines) {
  const down = pressed === id;
  const pressedName = frame.replace(/_n$/, "_p");
  const name = down && uiAtlas && uiAtlas.frames[pressedName] ? pressedName : frame;
  if (!drawFrameRect(ctx, uiAtlas, name, x, y, w, h)) {
    roundRect(x, y, w, h, 18);
    ctx.fillStyle = frame.indexOf("orange") >= 0 ? "#FFB03A" : "#2F8CFF";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = NAVY;
    ctx.stroke();
  }
  if (lines) {
    const gap = 15;
    const base = y + h / 2 - ((lines.length - 1) * gap) / 2;
    for (let i = 0; i < lines.length; i++) {
      ink(lines[i].text, x + w / 2, base + i * gap, lines[i].size, lines[i].fill || "#fff", w - 24, lines[i].face);
    }
  }
  hit(id, x, y, w, h);
}
function iconButton(id, frame, x, y, w, h) {
  button(id, frame, x, y, w, h, null);
}

function drawBg() {
  const img = canvas.width > canvas.height ? bgLandscape : bgPortrait;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (img) {
    const ir = img.width / img.height;
    const cr = canvas.width / canvas.height;
    let dw;
    let dh;
    let dx;
    let dy;
    if (cr > ir) {
      dw = canvas.width;
      dh = canvas.width / ir;
      dx = 0;
      dy = (canvas.height - dh) / 2;
    } else {
      dh = canvas.height;
      dw = canvas.height * ir;
      dy = 0;
      dx = (canvas.width - dw) / 2;
    }
    ctx.drawImage(img, dx, dy, dw, dh);
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, "#D8EFFF");
    g.addColorStop(1, "#A9D6FF");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
}
function useView() {
  ctx.setTransform(view.k, 0, 0, view.k, view.ox, view.oy);
}
function drawJelly(j) {
  if (!sprites || !j) return;
  Juice.drawJelly(ctx, sprites, j, view.k, view.ox, view.oy);
}
function drawJarInterior() {
  useView();
  if (!paintJarBack(ctx, uiAtlas, JAR.x, JAR.y, JAR.w, JAR.h)) {
    ctx.fillStyle = "#F7FBFE";
    roundRect(JAR.x + 11, JAR.y + 18, JAR.w - 22, JAR.h - 34, 28);
    ctx.fill();
  }
}
function drawJarRimFront() {
  useView();
  if (!paintJarFront(ctx, uiAtlas, JAR.x, JAR.y, JAR.w, JAR.h)) {
    ctx.strokeStyle = NAVY;
    ctx.lineWidth = 6;
    roundRect(JAR.x, JAR.y, JAR.w, JAR.h, 28);
    ctx.stroke();
  }
}
function blockedRemoveBody(b) {
  if (!b) return false;
  if (b.tier >= TUNING.remove.kingTier) return true;
  return !!(questRun.active && b.id === questRun.active.id);
}
function drawSettled() {
  if (!sim) return;
  const picking = screen === "play" && removeRun.mode;
  for (const b of sim.bodies) {
    if (picking && blockedRemoveBody(b)) {
      ctx.save();
      ctx.filter = "saturate(0.3)";
      drawJelly(b);
      ctx.restore();
    } else drawJelly(b);
  }
  if (fx && fx.clearing) for (const g of fx.clearing) drawJelly(g);
}
function drawHeld() {
  if (held) drawJelly(held);
}
function drawCoinChip(x, y, scale) {
  const frame = uiAtlas && uiAtlas.frames.ui_hud_coin_chip;
  const box = scale && typeof scale === "object" ? scale : null;
  const fit = box ? 1 : (scale || 1);
  const w = box ? box.w : (frame ? frame.w / 2 : 126) * fit;
  const h = box ? box.h : (frame ? frame.h / 2 : 48) * fit;
  if (!drawFrameRect(ctx, uiAtlas, "ui_hud_coin_chip", x, y, w, h)) {
    roundRect(x, y, w, h, 20);
    ctx.fillStyle = "#fff";
    ctx.fill();
    const icon = uiAtlas && uiAtlas.frames.ui_icon_coin;
    if (icon) drawFrameRect(ctx, uiAtlas, "ui_icon_coin", x + 4, y + (h - 28) / 2, 28, 28);
  }
  const tr = (frame && frame.text_rect_px) || [94, 14, 140, 68];
  const sx = frame ? w / frame.w : 0.5;
  const sy = frame ? h / frame.h : 0.5;
  const right = x + (tr[0] + tr[2]) * sx - 4;
  const cy = y + (tr[1] + tr[3] / 2) * sy;
  const boxW = tr[2] * sx - 8;
  let size = 24;
  const label = commas(save.coins);
  ctx.font = coinFont(size);
  while (size > 14 && ctx.measureText(label).width > boxW) {
    size -= 1;
    ctx.font = coinFont(size);
  }
  ctx.fillStyle = NAVY;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(label, right, cy);
  if (fx && fx.hud) {
    const fly = coinFlyTarget({ x, y, w, h });
    fx.hud.coinX = fly.x;
    fx.hud.coinY = fly.y;
  }
}
function drawMetaButton(id, key, cx, cy, scale, text, box, hitBox) {
  const normal = uiAtlas && uiAtlas.frames[key + "_n"];
  if (!normal) return;
  const down = pressed === id;
  const frame = (down && uiAtlas.frames[key + "_p"]) || normal;
  const w = box ? box.w : (normal.w / 2) * scale;
  const h = box ? box.h : (normal.h / 2) * scale;
  const x = cx - w / 2;
  const y = cy - h / 2;
  drawFrameRect(ctx, uiAtlas, frame === normal ? key + "_n" : key + "_p", x, y, w, h);
  const tr = normal.text_rect_px;
  if (tr && text) {
    const fp = down ? normal.face_offset_pressed_px || 8 : 0;
    const sx = w / normal.w;
    const sy = h / normal.h;
    const tx = x + (tr[0] + tr[2] / 2) * sx;
    const ty = y + (tr[1] + tr[3] / 2 + fp) * sy;
    const tw = tr[2] * sx;
    const size = Math.max(18, Math.min(22, tr[3] * sy * 0.42));
    ink(text, tx, ty, size, "#fff", Math.max(20, tw - 8), "card");
  }
  hit(id, hitBox ? hitBox.x : x, hitBox ? hitBox.y : y, hitBox ? hitBox.w : w, hitBox ? hitBox.h : h);
}
function drawPrepDecor() {
  const bomb = uiAtlas && uiAtlas.frames.explosion;
  if (bomb) drawFrameRect(ctx, uiAtlas, "explosion", 150 - bomb.w / 4, 268 - bomb.h / 4, bomb.w / 2, bomb.h / 2);
  if (save.bombs > 0) {
    const badge = uiAtlas && uiAtlas.frames.ui_badge_bomb_carry;
    if (badge) drawFrameRect(ctx, uiAtlas, "ui_badge_bomb_carry", 248 - badge.w / 4, 268 - badge.h / 4, badge.w / 2, badge.h / 2);
  }
}
function drawHint() {
  if (screen !== "play" || hintMode === "off" || hintA <= 0.02) return;
  const text = t(lang, "hint");
  useView();
  ctx.save();
  ctx.globalAlpha *= hintA;
  ctx.font = font(15);
  const tw = ctx.measureText(text).width;
  const w = Math.min(230, tw + 28);
  if (tw > w - 16) overflow.push(text);
  const h = 24;
  const x = 148 - w / 2;
  const y = 96;
  lastHint = { x, y, w, h };
  roundRect(x, y, w, h, 15);
  ctx.fillStyle = "rgba(255,255,255,0.94)";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = NAVY;
  ctx.stroke();
  ctx.fillStyle = NAVY;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}
function drawHudBomb() {
  const count = save.bombs | 0;
  const down = pressed === "armBomb" && count > 0;
  const key = count > 0 ? (down ? "ui_btn_hud_bomb_p" : "ui_btn_hud_bomb_n") : "ui_btn_hud_bomb_off";
  const base = uiAtlas && uiAtlas.frames.ui_btn_hud_bomb_n;
  const fit = 0.78;
  const w = (base ? base.w / 2 : 60) * fit;
  const h = (base ? base.h / 2 : 65) * fit;
  const x = BOMB_CHIP.x;
  const y = BOMB_CHIP.y;
  if (!drawFrameRect(ctx, uiAtlas, key, x, y, w, h)) {
    roundRect(x, y, w, h, 16);
    ctx.fillStyle = count > 0 ? "#3C7DFF" : "#C5CDD8";
    ctx.fill();
  }
  const frame = (uiAtlas && uiAtlas.frames[key]) || base;
  const anchor = (frame && frame.badge_anchor_px) || [104, 16];
  const badgeKey = count > 0 ? "ui_badge_count" : "ui_badge_count_off";
  const badge = uiAtlas && uiAtlas.frames[badgeKey];
  const bw = (badge ? badge.w / 2 : 60) * 0.6 * fit;
  const bh = (badge ? badge.h / 2 : 42) * 0.6 * fit;
  const cx = x + anchor[0] * (w / (base ? base.w : 120));
  const cy = y + anchor[1] * (h / (base ? base.h : 130));
  drawFrameRect(ctx, uiAtlas, badgeKey, cx - bw / 2, cy - bh / 2, bw, bh);
  const tr = (badge && badge.text_rect_px) || [10, 6, 100, 52];
  const tsx = badge ? bw / badge.w : 0.5;
  const tsy = badge ? bh / badge.h : 0.5;
  ink(String(count), cx - bw / 2 + (tr[0] + tr[2] / 2) * tsx, cy - bh / 2 + (tr[1] + tr[3] / 2) * tsy, Math.max(12, tr[3] * tsy * 0.7), "#fff", Math.max(16, tr[2] * tsx - 2));
  hit("armBomb", x, y, w, h);
}
function drawHud() {
  useView();
  const hud = playHudLayout(view.cssW, view.cssH, lang);
  iconButton("pause", "ui_btn_pause_n", 4, 6, 44, 44);
  if (!drawFrameRect(ctx, uiAtlas, "ui_pill_score", hud.score.x, hud.score.y, hud.score.w, hud.score.h)) {
    roundRect(hud.score.x, hud.score.y, hud.score.w, hud.score.h, 22);
    ctx.fillStyle = "#fff";
    ctx.fill();
  }
  ctx.font = font(22);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = NAVY;
  ctx.fillText(commas(score), hud.score.x + hud.score.w / 2, hud.score.y + hud.score.h / 2 + 1);
  drawCoinChip(hud.coin.x, hud.coin.y, hud.coin);
  const plate = hud.next;
  if (!drawFrameRect(ctx, uiAtlas, "ui_plate_next", plate.x, plate.y, plate.w, plate.h)) {
    roundRect(plate.x, plate.y, plate.w, plate.h, 12);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = NAVY;
    ctx.stroke();
  }
  const preview = makeVisual(nextTier, plate.x + plate.w / 2, plate.y + plate.h / 2, false);
  preview.scale = Math.min(1, 16 / preview.r);
  preview.face = { state: "idle", eyeOpen: 1, pose: {}, partsMix: 0 };
  drawJelly(preview);
  drawHudBomb();
  drawRemoveHud();
}
function drawPill(id, x, y, w, h, text, fill) {
  roundRect(x, y, w, h, 16);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = NAVY;
  ctx.stroke();
  ink(text, x + w / 2, y + h / 2 + 1, 13, "#fff", w - 12);
  if (id) hit(id, x, y, w, h);
}
function onRemoveChip() {
  if (screen !== "play" || (bombAim && !removeRun.mode)) return;
  if (removeRun.mode) {
    applyRemoveResult(cancelRemove(removeRun));
    return;
  }
  const offer = removeOffers(removeRun, save.coins, dangerWarn, canCoinAd(), playSec);
  if (offer.ad || offer.free) onRemoveAd();
  else onRemoveBuy();
}
function removeChipState() {
  const offer = removeOffers(removeRun, save.coins, dangerWarn, canCoinAd(), playSec);
  const left = Math.max(0, TUNING.remove.maxPerRun - removeRun.used);
  const down = pressed === "removeChip";
  const spent = left <= 0 && !removeRun.mode;
  let key = "v7_btn_hud_remove_available";
  if (spent) key = "v7_btn_hud_remove_disabled";
  else if (removeRun.mode) key = "v7_btn_hud_remove_active";
  else if (down) key = "v7_btn_hud_remove_pressed";
  let badge = null;
  if (removeRun.mode) badge = "v7_badge_remove_uses" + Math.min(2, left);
  else if (offer.ad) badge = "v7_badge_remove_ad";
  else if (!spent && save.coins >= SHOP.remove) badge = "v7_badge_remove_price";
  else if (!spent) badge = "v7_badge_remove_price_off";
  const pulse = offer.ad ? 1 + 0.06 * (0.5 - 0.5 * Math.cos(performance.now() / 500 * Math.PI)) : 1;
  return { key, badge, pulse, disabled: spent };
}
function drawRemoveHud() {
  if (screen !== "play" || (bombAim && !removeRun.mode)) return;
  useView();
  const state = removeChipState();
  const hitBox = drawRemoveChip(ctx, uiAtlas, state);
  if (!state.disabled) hit("removeChip", hitBox.x, hitBox.y, hitBox.w, hitBox.h);
}
function drawRemoveChrome() {
  if (!removeRun.mode) {
    removeBanner = null;
    return;
  }
  useView();
  const selected = removeRun.selectedId != null;
  const blocked = removeNotice && performance.now() < removeNotice.until;
  const kind = blocked ? "blocked" : selected ? "again" : "pick";
  const text = blocked ? t(lang, "removeNo") : selected ? t(lang, "removeAgain") : t(lang, "removeHint");
  removeBanner = drawRemoveHint(ctx, text, kind, font);
  if (removeBanner && removeBanner.textW > removeBanner.w - 24) overflow.push(text);
  drawRemoveActions(ctx, uiAtlas, selected);
  if (selected) {
    hit("removeConfirm", 214 - 27, 166 - 27, 54, 54);
    hit("removeCancel", 146 - 24, 166 - 24, 48, 48);
  }
}
function homeBox(spec, fallback) {
  const box = layoutBox(spec) || layoutBox(fallback);
  return [box.x, box.y, box.w, box.h];
}
const logoInkCache = new Map();
function pieceCanvas(frameW, data, ids, src) {
  const canvas = document.createElement("canvas");
  canvas.width = src.w;
  canvas.height = src.h;
  const g = canvas.getContext("2d");
  const image = g.createImageData(src.w, src.h);
  const out = image.data;
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const sx = src.x + x;
      const sy = src.y + y;
      if (ids[sy * frameW + sx] !== src.id) continue;
      const from = (sy * frameW + sx) * 4;
      const to = (y * src.w + x) * 4;
      out[to] = data[from];
      out[to + 1] = data[from + 1];
      out[to + 2] = data[from + 2];
      out[to + 3] = data[from + 3];
    }
  }
  g.putImageData(image, 0, 0);
  return canvas;
}
function frameContent(key) {
  const frame = uiAtlas && uiAtlas.frames[key];
  const img = frame && uiAtlas.pages[frame.page];
  if (!frame || !img || !img.width) return null;
  const id = key + ":" + img.width + "x" + img.height + ":" + frame.x + "," + frame.y + "," + frame.w + "," + frame.h;
  const cached = logoInkCache.get(id);
  if (cached) return cached;
  const scratch = document.createElement("canvas");
  scratch.width = frame.w;
  scratch.height = frame.h;
  const g = scratch.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
  const data = g.getImageData(0, 0, frame.w, frame.h).data;
  const alphaAt = (x, y) => data[(y * frame.w + x) * 4 + 3];
  const split = componentIds(frame.w, frame.h, alphaAt);
  const composed = composeWordmark(classifyLogoParts(split.parts));
  const measured = composed
    ? {
      content: composed.content,
      glyphs: composed.glyphs,
      composed,
      canvases: composed.pieces.map((piece) => pieceCanvas(frame.w, data, split.ids, piece.src)),
    }
    : {
      content: opaqueBounds(frame.w, frame.h, alphaAt),
      glyphs: null,
      composed: null,
      canvases: null,
    };
  logoInkCache.set(id, measured);
  return measured;
}
function mapLogoBox(box, originX, originY, s) {
  return { x: originX + box.x * s, y: originY + box.y * s, w: box.w * s, h: box.h * s };
}
function drawWordmark(key, box) {
  const frame = uiAtlas && uiAtlas.frames[key];
  if (!frame) {
    ink("Jelly Tower", 180, box[1] + 18, 26, "#fff", box[2]);
    ink("Merge", 180, box[1] + box[3] - 18, 30, "#fff", box[2]);
    return;
  }
  const measured = frameContent(key);
  const composed = measured && measured.composed;
  const content = measured ? measured.content : { x: 0, y: 0, w: frame.w, h: frame.h };
  const glyphs = measured && measured.glyphs ? measured.glyphs : content;
  const sheet = composed ? { w: content.w, h: content.h } : frame;
  const placed = fitLogoGroup(content, glyphs, sheet, { x: box[0], y: box[1], w: box[2], h: box[3] }, {
    viewW: viewInfo.cssW,
    viewH: viewInfo.cssH,
    boardX: viewInfo.boardX,
    boardY: viewInfo.boardY,
    scale: viewInfo.scale,
    safe: viewInfo.safe,
    fontScale: viewInfo.fontScale,
  });
  const s = sheet.w > 0 ? placed.w / sheet.w : 1;
  if (composed && measured.canvases) {
    composed.pieces.forEach((piece, index) => {
      const canvas = measured.canvases[index];
      ctx.drawImage(canvas, placed.x + piece.x * s, placed.y + piece.y * s, piece.w * s, piece.h * s);
    });
  } else {
    drawFrameRect(ctx, uiAtlas, key, placed.x, placed.y, placed.w, placed.h);
  }
  logoDraw = {
    key,
    x: placed.x,
    y: placed.y,
    w: placed.w,
    h: placed.h,
    sw: frame.w,
    sh: frame.h,
    fullFrame: !composed,
    ink: placed.ink,
    text: placed.text,
    cat: composed ? mapLogoBox(composed.cat, placed.x, placed.y, s) : null,
    crown: composed ? mapLogoBox(composed.crown, placed.x, placed.y, s) : null,
    gap: composed ? composed.gap * s : 0,
    glyphH: composed ? composed.glyphH * s : placed.text.h,
  };
}
function drawHomeMascot(tier, x, top, scale) {
  const row = model.tiers[tier - 1];
  const d = row.radius + (row.pad || 0);
  const j = makeVisual(tier, x, top + d * scale, false);
  j.scale = scale;
  drawJelly(j);
}
function drawHome() {
  const L = homeLayout || {};
  const line1 = homeBox(L.title_line1_jelly_tower, [20, 40, 320, 40]);
  const line2 = homeBox(L.title_line2_merge, [70, 95, 220, 45]);
  const title = [
    Math.min(line1[0], line2[0]),
    line1[1],
    Math.max(line1[0] + line1[2], line2[0] + line2[2]) - Math.min(line1[0], line2[0]),
    line2[1] + line2[3] - line1[1],
  ];
  const hero = L.hero_group || {};
  const group = homeBox(hero.rect, [50, 142, 260, 158]);
  const crown = hero.crown_top_y || 142;
  const cx = hero.center_x || 180;
  const play = homeBox(L.play_button, [45, 317, 270, 68]);
  const bestY = L.best_label_center_y || 420;
  useView();
  drawCoinChip(214, 2, 0.75);
  iconButton("mute", audio.isMuted() ? "ui_btn_mute_off_n" : "ui_btn_mute_on_n", 316, 2, 40, 40);
  drawWordmark(lang === "ko" ? "logo_ko" : "logo_en", title);
  const kingRow = model.tiers[7];
  const kingD = kingRow.radius + (kingRow.pad || 0);
  const bob = (Math.sin(performance.now() / 420) * 0.5 + 0.5) * 2;
  const kingScale = Math.min(0.56, (group[3] - 6) / (kingD * 2));
  drawHomeMascot(6, cx - 74, crown + bob + 26, kingScale * 0.78);
  drawHomeMascot(7, cx + 76, crown + bob + 18, kingScale * 0.7);
  drawHomeMascot(8, cx, crown + bob, kingScale);
  useView();
  button("play", "ui_btn_play_n", play[0], play[1], play[2], play[3], null);
  ink(t(lang, "best") + " " + commas(save.best), 180, bestY, 20, "#fff", 280);
  button("lang", "ui_btn_wide_blue_n", 50, 446, 260, 42, [
    { text: langName(lang), size: 16, face: faceFor(lang) },
  ]);
}
function drawPrep() {
  useView();
  drawCoinChip(148, 8);
  iconButton("mute", audio.isMuted() ? "ui_btn_mute_off_n" : "ui_btn_mute_on_n", 308, 6, 48, 48);
  button("prepStart", "ui_btn_play_n", 40, 508, 280, 72, null);
}
function drawMenu() {
  useView();
  const menuH = 290;
  if (!drawFrameRect(ctx, uiAtlas, "ui_card", 40, 150, 280, menuH)) {
    roundRect(40, 150, 280, menuH, 24);
    ctx.fillStyle = "#fff";
    ctx.fill();
  }
  ctx.font = titleFont(26);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = NAVY;
  let menuSize = 26;
  while (menuSize > 11 && ctx.measureText(t(lang, "menu")).width > 240) {
    menuSize -= 1;
    ctx.font = titleFont(menuSize);
  }
  ctx.fillText(t(lang, "menu"), 180, 196);
  button("resume", "ui_btn_wide_blue_n", 60, 230, 240, 64, [{ text: t(lang, "resume"), size: 20 }]);
  button("mute", "ui_btn_wide_blue_n", 60, 306, 240, 52, [{ text: audio.isMuted() ? t(lang, "soundOff") : t(lang, "soundOn"), size: 16 }]);
  button("lang", "ui_btn_wide_blue_n", 60, 368, 240, 52, [
    { text: langName(lang), size: 16, face: faceFor(lang) },
  ]);
}
function drawLangPicker() {
  useView();
  ctx.fillStyle = "rgba(30,42,74,0.45)";
  ctx.fillRect(0, 0, 360, 640);
  const rowH = 44;
  const gap = 6;
  const cardW = 312;
  const cardH = LANGS.length * rowH + (LANGS.length - 1) * gap + 28;
  const x = (360 - cardW) / 2;
  const y = Math.max(12, Math.round((640 - cardH) / 2));
  if (!drawFrameRect(ctx, uiAtlas, "ui_card", x, y, cardW, cardH)) {
    roundRect(x, y, cardW, cardH, 22);
    ctx.fillStyle = "#fff";
    ctx.fill();
  }
  for (let i = 0; i < LANGS.length; i++) {
    const row = LANGS[i];
    const by = y + 14 + i * (rowH + gap);
    button("lang:" + row.id, row.id === lang ? "ui_btn_wide_orange_n" : "ui_btn_wide_blue_n", x + 16, by, cardW - 32, rowH, [
      { text: row.name, size: 16, face: faceFor(row.id) },
    ]);
  }
}
function applyScreenLayouts(cfg) {
  screenDim = (cfg.effects.gameover.overlay && cfg.effects.gameover.overlay.dim_alpha) || 0.55;
  const mid = (spec) => {
    const b = layoutBox(spec);
    return { cy: b.y + b.h / 2, w: b.w };
  };
  if (preLayout) {
    const L = preLayout["prerun_bomb_offer_ko.png"];
    const card = layoutBox(L.card);
    const ad = mid(L.bomb_ad);
    const coin = mid(L.coin_buy);
    const P = cfg.effects.prerun;
    P.card.y = card.y;
    P.card.h = card.h;
    P.card.w = card.w;
    P.card.title_y = card.y + 36;
    P.buttons.y = [ad.cy, coin.cy];
    P.buttons.scale = ad.w / 288;
  }
  if (!goLayout) return;
  const lay = cfg.effects.gameover.hero.layout;
  lay.card.w = layoutBox(goLayout["gameover_continue_ko.png"].card).w;
  const cont = goLayout["gameover_continue_ko.png"];
  const contCard = layoutBox(cont.card);
  const contAd = mid(cont.continue_ad);
  const contRetry = mid(cont.retry);
  const slot = layoutBox(cont.try_slot_rect_logical);
  lay.continue.y = contCard.y;
  lay.continue.h = contCard.h;
  lay.continue.primary_y = contAd.cy;
  lay.continue.primary_scale = contAd.w / 288;
  lay.continue.secondary_y = contRetry.cy;
  lay.continue.secondary_scale = contRetry.w / 288;
  lay.continue.ribbon_y = contCard.y + 8;
  lay.continue.label_y = slot.y - 96;
  lay.continue.score_y = slot.y - 52;
  const hintCfg = cfg.effects.gameover.hero.hint || {};
  if (hintCfg._liftBase == null) hintCfg._liftBase = hintCfg.y_below_best_px || 19;
  hintCfg.y_below_best_px = hintCfg._liftBase + 4;
  const hintBelow = hintCfg.y_below_best_px;
  hintCfg.font_px = cont.try_slot_font_px || 20;
  hintCfg.max_w_px = slot.w;
  cfg.effects.gameover.hero.hint = hintCfg;
  lay.continue.best_y = slot.y + slot.h / 2 - hintBelow;
  const none = goLayout["gameover_nocontinue_ko.png"];
  const noneCard = layoutBox(none.card);
  const noneRetry = mid(none.retry);
  const noneAd = mid(none.coin_ad);
  const noneSlot = layoutBox(none.try_slot_rect_logical);
  lay.nocontinue.y = noneCard.y;
  lay.nocontinue.h = noneCard.h;
  lay.nocontinue.primary_y = noneRetry.cy;
  lay.nocontinue.primary_scale = noneRetry.w / 288;
  lay.nocontinue.secondary_y = noneAd.cy;
  lay.nocontinue.secondary_scale = noneAd.w / 288;
  lay.nocontinue.ribbon_y = noneCard.y + 8;
  lay.nocontinue.label_y = noneSlot.y - 100;
  lay.nocontinue.score_y = noneSlot.y - 58;
  lay.nocontinue.best_y = noneSlot.y + noneSlot.h / 2 - hintBelow;
  const best = goLayout["gameover_newbest_ko.png"];
  const bestCard = layoutBox(best.card);
  const bestAd = mid(best.continue_ad);
  const bestRetry = mid(best.retry);
  lay.newbest.y = bestCard.y;
  lay.newbest.h = bestCard.h;
  lay.newbest.primary_y = bestAd.cy;
  lay.newbest.primary_scale = bestAd.w / 288;
  lay.newbest.secondary_y = bestRetry.cy;
  lay.newbest.secondary_scale = bestRetry.w / 288;
  lay.newbest.crown_y = bestCard.y + 22;
  lay.newbest.ribbon_y = bestCard.y + 48;
  lay.newbest.burst_y = bestCard.y - 28;
  lay.newbest.label_y = bestCard.y + 78;
  lay.newbest.score_y = bestAd.cy - 74;
}
function layoutBox(spec) {
  if (!spec) return null;
  if (spec.x != null) return { x: spec.x, y: spec.y, w: spec.w, h: spec.h };
  return { x: spec[0], y: spec[1], w: spec[2], h: spec[3] };
}
function overLayoutKey() {
  if (!fx.go) return "gameover_continue_ko.png";
  if (fx.go.mode === "newbest") return "gameover_newbest_ko.png";
  if (fx.go.mode === "nocontinue") return "gameover_nocontinue_ko.png";
  return "gameover_continue_ko.png";
}
function layoutButtonBox(which) {
  const spec = goLayout && fx.go && goLayout[overLayoutKey()];
  const raw = spec && (which === "coin" ? spec.coin_continue : spec.retry);
  const box = layoutBox(raw);
  return box || { x: 43.2, y: 0, w: 273.6, h: 0 };
}
function overCardAt(p) {
  if (!(screen === "over" && fx.go && fx.go.A && fx.go.ready)) return null;
  const bands = overButtonBands(fx.go.mode);
  if (!bands) return fx.goHit ? fx.goHit(p.x, p.y) : null;
  const target = overTouchTarget(fx.go.mode, p.y);
  if (target === "retry") {
    const box = layoutButtonBox("retry");
    if (p.x >= box.x && p.x <= box.x + box.w) return { idx: 1, id: "retry" };
    return null;
  }
  const card = fx.goHit ? fx.goHit(p.x, p.y) : null;
  if (!card || card.id === "retry" || target === "coin") return null;
  return card;
}
function drawBombHint() {
  if (screen !== "play" || !bombAim) return;
  const text = t(lang, "bombHint");
  useView();
  ctx.save();
  ctx.font = font(15);
  const tw = ctx.measureText(text).width;
  const w = tw + 16;
  const h = 24;
  const x = 180 - w / 2;
  const y = 132;
  roundRect(x, y, w, h, 15);
  ctx.fillStyle = "rgba(255,255,255,0.94)";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = NAVY;
  ctx.stroke();
  ctx.fillStyle = NAVY;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}
function drawOver() {
  if (!overInfo) return;
  useView();
  drawCoinChip(220, 8);
  if (fx.go && fx.go.A) {
    if (overInfo.mode !== "retry" && fx.go.ready && goLayout) {
      const spec = goLayout[overLayoutKey()];
      const coin = spec && layoutBox(spec.coin_continue);
      if (coin) {
        const bands = overButtonBands(overInfo.mode);
        const hitBox = bands ? { x: coin.x, y: bands.coin.y0, w: coin.w, h: bands.coin.y1 - bands.coin.y0 } : null;
        drawMetaButton("continueCoin", "ui_btn_coin_buy", coin.x + coin.w / 2, coin.y + coin.h / 2, 1, continueCoinLabel(lang, SHOP.continue, watchAdShown()), coin, hitBox);
      }
    }
    return;
  }
  const info = overInfo;
  const shown = info.score;
  const retryLayout = info.mode === "retry";
  const cardH = retryLayout ? 300 : 360;
  const cardY = 168;
  if (!drawFrameRect(ctx, uiAtlas, "ui_card", 32, cardY, 296, cardH)) {
    roundRect(32, cardY, 296, cardH, 22);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = NAVY;
    ctx.stroke();
  }
  if (!drawFrameRect(ctx, uiAtlas, "ui_ribbon", 70, cardY - 22, 220, 52)) {
    roundRect(70, cardY - 18, 220, 44, 16);
    ctx.fillStyle = "#FF4F9A";
    ctx.fill();
  }
  ink(t(lang, "gameOverTitle"), 180, cardY + 4, 18, "#fff", 200);
  ink(t(lang, "scoreWord"), 180, cardY + 48, 13, "#E0A000", 200);
  const pulse = fx.go ? fx.go.scorePulse || 1 : 1;
  ctx.save();
  ctx.translate(180, cardY + 86);
  ctx.scale(pulse, pulse);
  ink(commas(shown), 0, 0, 36, NAVY, 250);
  ctx.restore();
  if (info.record) {
    drawFrameRect(ctx, uiAtlas, "ui_icon_crown", 78, cardY + 108, 28, 28);
    ink(t(lang, "newBestBanner"), 180, cardY + 122, 16, "#E0A000", 180);
  }
  ctx.font = font(14);
  ctx.fillStyle = NAVY;
  ctx.textAlign = "center";
  ctx.fillText(t(lang, "best") + " " + commas(info.best), 180, cardY + (info.record ? 148 : 128));
  if (!retryLayout) {
    if (ads.rewardedOffers()) {
      button("continueAd", "ui_btn_wide_orange_n", 46, cardY + 168, 268, 74, [
        { text: t(lang, "continueAd"), size: 15 },
        { text: t(lang, "continueLeft"), size: 13 },
      ]);
    }
    button("continueCoin", "ui_btn_wide_blue_n", 78, cardY + 250, 204, 40, [
      { text: continueCoinLabel(lang, SHOP.continue, watchAdShown()), size: 13, face: "card" },
    ]);
    button("retry", "ui_btn_retry_n", 46, cardY + 298, 268, 58, null);
  } else {
    button("retry", "ui_btn_retry_n", 40, cardY + 160, 280, 84, null);
  }
}
function drawToast() {
  if (!toastText || performance.now() > toastUntil) return;
  useView();
  ctx.font = font(15);
  const w = Math.min(300, ctx.measureText(toastText).width + 28);
  roundRect(180 - w / 2, 600, w, 32, 12);
  ctx.fillStyle = "rgba(30,42,74,0.92)";
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(toastText, 180, 616);
}
function drawAdCard() {
  if (!ads || !ads.mocked || !ads.adBusy) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "rgba(10,16,32,0.55)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#fff";
  ctx.font = faceFont(28, lang === "ko" ? "dohyeon" : "fredoka");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(t(lang, "adMock"), canvas.width / 2, canvas.height / 2);
}

function readVisibleProbe() {
  const el = document.getElementById("visible-size");
  if (!el) return { w: 0, h: 0 };
  const rect = el.getBoundingClientRect();
  return { w: rect.width, h: rect.height };
}

function readFontScale() {
  const el = document.getElementById("font-probe");
  if (!el) return 1;
  const px = parseFloat(getComputedStyle(el).fontSize);
  return px > 0 ? px / 16 : 1;
}

function visibleBox() {
  const vv = window.visualViewport;
  const clientW = document.documentElement.clientWidth || window.innerWidth || 1;
  const clientH = document.documentElement.clientHeight || window.innerHeight || 1;
  const probe = readVisibleProbe();
  const sized = visibleCanvasSize(
    { w: vv && vv.width > 0 ? vv.width : clientW, h: vv && vv.height > 0 ? vv.height : clientH },
    { w: clientW, h: clientH },
    cssZoomFactor(getComputedStyle(document.documentElement).zoom),
    {
      innerW: window.innerWidth,
      innerH: window.innerHeight,
      dvw: probe.w,
      dvh: probe.h,
      vvScale: vv && vv.scale > 0 ? vv.scale : 1,
    },
  );
  return {
    w: sized.w,
    h: sized.h,
    x: vv ? vv.offsetLeft || 0 : 0,
    y: vv ? vv.offsetTop || 0 : 0,
    zoom: sized.zoom,
  };
}

function readInsets() {
  const el = document.getElementById("safe-insets");
  if (!el) return { top: 0, right: 0, bottom: 0, left: 0 };
  const s = getComputedStyle(el);
  const n = (v) => {
    const x = parseFloat(v);
    return x > 0 ? x : 0;
  };
  return { top: n(s.paddingTop), right: n(s.paddingRight), bottom: n(s.paddingBottom), left: n(s.paddingLeft) };
}

function pinCanvas(box) {
  const style = canvas.style;
  style.position = "fixed";
  style.margin = "0";
  style.left = box.x + "px";
  style.top = box.y + "px";
  style.width = box.w + "px";
  style.height = box.h + "px";
}

function render() {
  hits = [];
  overflow = [];
  logoDraw = null;
  const box = visibleBox();
  pinCanvas(box);
  const rect = canvas.getBoundingClientRect();
  // A CSS zoom inflates the border box. Laying the board out in that inflated
  // box paints past the visible viewport, and overflow:hidden crops the logo.
  let cssW = box.w;
  let cssH = box.h;
  // A scrollbar can make the border box smaller than the viewport. Never adopt
  // a rect that is larger: that is the phone case where the layout box spills
  // past the visible screen and overflow:hidden crops the cat.
  if (!(box.zoom > 1.001) && rect.width > 0 && rect.height > 0) {
    cssW = Math.min(box.w, rect.width);
    cssH = Math.min(box.h, rect.height);
  }
  const backing = canvasBacking(cssW, cssH, window.devicePixelRatio, fx && fx.quality);
  const dpr = backing.dpr;
  const pw = backing.w;
  const ph = backing.h;
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
    pinCanvas(box);
  }
  view.cssW = cssW;
  view.cssH = cssH;
  const placed = placeBoardIn(cssW, cssH, readInsets());
  viewInfo = {
    scale: placed.scale,
    boardX: placed.boardX,
    boardY: placed.boardY,
    cssW,
    cssH,
    dpr,
    zoom: box.zoom,
    safe: placed.safe,
    fontScale: readFontScale(),
  };
  const ratio = cssW > 0 ? canvas.width / cssW : dpr;
  const { scale, boardX, boardY } = placed;
  const zoom = fx.zoom.s || 1;
  const k = scale * ratio;
  view.scale = scale;
  view.boardX = boardX;
  view.boardY = boardY;
  view.k = k * zoom;
  view.ox = boardX * ratio + fx.shake.x * k + fx.zoom.x * k * (1 - zoom);
  view.oy = boardY * ratio + fx.shake.y * k + fx.zoom.y * k * (1 - zoom);
  view.W = 360;
  view.H = 640;
  if (!sprites || sprites._dpr !== dpr) rebuildSprites(dpr);
  if (!partsWarm && sprites && sprites.parts) partsWarm = sprites.parts.prewarm(3);

  drawBg();
  if (screen === "prep" && fx.pre) fx.pre.bombFull = bombsAtCap(save.bombs, SHOP.playBombMax);
  if (screen === "prep") {
    fx.dim.a = screenDim;
    fx.drawScreen(ctx, view);
  }
  if (screen === "play" || screen === "over" || screen === "menu") {
    if (screen === "menu") fx.dim.a = screenDim;
    if (sim && fx.v7 && fx.v7.setBoard) fx.v7.setBoard(sim.bodies);
    if (screen === "play" && bombAim && fx.bombAimMarkers) fx.bombAimMarkers(bombAim.x, bombAim.y, sim.bodies, BOMB_BLAST_RADIUS);
    drawJarInterior();
    if (screen === "play" && removeRun.mode) {
      useView();
      drawRemoveVeil(ctx);
    }
    drawSettled();
    drawJarRimFront();
    if (fx.ui) fx.drawDangerLine(ctx, view);
    if (!(screen === "play" && removeRun.mode)) drawHeld();
    if (fx.v7 && fx.v7.drawJellyOverlays) fx.v7.drawJellyOverlays(ctx, view);
    fx.drawWorld(ctx, view);
    for (const c of fx.coinsFly) fx.drawCoin(ctx, view, c.x, c.y, 11, c.rot, c.s);
    if (fx.v7 && fx.v7.drawFront) fx.v7.drawFront(ctx, view);
    if (screen === "play") drawRemoveChrome();
    fx.drawScreen(ctx, view);
  }
  if (screen === "play") {
    drawHud();
    if (!removeRun.mode && !bombAim) drawHint();
    else lastHint = null;
    drawBombHint();
  } else if (screen === "home") drawHome();
  else if (screen === "prep") drawPrep();
  else if (screen === "menu") {
    drawHud();
    drawMenu();
  } else if (screen === "over") {
    drawOver();
  }
  drawToast();
  drawAdCard();
  if (langOpen) {
    hits.length = 0;
    drawLangPicker();
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function frame(ts) {
  const dt = Math.min(50, lastTs ? ts - lastTs : 16.7);
  lastTs = ts;
  if (unlockAt && performance.now() >= unlockAt) {
    inputLocked = false;
    unlockAt = 0;
  }
  const g = fx.update(dt);
  if (hintMode === "fade") {
    hintA = Math.max(0, hintA - dt / 420);
    if (hintA <= 0) hintMode = "off";
  }
  if (screen === "play" && !ads.adBusy && !inputLocked) {
    acc += g;
    let guard = 0;
    while (acc >= BALANCE.physics.fixedDtMs && guard < 6) {
      acc -= BALANCE.physics.fixedDtMs;
      stepPlay(BALANCE.physics.fixedDtMs);
      guard += 1;
    }
  }
  if (sim) {
    for (const b of sim.bodies) fx.updateJelly(b, g);
  }
  if (held) fx.updateJelly(held, g);
  render();
  frameCount += 1;
  if (frameCount > 180) {
    frameTimes.push(dt);
    if (frameTimes.length > 60) frameTimes.shift();
    if (frameTimes.length === 60) {
      let sum = 0;
      for (const ms of frameTimes) sum += ms;
      if (sum / 60 > 22 && fx.quality !== "low") {
        fx.setQuality(fx.quality === "high" ? "medium" : "low");
        frameTimes.length = 0;
        sprites = null;
      }
    }
  }
  if (DEBUG && ads.debugState()) {
    const dbg = ads.debugState();
    debugOverlay.tick({
      secondsUntilInterstitial: dbg.secondsUntilInterstitial,
      score,
      best: save.best,
      wouldOffer: ads.continueDecision(score, save.best, !!(run && run.continueUsed)),
      minRatio: CFG.CONTINUE_OFFER_MIN_RATIO,
      events: dbg.events,
    });
  }
  requestAnimationFrame(frame);
}

function pointerPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left - view.boardX) / view.scale,
    y: (event.clientY - rect.top - view.boardY) / view.scale,
  };
}
function hitTest(p) {
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    if (p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h) return h.id;
  }
  return null;
}
canvas.addEventListener("pointerdown", (event) => {
  audio.unlock && audio.unlock();
  if (inputLocked || (ads && ads.adBusy)) return;
  const p = pointerPos(event);
  const id = hitTest(p);
  if (langOpen) {
    if (id && id.indexOf("lang:") === 0) {
      pressed = id;
      return;
    }
    langOpen = false;
    return;
  }
  if (id) {
    pressed = id;
    return;
  }
  if (screen === "prep" && fx.prerunHit) {
    const offer = fx.prerunHit(p.x, p.y);
    if (offer) {
      if (bombsAtCap(save.bombs, SHOP.playBombMax)) {
        denyBombBuy();
        return;
      }
      pressed = "pre:" + offer.idx;
      fx.prerunPress(offer.idx);
      return;
    }
  }
  if (screen === "over" && fx.go && fx.go.A) {
    const card = overCardAt(p);
    if (card) {
      if (card.id === "continueCoin") {
        pressed = "continueCoin";
        return;
      }
      pressed = "go:" + card.idx;
      fx.goPress(card.idx);
      return;
    }
  }
  if (screen === "play" && removeRun.mode) return;
  if (screen === "play" && bombAim) {
    aimingBomb = true;
    bombAim.x = p.x;
    bombAim.y = p.y;
    if (fx.aim) fx.bombAimMove(p.x, p.y);
    else fx.bombAim(p.x, p.y, BOMB_BLAST_RADIUS);
    return;
  }
  if (screen === "play") {
    aiming = true;
    targetX = p.x;
    if (held && held.face) held.face.set("excited", 280);
    audio.onEvent("touch", { noDelay: true });
  }
});
canvas.addEventListener("pointermove", (event) => {
  const p = pointerPos(event);
  if (aimingBomb && bombAim) {
    bombAim.x = p.x;
    bombAim.y = p.y;
    if (fx.aim) fx.bombAimMove(p.x, p.y);
    return;
  }
  if (!aiming || screen !== "play") return;
  targetX = p.x;
});
canvas.addEventListener("pointerup", (event) => {
  const p = pointerPos(event);
  const id = pressed;
  pressed = null;
  if (typeof id === "string" && id.indexOf("pre:") === 0) {
    const idx = Number(id.slice(4));
    const offer = fx.prerunHit ? fx.prerunHit(p.x, p.y) : null;
    fx.prerunRelease(idx);
    if (offer && offer.idx === idx) {
      if (offer.id === "bomb_ad") onPrepBombAd();
      else onPrepBombCoin();
    }
    return;
  }
  if (typeof id === "string" && id.indexOf("go:") === 0) {
    const idx = Number(id.slice(3));
    const card = overCardAt(p);
    fx.goRelease(idx);
    if (card && card.idx === idx) {
      if (card.id === "continue") onContinueAd();
      else if (card.id === "retry") onRetry();
      else if (card.id === "coin") onCoinAd();
    }
    return;
  }
  if (aimingBomb) {
    aimingBomb = false;
    const pos = fx.bombAimRelease ? fx.bombAimRelease() : null;
    placeBomb(pos ? pos.x : p.x, pos ? pos.y : p.y);
    return;
  }
  if (id && hitTest(p) === id) {
    if (id.indexOf("lang:") === 0) {
      onPickLang(id.slice(5));
      aiming = false;
      return;
    }
    if (ACTIONS[id]) {
      ACTIONS[id]();
      aiming = false;
      return;
    }
  }
  if (removeRun.mode && screen === "play") {
    aiming = false;
    applyRemoveResult(removeTap(removeRun, bodyAt(p.x, p.y), removeContext()));
    return;
  }
  if (aiming && screen === "play") {
    aiming = false;
    targetX = p.x;
    releaseHeld();
  }
});
canvas.addEventListener("contextmenu", (event) => event.preventDefault());
window.addEventListener("keydown", (event) => {
  keys.add(event.key.toLowerCase());
  if (langOpen && event.key === "Escape") {
    langOpen = false;
    return;
  }
  if (event.key === " " || event.key === "ArrowDown") {
    event.preventDefault();
    if (screen === "play" && removeRun.mode) applyRemoveResult(confirmRemove(removeRun));
    else if (screen === "play" && bombAim) {
      const pos = fx.aim ? fx.bombAimRelease() : null;
      placeBomb(pos ? pos.x : bombAim.x, pos ? pos.y : bombAim.y);
    }
    else if (screen === "play") releaseHeld();
    else if (screen === "home") onPlay();
  } else if (event.key === "Escape" && screen === "play" && removeRun.mode) applyRemoveResult(cancelRemove(removeRun));
  else if (event.key === "Escape" && screen === "play") onPause();
  else if (event.key === "Escape" && screen === "menu") onResume();
});
window.addEventListener("keyup", (event) => keys.delete(event.key.toLowerCase()));

function rebuildSprites(dpr) {
  const code = {
    color: Juice.buildJellySprites(fx.cfg, dpr, 0),
    gray: Juice.buildJellySprites(fx.cfg, dpr, 0.8),
    bomb: Juice.buildBombSprite(fx.cfg, dpr),
  };
  if (window.__artLoaded) {
    const built = Juice.buildArtSprites(window.__artLoaded, dpr, 0.8, code);
    sprites = {
      color: built.color,
      gray: built.gray,
      bomb: built.bomb || code.bomb,
      parts: built.parts,
      _dpr: dpr,
    };
    partsWarm = false;
  } else {
    sprites = { color: code.color, gray: code.gray, bomb: code.bomb, parts: null, _dpr: dpr };
  }
}
function pickQuality(sdk) {
  try {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return "low";
  } catch (e) { /* no matchMedia */ }
  let type = "";
  try {
    type = sdk && sdk.user && sdk.user.systemInfo && sdk.user.systemInfo.device && sdk.user.systemInfo.device.type || "";
  } catch (e) { /* sdk shape */ }
  if (type === "desktop") return "high";
  if (type === "mobile" || type === "tablet") return "medium";
  const touch = navigator.maxTouchPoints > 0 || matchMedia("(pointer: coarse)").matches;
  return touch ? "medium" : "high";
}
function syncV7Config(v7) {
  if (!v7 || !v7.params) return;
  const bomb = v7.params.bomb;
  bomb.radius_px = TUNING.bomb.radiusPx;
  bomb.destroy_max_tier = TUNING.bomb.removeMaxTier;
  bomb.max_destroy = TUNING.bomb.pointsCap;
  bomb.points_each = TUNING.bomb.pointsPerJelly;
  const turns = {};
  const coins = {};
  for (const tier of TUNING.quest.tiers) {
    turns[String(tier)] = tier + TUNING.quest.turnsPlus;
    coins[String(tier)] = TUNING.quest.coinsFromTier2[tier - 2];
  }
  v7.params.quest.turns_by_tier = turns;
  v7.params.quest.coins_by_tier = coins;
  v7.params.quest.last_turn_threshold = TUNING.quest.lastTurnAt;
  if (v7.effects && v7.effects.bomb_destroy) {
    v7.effects.bomb_destroy.stagger_ms = TUNING.fx.bomb_destroy.staggerMs;
    v7.effects.bomb_destroy.duration_ms = TUNING.fx.bomb_destroy.durationMs;
    v7.effects.bomb_destroy.hit_stop_ms = 60;
  }
  v7.params.remove.price_coins = TUNING.remove.price;
  v7.params.remove.per_run_limit = TUNING.remove.maxPerRun;
}
function installV7() {
  if (!window.JuiceV7 || !window.ANIM_V7_CONFIG) return;
  syncV7Config(window.ANIM_V7_CONFIG);
  const v7 = window.JuiceV7.install(fx, window.ANIM_V7_CONFIG);
  if (v7) v7.drawBombZone = drawBombZone;
  if (window.__v7Atlas && v7 && v7.setAtlas) v7.setAtlas(window.__v7Atlas.json, window.__v7Atlas.img);
  if (sim && v7 && v7.setBoard) v7.setBoard(sim.bodies);
  const prevTargets = fx.bombClearTargets;
  fx.bombClearTargets = function (x, y, jellies, R, maxTier) {
    const out = prevTargets ? prevTargets.call(fx, x, y, jellies, R, maxTier) : [];
    const cap = BALANCE.explosion.hitScoreCap;
    if (!out || out.length <= cap) return out;
    out.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
    return out.slice(0, cap);
  };
  const prevClear = fx.bombClear;
  fx.bombClear = function (x, y, list, o) {
    if (!fx.bombDestroy || !list || !list.length) return prevClear.call(fx, x, y, list, o);
    const each = BALANCE.explosion.hitScorePerJelly;
    const cap = BALANCE.explosion.hitScoreCap;
    let scored = 0;
    const ranked = list.slice().sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)).slice(0, cap);
    for (const j of ranked) {
      j.busy = true;
      j.frozen = true;
      j.vx = 0;
      j.vy = 0;
      j.vr = 0;
    }
    fx.bombDestroy(ranked, {
      x, y,
      preFiltered: true,
      radius: BOMB_BLAST_RADIUS,
      maxCount: ranked.length,
      pointsEach: each,
      totalPoints: ranked.length * each,
      onDestroyStart(j) {
        if (scored < cap) { score += each; scored += 1; }
        if (o && o.onClearStart) o.onClearStart(j);
      },
      onDestroyDone(j) { if (o && o.onClearDone) o.onClearDone(j); },
    });
    return ranked.length;
  };
}
function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const debugOverlay = createDebugOverlay(DEBUG, document);

async function boot() {
  audio = JellyAudio.create({ basePath: "sound/" });
  const rawOnEvent = audio.onEvent.bind(audio);
  audio.onEvent = (name, opts) => {
    heard.push(name);
    return rawOnEvent(name, opts);
  };
  audio.preloadSfx();
  audio.attachUnlock();
  audio.startBgm();
  const fxBox = {};
  ads = createAds({
    cfg: CFG,
    debug: DEBUG,
    audio,
    fx: {
      adPause() { if (fxBox.fx) fxBox.fx.adPause(); },
      adResume(reason) { if (fxBox.fx) fxBox.fx.adResume(reason); },
    },
    game: { gameplayStart, gameplayStop, screen() { return screen; } },
    input: {
      lock() { inputLocked = true; },
      unlockAfter(ms) { unlockAt = performance.now() + ms; },
    },
  });
  const cfg = window.ANIM_CONFIG;
  let radii = null;
  let atlasJson = null;
  try {
    const [r, a, art, bp, bl, goJson, preJson, homeJson, v7json, v7img] = await Promise.all([
      fetch("design/jelly_radii.json").then((res) => res.json()),
      fetch("design/atlas/atlas.json").then((res) => res.json()),
      window.JELLY_ART ? Juice.loadArt(window.JELLY_ART, window.JELLY_PARTS) : Promise.resolve(null),
      loadImage("design/bg/bg_portrait.webp"),
      loadImage("design/bg/bg_landscape.webp"),
      fetch("design/mocks/gameover_layout.json").then((res) => res.json()),
      fetch("design/mocks/prerun_layout.json").then((res) => res.json()),
      fetch("design/mocks/start_layout.json").then((res) => res.json()).catch(() => null),
      fetch("design/v7/atlas_v7.json").then((res) => res.json()).catch(() => null),
      loadImage("design/v7/atlas_v7.webp").catch(() => null),
    ]);
    radii = r;
    atlasJson = a;
    goLayout = goJson;
    preLayout = preJson;
    homeLayout = homeJson;
    window.__artLoaded = art;
    bgPortrait = bp;
    bgLandscape = bl;
    if (art && art.pages) uiAtlas = { frames: atlasJson.frames, pages: art.pages };
    if (uiAtlas && v7json && v7json.frames && v7img) {
      uiAtlas.pages["atlas_v7.webp"] = v7img;
      for (const name of Object.keys(v7json.frames)) {
        uiAtlas.frames[name] = Object.assign({ page: "atlas_v7.webp" }, v7json.frames[name]);
      }
      window.__v7Atlas = { json: v7json, img: v7img };
    }
  } catch (e) {
    window.__artLoaded = null;
  }
  if (radii) model = applyRadii(cfg, radii);
  else {
    model = {
      tiers: cfg.tiers.map((tier) => ({ radius: tier.radius_px, name_en: tier.key, name_ko: tier.key, color: tier.colors.base })),
      explosion: { radius: cfg.explosion_jelly.radius_px, name_en: "Boom Jelly", name_ko: "펑 젤리" },
    };
  }
  cfg.effects.explosion.burst.impulse.speed_center_px_s = BALANCE.explosion.impulsePxPerS;
  cfg.effects.explosion.charge.duration_ms = BALANCE.explosion.chargeMs;
  applyScreenLayouts(cfg);
  await ads.init();
  if (!(save.langManual && save.lang)) lang = pickLang(ads.sdk, navigator.language);
  fx = Juice.createFX(cfg, {
    quality: pickQuality(ads.sdk),
    onEvent(name, info) {
      if (name === "ad_pause" || name === "ad_resume" || name === "ad_error") return;
      const opts = Object.assign({ noDelay: true }, info || {});
      if (name.indexOf("merge_t") === 0) opts.combo = 0;
      audio.onEvent(name, opts);
      if (name === "new_highscore") happytime();
    },
  });
  fxBox.fx = fx;
  fx.tune = TUNING;
  installV7();
  syncLangFace();
  if (window.__artLoaded && window.__artLoaded.P) fx.setUI(window.__artLoaded.P, window.__artLoaded.pages);
  fx.hud.coinX = 300;
  fx.hud.coinY = 28;
  sim = createSim(BALANCE, WALLS);
  const game = liveSdk();
  if (game && game.loadingStop) game.loadingStop();
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  if (SHOT) applyShot(SHOT);
  requestAnimationFrame(frame);
}

window.__JTM = {
  start() { if (screen === "home") onPlay(); else if (screen === "prep") onPrepStart(); },
  drop(x, tier) {
    if (screen !== "play") startRound();
    if (tier) {
      currentTier = tier;
      if (held && !held.playerBomb) {
        held = makeVisual(tier, clampX(x || targetX, model.tiers[tier - 1].radius), heldY(model.tiers[tier - 1].radius), false);
        fx.spawn(held);
      }
    }
    if (x != null) targetX = x;
    cooldownUntil = 0;
    dropLockUntil = 0;
    releaseHeld();
  },
  spawnPair(tier, x, y) {
    if (screen !== "play") startRound();
    const t = tier || 1;
    const r = model.tiers[t - 1].radius;
    x = x || (WALLS.left + WALLS.right) / 2;
    y = y || Math.min(480, WALLS.floor - r - 40);
    const a = makeVisual(t, x - r * 0.2, y, false);
    const b = makeVisual(t, x + r * 0.2, y, false);
    a.vx = 30;
    b.vx = -30;
    pushBody(a);
    pushBody(b);
    return true;
  },
  pinAbove() {
    if (screen !== "play") startRound();
    const r = model.tiers[1].radius;
    const j = makeVisual(2, 180, LINE - r - 6, false);
    j.born = fx.clock.time - 5000;
    j.frozen = true;
    pushBody(j);
    return true;
  },
  home() {
    screen = "home";
    overInfo = null;
    held = null;
    releasing = false;
    bombAim = null;
    aimingBomb = false;
    if (fx) fx.reset();
  },
  play() { startRound(); },
  setScore(n) { score = n; },
  setBest(n) { save.best = n; writeSave(save); },
  setCoins(n) { save.coins = n; writeSave(save); },
  setBombs(n) { save.bombs = clampBombStock(n, SHOP.playBombMax); writeSave(save); },
  resetCoinAd() { save.adCoinAt = 0; save.adCoinsToday = 0; writeSave(save); },
  endRun() { if (screen === "play") triggerOver(); },
  setLang(next) {
    applyLang(next, false);
  },
  giveBomb(n) { save.bombs = clampBombStock((save.bombs | 0) + (n || 1), SHOP.playBombMax); writeSave(save); },
  armBomb() { onArmBomb(); },
  primeQuest() {
    if (screen !== "play") startRound();
    held = null;
    const a = makeVisual(3, 120, 460, false);
    const b = makeVisual(3, 230, 460, false);
    a.frozen = true;
    b.frozen = true;
    a.vx = 0;
    a.vy = 0;
    b.vx = 0;
    b.vy = 0;
    pushBody(a);
    pushBody(b);
    startQuest(questRun, a, TUNING);
    if (fx.v7 && fx.v7.setBoard) fx.v7.setBoard(sim.bodies);
    if (fx.questStart) fx.questStart(a, questRun.active.turns);
    return questRun.active ? questRun.active.turns : 0;
  },
  primeQuestTurns(turns) {
    const left = this.primeQuest();
    const body = sim && questRun.active ? sim.bodies.find((b) => b.id === questRun.active.id) : null;
    while (questRun.active && questRun.active.turns > turns) {
      onQuestDrop(questRun, playSec, TUNING);
      if (questRun.active && questRun.active.turns > 0 && fx.questTick) fx.questTick(questRun.active.turns, body);
    }
    return questRun.active ? questRun.active.turns : left;
  },
  primeRemove() {
    if (screen !== "play") startRound();
    held = null;
    const j = makeVisual(4, 180, 420, false);
    j.frozen = true;
    j.vx = 0;
    j.vy = 0;
    pushBody(j);
    enterRemove("coin");
    removeRun.selectedId = j.id;
    if (fx.removeSelect) fx.removeSelect(j);
    return true;
  },
  questBadge() {
    const b = fx && fx.questBadge && fx.questBadge();
    if (!b || !b.on) return null;
    return { side: b.side, x: b.x, y: b.y, r: b.r, turns: b.num };
  },
  primeDenied() {
    if (screen !== "play") startRound();
    const king = makeVisual(8, 180, 460, false);
    king.frozen = true;
    king.vx = 0;
    king.vy = 0;
    pushBody(king);
    if (!removeRun.mode) enterRemove("coin");
    showRemoveDenied(king);
    return true;
  },
  placeBomb(x, y) {
    if (!bombAim) bombAim = { x: x, y: y };
    placeBomb(x, y);
  },
  put(tier, x, y) {
    if (screen !== "play") return false;
    const j = makeVisual(tier, x, y, false);
    j.frozen = true;
    j.vx = 0;
    j.vy = 0;
    pushBody(j);
    return true;
  },
  events() { return heard.slice(); },
  setStub(mode) { ads.setStubMode(mode); },
  click(id) { if (ACTIONS[id]) ACTIONS[id](); },
  state() {
    return {
      build: BUILD,
      screen,
      score,
      best: save.best,
      coins: save.coins,
      bombs: save.bombs,
      dim: fx ? fx.dim.a : 0,
      lang,
      hint: hintMode,
      hintA,
      hintBox: lastHint,
      removeBanner,
      logo: logoDraw,
      overflow: overflow.slice(),
      view: viewInfo,
      questFailed: run ? run.questFailed || 0 : 0,
      bombAim: bombAim ? { x: bombAim.x, y: bombAim.y } : null,
      quest: questRun.active ? { tier: questRun.active.tier, turns: questRun.active.turns } : null,
      remove: removeRun.mode ? { selected: removeRun.selectedId != null } : null,
      merges: fx ? fx.mergeCount : 0,
      combo: fx ? fx.combo.n : 0,
      comboLive: !!(fx && fx.popups && fx.popups.some((p) => p.combo && p.age < p.dur * 0.85)),
      boom: !!(fx && fx.bigText),
      explosions: fx ? fx.stats.explosions : 0,
      mode: overInfo && overInfo.mode,
      showAd: overInfo && overInfo.showAd,
      record: overInfo && overInfo.record,
      quality: fx && fx.quality,
      adBusy: ads && ads.adBusy,
      bodies: sim ? sim.bodies.length : 0,
      bodyList: sim ? sim.bodies.map((b) => ({
        x: Math.round(b.x * 10) / 10,
        y: Math.round(b.y * 10) / 10,
        tier: b.tier,
        explosive: !!b.explosive,
      })) : [],
      walls: WALLS,
    };
  },
};

boot();
