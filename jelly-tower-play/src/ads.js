/**
 * Every ad request goes through this file.
 * CrazyGames SDK v3 when it arrives. Mock only on localhost, including ?adstub=.
 * Rewards are granted only inside adFinished. adError never grants a reward.
 * Each ad calls pauseAll + gameplayStop once on start, and resumeAll once on
 * finish or error. gameplayStart runs only while the screen is play.
 */

/**
 * Three game-over presentations:
 * - "record": new best (crown) and continue is offered
 * - "continue": score is at least CONTINUE_OFFER_MIN_RATIO × best, or there is no best yet
 * - "retry": continue is not offered; retry plus a coins rewarded button
 */
export function gameOverMode(score, bestBefore, continueUsed, ratio) {
  const offered = !continueUsed && (!(bestBefore > 0) || score >= ratio * bestBefore);
  const record = score > (bestBefore || 0);
  if (offered && record) return "record";
  if (offered) return "continue";
  return "retry";
}

export function createAds(opts) {
  const cfg = opts.cfg;
  const now = opts.now || (() => Date.now());
  const audio = opts.audio || {};
  const fx = opts.fx || {};
  const input = opts.input || {};
  const game = opts.game || {};
  const debug = !!opts.debug;
  const debugEvents = debug ? [] : null;
  const stats = {
    gameOvers: 0,
    continueOffered: 0,
    interstitialShown: 0,
    skippedContinue: 0,
    skippedInterval: 0,
    rewardedFinished: 0,
    rewardedError: 0,
  };

  let sdk = null;
  let sdkReady = false;
  let mocked = false;
  let adBusy = false;
  // Basic Launch (and the old adsDisabledBasicLaunch code) disables every ad for the session.
  // The current SDK has no pre-request flag for that; the first requestAd error is the signal.
  let sessionAdsDisabled = false;
  const loadedAt = now();
  let lastMidgameAt = loadedAt;
  let rewardedBlockUntil = 0;

  function readSdk() {
    try {
      if (opts.getSdk) return opts.getSdk();
      if (typeof window === "undefined") return null;
      return window.CrazyGames && window.CrazyGames.SDK;
    } catch (e) {
      return null;
    }
  }

  function hostName() {
    if (opts.host != null) return String(opts.host);
    try { return location.hostname || ""; } catch (e) { return ""; }
  }

  function explicitStub() {
    if (opts.adStub != null) {
      const q = String(opts.adStub);
      return q === "finished" || q === "error" || q === "cooldown" ? q : null;
    }
    return readAdStub();
  }

  let stubMode = opts.mockResult || explicitStub() || "finished";

  function isLocalHost(host) {
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  }

  function mockAllowed() {
    if (opts.allowMock === false) return false;
    if (opts.allowMock === true) return true;
    // ?adstub= never enables the mock on a public host.
    return isLocalHost(hostName());
  }

  function pageHidden() {
    try {
      if (typeof opts.hidden === "function") return !!opts.hidden();
      return typeof document !== "undefined" && document.visibilityState === "hidden";
    } catch (e) {
      return false;
    }
  }

  function whenVisible(fn) {
    if (typeof opts.onVisible === "function") {
      opts.onVisible(fn);
      return;
    }
    if (typeof document === "undefined" || typeof document.addEventListener !== "function") return;
    const onChange = () => {
      if (document.visibilityState === "hidden") return;
      document.removeEventListener("visibilitychange", onChange);
      fn();
    };
    document.addEventListener("visibilitychange", onChange);
  }

  function afterAdGameplay() {
    if (!pageHidden()) {
      callGameplayStart();
      return;
    }
    try { if (game.gameplayStop) game.gameplayStop(); } catch (e) { /* keep going */ }
    whenVisible(() => callGameplayStart());
  }

  function isAdsDisabled(err) {
    const code = err && err.code;
    return code === "adsDisabled" || code === "adsDisabledBasicLaunch";
  }

  function rewardedOffers() {
    return !!(cfg.ADS_ENABLED && sdkReady && sdk && !sessionAdsDisabled);
  }

  function callGameplayStart() {
    try {
      if (typeof game.screen === "function" && game.screen() !== "play") return;
      if (game.gameplayStart) game.gameplayStart();
    } catch (e) { /* keep going */ }
  }

  function setStubMode(mode) {
    if (mode === "finished" || mode === "error" || mode === "cooldown") stubMode = mode;
  }

  function pushDebug(phase, type, code) {
    if (!debugEvents) return;
    debugEvents.push({ phase, type, t: now(), code: code || "" });
    if (debugEvents.length > 5) debugEvents.shift();
  }

  function call(fn, arg) {
    if (typeof fn === "function") fn(arg);
  }

  async function init() {
    const waitMs = opts.sdkWaitMs == null ? 4000 : opts.sdkWaitMs;
    const pollMs = opts.sdkPollMs == null ? 50 : opts.sdkPollMs;
    const sleep = opts.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    const started = now();
    let real = null;
    for (;;) {
      real = readSdk();
      if (real && typeof real.init === "function") break;
      if (now() - started >= waitMs) {
        real = null;
        break;
      }
      await sleep(Math.min(pollMs, waitMs - (now() - started)));
    }
    if (real && typeof real.init === "function") {
      try {
        const timeout = new Promise((_, reject) => {
          setTimeout(() => reject(new Error("sdk-timeout")), 2000);
        });
        await Promise.race([Promise.resolve(real.init()), timeout]);
        sdk = real;
        sdkReady = true;
        mocked = false;
        // loadingStart only after init: touching SDK.game before init throws sdkNotInitialized
        try {
          if (real.game && typeof real.game.loadingStart === "function") real.game.loadingStart();
        } catch (e) { /* optional */ }
        if (typeof audio.hookCrazyGamesSdk === "function") audio.hookCrazyGamesSdk(sdk);
      } catch (e) {
        sdk = null;
        sdkReady = false;
        try { console.warn("[ads] CrazyGames SDK init failed:", e && (e.message || e.code || e)); } catch (_) { /* keep going */ }
      }
    }
    if (!sdkReady && mockAllowed()) {
      sdk = makeMock(opts, () => stubMode);
      sdkReady = true;
      mocked = true;
      if (typeof audio.hookCrazyGamesSdk === "function") audio.hookCrazyGamesSdk(sdk);
    }
    return sdkReady;
  }

  /**
   * @param {"midgame"|"rewarded"} type
   * @param {{ onReward?: Function, onDone?: Function, onFail?: Function }} h
   */
  function showAd(type, h) {
    h = h || {};
    if (sessionAdsDisabled) {
      call(h.onFail, { code: "adsDisabled" });
      return false;
    }
    if (!cfg.ADS_ENABLED || !sdkReady || !sdk || adBusy) {
      call(h.onFail, { code: "disabled" });
      return false;
    }
    adBusy = true;
    let done = false;
    let started = false;
    call(input.lock);
    pushDebug("requested", type, "");

    const finish = (reason) => {
      if (done) return;
      done = true;
      try { if (fx.adResume) fx.adResume(reason === "adError" ? "adError" : "adFinished"); } catch (e) { /* keep going */ }
      try { if (audio.resumeAll) audio.resumeAll(); } catch (e) { /* keep going */ }
      afterAdGameplay();
      try { if (input.unlockAfter) input.unlockAfter(600); } catch (e) { /* keep going */ }
      adBusy = false;
      if (reason === "adFinished") {
        if (type === "rewarded") {
          const block = cfg.REWARDED_INTERSTITIAL_BLOCK_SEC == null ? 60 : cfg.REWARDED_INTERSTITIAL_BLOCK_SEC;
          rewardedBlockUntil = now() + block * 1000;
        } else if (type === "midgame") {
          lastMidgameAt = now();
        }
      }
    };

    try {
      sdk.ad.requestAd(type, {
        adStarted() {
          if (started || done) return;
          started = true;
          try { if (fx.adPause) fx.adPause(); } catch (e) { /* keep going */ }
          try { if (audio.pauseAll) audio.pauseAll(); } catch (e) { /* keep going */ }
          try { if (game.gameplayStop) game.gameplayStop(); } catch (e) { /* keep going */ }
          pushDebug("started", type, "");
        },
        adFinished() {
          if (done) return;
          finish("adFinished");
          pushDebug("finished", type, "");
          if (type === "rewarded") stats.rewardedFinished += 1;
          if (type === "midgame") stats.interstitialShown += 1;
          if (type === "rewarded") call(h.onReward);
          call(h.onDone);
        },
        adError(err) {
          if (done) return;
          const disabled = isAdsDisabled(err);
          if (disabled) sessionAdsDisabled = true;
          // adsDisabled before the ad starts must not pause, dim, or hold input.
          if (disabled && !started) {
            done = true;
            adBusy = false;
            try { if (input.unlockAfter) input.unlockAfter(0); } catch (e) { /* keep going */ }
            pushDebug("error", type, err && err.code);
            if (type === "rewarded") stats.rewardedError += 1;
            call(h.onFail, err || { code: "adsDisabled" });
            return;
          }
          finish("adError");
          pushDebug("error", type, err && err.code);
          if (type === "rewarded") stats.rewardedError += 1;
          call(h.onFail, err || { code: "other" });
        },
      });
    } catch (e) {
      if (!done) {
        finish("adError");
        pushDebug("error", type, "throw");
        call(h.onFail, { code: "other" });
      }
    }
    return true;
  }

  /** First game (no positive best yet) always qualifies. Otherwise score >= ratio × best. */
  function continueDecision(score, bestBefore, continueUsed) {
    if (continueUsed) return false;
    if (!(bestBefore > 0)) return true;
    return score >= cfg.CONTINUE_OFFER_MIN_RATIO * bestBefore;
  }

  function onGameOver(run, score, bestBefore) {
    stats.gameOvers += 1;
    call(game.gameplayStop);
    const offered = continueDecision(score, bestBefore, !!(run && run.continueUsed));
    run.continueOffered = offered;
    if (offered) stats.continueOffered += 1;
    return {
      continueOffered: offered,
      showAdButton: offered && rewardedOffers(),
    };
  }

  function onRetry(run, nextScreen) {
    if (cfg.SKIP_INTERSTITIAL_WHEN_CONTINUE_OFFERED && run && run.continueOffered) {
      stats.skippedContinue += 1;
      call(nextScreen);
      return "skipped_continue_offered";
    }
    if (sessionAdsDisabled) {
      call(nextScreen);
      return "skipped_ads_disabled";
    }
    if (cfg.ADS_ENABLED && sdkReady && interstitialReady()) {
      showAd("midgame", { onDone: nextScreen, onFail: nextScreen });
      return "shown";
    }
    stats.skippedInterval += 1;
    call(nextScreen);
    return "skipped_interval";
  }

  function rewarded(grant, fail) {
    return showAd("rewarded", {
      onReward() { call(grant); },
      onFail(err) { call(fail, err); },
    });
  }

  function interstitialReady() {
    return secondsUntilInterstitial() <= 0;
  }

  function secondsUntilInterstitial() {
    const t = now();
    const sinceLoad = cfg.INTERSTITIAL_MIN_INTERVAL_SEC - (t - loadedAt) / 1000;
    const sinceMid = cfg.INTERSTITIAL_MIN_INTERVAL_SEC - (t - lastMidgameAt) / 1000;
    const sinceReward = Math.max(0, (rewardedBlockUntil - t) / 1000);
    return Math.max(0, sinceLoad, sinceMid, sinceReward);
  }

  function debugState() {
    if (!debug || !debugEvents) return null;
    return {
      secondsUntilInterstitial: secondsUntilInterstitial(),
      events: debugEvents.map((e) => ({ phase: e.phase, type: e.type, t: e.t, code: e.code })),
    };
  }

  return {
    init,
    showAd,
    onGameOver,
    onRetry,
    rewarded,
    continueDecision,
    secondsUntilInterstitial,
    debugState,
    stats,
    get sdkReady() { return sdkReady; },
    get mocked() { return mocked; },
    get adBusy() { return adBusy; },
    get sdk() { return sdk; },
    rewardedOffers,
    setStubMode,
    get stubMode() { return stubMode; },
  };
}

function readAdStub() {
  try {
    const q = new URLSearchParams(location.search).get("adstub");
    if (q === "finished" || q === "error" || q === "cooldown") return q;
  } catch (e) { /* tests have no location */ }
  return null;
}

function makeMock(opts, getMode) {
  const delay = opts.mockDelayMs == null ? 650 : opts.mockDelayMs;
  const later = typeof setTimeout === "function" ? setTimeout : (fn) => fn();
  return {
    __mock: true,
    init: async () => {},
    game: {
      settings: { muteAudio: false },
      addSettingsChangeListener() {},
      gameplayStart() {},
      gameplayStop() {},
      loadingStart() {},
      loadingStop() {},
      happytime() {},
    },
    user: { systemInfo: null },
    ad: {
      requestAd(_type, cb) {
        const mode = getMode();
        if (mode === "cooldown") {
          if (cb.adError) cb.adError({ code: "adCooldown" });
          return;
        }
        if (cb.adStarted) cb.adStarted();
        later(() => {
          if (mode === "error") {
            if (cb.adError) cb.adError({ code: "unfilled" });
          } else if (cb.adFinished) cb.adFinished();
        }, delay);
      },
      hasAdblock: async () => false,
    },
  };
}
