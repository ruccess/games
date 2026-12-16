/*!
 * audio.js - Jelly Tower Merge sound helper (dependency-free Web Audio, framework-agnostic)
 * Original work for 성주 님's 청 team (sound: 청3). Works as <script> (window.JellyAudio) or CommonJS/ES-bundler import.
 *
 * QUICK START
 *   const audio = JellyAudio.create({ basePath: 'sound/' });   // folder that holds the .ogg/.mp3 files
 *   audio.preloadSfx();                  // fetch+decode SFX only (~100 KB). BGM is NOT touched here.
 *   audio.attachUnlock();                // optional: first pointerdown/touchend/keydown unlocks audio + lazy-loads BGM
 *   // game events:
 *   audio.onTouch(); audio.onDrop(); audio.onLand(0.8); audio.onMerge(tier); audio.onExplode() ...
 *   audio.startBgm();                    // safe to call early: it starts after the first user gesture
 *
 * CRAZYGAMES SDK v3 (ads) - IMPORTANT
 *   sdk.ad.requestAd(type, {
 *     adStarted:  () => audio.pauseAll(),    // mute + suspend everything while the ad plays
 *     adFinished: () => audio.resumeAll(),   // restore
 *     adError:    () => audio.resumeAll(),   // ALSO restore on error / no fill / cooldown (adCooldown),
 *   });                                      // otherwise the game stays silent after a failed ad.
 *   (Check the current CrazyGames SDK docs for exact callback names; resumeAll() is idempotent and safe to call twice.)
 *
 * CRAZYGAMES MUTE SETTING: audio.hookCrazyGamesSdk() after SDK init (or audio.setPlatformMuted(sdk.game.settings.muteAudio)).
 *   Platform mute has priority over the in-game toggles; resumeAll() and the first-touch unlock never override it.
 *
 * PERFORMANCE: nothing runs per frame. play() = one BufferSource + one Gain node. No timers except two short fades.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.JellyAudio = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---- file manifest (keep in sync with SOUND_SPEC.md) -------------------------------------------------
  var SFX_FILES = [
    'drop', 'touch', 'spawn', 'button', 'tick', 'whoosh', 'coin', 'combo', 'levelup', 'reward',
    'explode_charge', 'explode', 'explode_hit', 'gameover', 'newrecord', 'warning',
    'merge_1', 'merge_2', 'merge_3', 'merge_4', 'merge_5', 'merge_6', 'merge_7', 'merge_8',
    // v7
    'bomb_pop', 'quest_coin', 'quest_fail', 'quest_tick', 'quest_tick_last', 'remove_select', 'remove_poof', 'remove_denied'
  ];
  var BGM_FILE = 'bgm_main';
  var BGM_DURATION = 55.3846;            // seconds of the exact loop (24 bars @104 BPM); used for sample-exact looping
  // C major pentatonic steps in semitones. One step per consecutive merge (combo).
  var STEPS = [0, 2, 4, 7, 9, 12, 14, 16];
  // per-sound default relative volume (x sfx bus), minimum interval between plays (ms) and max parallel voices
  var DEF = {
    drop: { v: 0.9, gap: 40, max: 3 }, touch: { v: 0.6, gap: 30, max: 2 }, spawn: { v: 0.7, gap: 40, max: 2 },
    button: { v: 0.8, gap: 40, max: 2 }, tick: { v: 0.6, gap: 55, max: 2 }, whoosh: { v: 0.7, gap: 100, max: 2 },
    coin: { v: 0.9, gap: 40, max: 4 }, combo: { v: 0.8, gap: 60, max: 2 }, levelup: { v: 1.0, gap: 200, max: 1 },
    reward: { v: 1.0, gap: 200, max: 1 }, explode_charge: { v: 0.8, gap: 300, max: 1 },
    explode: { v: 1.0, gap: 200, max: 1 }, explode_hit: { v: 0.7, gap: 80, max: 3 },
    gameover: { v: 0.9, gap: 500, max: 1 }, newrecord: { v: 1.0, gap: 500, max: 1 }, warning: { v: 0.6, gap: 0, max: 1 },
    merge: { v: 1.0, gap: 40, max: 4 },
    // v7
    bomb_pop: { v: 0.85, gap: 25, max: 5 }, quest_coin: { v: 0.95, gap: 300, max: 1 }, quest_fail: { v: 0.75, gap: 300, max: 1 },
    quest_tick: { v: 0.7, gap: 150, max: 1 }, quest_tick_last: { v: 0.75, gap: 150, max: 1 },
    remove_select: { v: 0.7, gap: 60, max: 1 }, remove_poof: { v: 0.9, gap: 100, max: 2 },
    remove_denied: { v: 0.6, gap: 150, max: 1 }
  };
  var KEY = 'jtm.audio.v1';

  function create(userOpts) {
    var o = Object.assign({
      basePath: 'sound/',
      format: 'auto',           // 'auto' | 'ogg' | 'mp3'
      volumes: { master: 1.0, sfx: 0.7, bgm: 0.4 },   // defaults (owner rule: BGM 0.4, SFX 0.7)
      pitchVar: 0.07,           // random +-7% playback-rate variation per SFX play (allowed range 0.05..0.10)
      maxVoices: 10,            // global concurrent SFX limit (important on mobile)
      comboWindowMs: 800,       // merges closer than this chain into a combo
      pauseWhenHidden: true,    // silence audio when the tab is hidden
      storageKey: KEY
    }, userOpts || {});

    var Ctx = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
    var S = {
      ctx: null, master: null, sfxBus: null, bgmBus: null, duck: null,
      buffers: {}, unlocked: false, adPaused: false, hidden: false, platformMuted: false,
      bgmBuf: null, bgmSrc: null, bgmWanted: false, bgmLoading: null, bgmPlaying: false,
      voices: [], last: {}, warn: null, combo: 0, lastMergeAt: -1e9,
      bytes: { sfx: 0, bgm: 0 }, ext: null, sfxPromise: null
    };
    // ---- settings (persisted) -----------------------------------------------------------------------
    var cfg = { vol: Object.assign({}, o.volumes), muted: { all: false, sfx: false, bgm: false } };
    try {
      var saved = JSON.parse(localStorage.getItem(o.storageKey) || 'null');
      if (saved) { Object.assign(cfg.vol, saved.vol || {}); Object.assign(cfg.muted, saved.muted || {}); }
    } catch (e) { /* storage blocked: keep defaults */ }
    function save() { try { localStorage.setItem(o.storageKey, JSON.stringify(cfg)); } catch (e) { } }

    function pickExt() {
      if (S.ext) return S.ext;
      if (o.format !== 'auto') return (S.ext = o.format);
      var a = typeof Audio !== 'undefined' ? new Audio() : null;
      S.ext = (a && a.canPlayType && a.canPlayType('audio/ogg; codecs="vorbis"')) ? 'ogg' : 'mp3';
      return S.ext;
    }
    function ensureCtx() {
      if (S.ctx || !Ctx) return S.ctx;
      var c = (S.ctx = new Ctx({ latencyHint: 'interactive' }));
      S.master = c.createGain(); S.sfxBus = c.createGain(); S.bgmBus = c.createGain(); S.duck = c.createGain();
      S.sfxBus.connect(S.master); S.bgmBus.connect(S.duck); S.duck.connect(S.master); S.master.connect(c.destination);
      applyGains(true);
      return c;
    }
    function silent() { return S.adPaused || S.hidden || S.platformMuted; }   // platform (CrazyGames) mute wins over everything
    function applyGains(instant, tc) {
      if (!S.ctx) return;
      var t = S.ctx.currentTime, k = instant ? 0 : (tc || 0.03);
      var m = cfg.muted.all || silent() ? 0 : cfg.vol.master;
      S.master.gain.cancelScheduledValues(t); S.master.gain.setTargetAtTime(m, t, k || 0.001);
      S.sfxBus.gain.setTargetAtTime(cfg.muted.sfx ? 0 : cfg.vol.sfx, t, k || 0.001);
      S.bgmBus.gain.setTargetAtTime(cfg.muted.bgm ? 0 : cfg.vol.bgm, t, k || 0.001);
    }

    // ---- loading ------------------------------------------------------------------------------------
    function decode(ab) {
      return new Promise(function (res, rej) {
        var p = S.ctx.decodeAudioData(ab, res, rej);   // callback form works on old Safari too
        if (p && p.catch) p.catch(rej);
      });
    }
    function loadOne(name, kind) {
      return fetch(o.basePath + name + '.' + pickExt()).then(function (r) {
        if (!r.ok) throw new Error('audio ' + name + ' ' + r.status);
        return r.arrayBuffer();
      }).then(function (ab) { S.bytes[kind] += ab.byteLength; return decode(ab); });
    }
    /** Fetch + decode SFX only. Safe before any user gesture (context may stay suspended). Resolves when done. */
    function preloadSfx(list) {
      if (S.sfxPromise) return S.sfxPromise;
      if (!ensureCtx()) return (S.sfxPromise = Promise.resolve());
      S.sfxPromise = Promise.all((list || SFX_FILES).map(function (n) {
        return loadOne(n, 'sfx').then(function (b) { S.buffers[n] = b; }).catch(function (e) { console.warn('[audio]', e.message || e); });
      }));
      return S.sfxPromise;
    }
    /** Lazy: called automatically after the first user gesture. Never blocks game loading. */
    function loadBgm() {
      if (S.bgmBuf) return Promise.resolve(S.bgmBuf);
      if (S.bgmLoading) return S.bgmLoading;
      if (!ensureCtx()) return Promise.resolve(null);
      S.bgmLoading = loadOne(BGM_FILE, 'bgm').then(function (b) {
        S.bgmBuf = b; if (S.bgmWanted) startBgmNow(); return b;
      }).catch(function (e) { console.warn('[audio] bgm', e.message || e); S.bgmLoading = null; return null; });
      return S.bgmLoading;
    }

    // ---- unlock (autoplay policy) -------------------------------------------------------------------
    /** Call from inside a user-gesture handler (or use attachUnlock()). */
    function unlock() {
      if (!ensureCtx()) return;
      if (S.ctx.state === 'suspended' && !silent()) S.ctx.resume();   // never un-mute against platform mute / ad
      if (!S.unlocked) {
        S.unlocked = true;
        try { var b = S.ctx.createBuffer(1, 1, 22050), s = S.ctx.createBufferSource(); s.buffer = b; s.connect(S.ctx.destination); s.start(0); } catch (e) { }
        preloadSfx();
        loadBgm();        // lazy BGM download starts only now
      }
    }
    function attachUnlock(target) {
      target = target || (typeof window !== 'undefined' ? window : null);
      if (!target) return;
      var ev = ['pointerdown', 'touchend', 'mousedown', 'keydown'];
      var h = function () { unlock(); if (S.unlocked) ev.forEach(function (e) { target.removeEventListener(e, h, true); }); };
      ev.forEach(function (e) { target.addEventListener(e, h, true); });
      if (o.pauseWhenHidden && typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', function () {
          S.hidden = document.hidden; syncSuspend();
        });
      }
    }

    // ---- play ---------------------------------------------------------------------------------------
    function rnd(v) { return 1 + (Math.random() * 2 - 1) * v; }
    function rate2(semi) { return Math.pow(2, semi / 12); }
    function wall() { return (typeof performance !== 'undefined' ? performance.now() : Date.now()); }   // wall clock: audio clock can stall while suspended
    function prune(nowMs) { S.voices = S.voices.filter(function (v) { return v.end > nowMs; }); }

    /**
     * play(name, {volume=1, rate=1, delay=0 (ms), pitchVar=o.pitchVar, loop=false, force=false})
     * Returns a handle {stop()} or null (not unlocked / throttled / over the voice limit / muted).
     */
    function play(name, opts) {
      opts = opts || {};
      if (!S.unlocked || !S.ctx || silent() || cfg.muted.all || cfg.muted.sfx) return null;
      var buf = S.buffers[name]; if (!buf) return null;
      var key = name.indexOf('merge_') === 0 ? 'merge' : name, d = DEF[key] || { v: 1, gap: 0, max: 3 };
      var c = S.ctx, now = c.currentTime, ms = wall();
      if (!opts.force) {
        if (d.gap && S.last[key] !== undefined && ms - S.last[key] < d.gap) return null;     // throttle
        prune(ms);
        var same = 0; for (var i = 0; i < S.voices.length; i++) if (S.voices[i].key === key) same++;
        if (same >= d.max || S.voices.length >= o.maxVoices) return null;                  // concurrency limit
      }
      S.last[key] = ms;
      var src = c.createBufferSource(), g = c.createGain();
      src.buffer = buf;
      var pv = opts.pitchVar === undefined ? o.pitchVar : opts.pitchVar;
      src.playbackRate.value = (opts.rate || 1) * (pv ? rnd(pv) : 1);
      g.gain.value = (opts.volume === undefined ? 1 : opts.volume) * d.v;
      src.connect(g); g.connect(S.sfxBus);
      var when = now + (opts.delay || 0) / 1000;
      src.loop = !!opts.loop;
      src.start(when);
      var dur = buf.duration / src.playbackRate.value;
      var v = { key: key, end: opts.loop ? Infinity : ms + (opts.delay || 0) + dur * 1000 };
      S.voices.push(v);
      src.onended = function () { try { src.disconnect(); g.disconnect(); } catch (e) { } v.end = 0; };
      return { stop: function () { try { src.stop(); } catch (e) { } v.end = 0; } };
    }

    // ---- combo / merge ------------------------------------------------------------------------------
    /**
     * playMerge(tier 1..8, comboIndex?)
     *  comboIndex 0 = first merge of a chain; each further consecutive merge raises pitch ONE pentatonic step
     *  (STEPS) and adds the 'combo' sparkle. If comboIndex is omitted it is tracked automatically with
     *  comboWindowMs (800 ms); the chain resets when the window expires (or call resetCombo()).
     */
    function playMerge(tier, comboIndex, opts) {
      tier = Math.max(1, Math.min(8, tier | 0));
      var t = wall();
      if (comboIndex === undefined || comboIndex === null) {
        S.combo = (t - S.lastMergeAt <= o.comboWindowMs) ? S.combo + 1 : 0;
        S.lastMergeAt = t; comboIndex = S.combo;
      }
      var step = Math.min(comboIndex, tier >= 6 ? 3 : 5);       // merge body: capped so high tiers don't get shrill
      var h = play('merge_' + tier, Object.assign({ rate: rate2(STEPS[step]) }, opts));
      if (comboIndex >= 1) play('combo', { rate: rate2(STEPS[Math.min(comboIndex - 1, STEPS.length - 1)]), volume: Math.min(1, 0.6 + 0.08 * comboIndex) });
      return h;
    }
    function resetCombo() { S.combo = 0; S.lastMergeAt = -1e9; }
    /** coin pickup i = 0,1,2... within one reward burst; +1 pentatonic step each (max 5 steps) */
    function playCoin(i) { return play('coin', { rate: rate2(STEPS[Math.min(i | 0, 5)]) }); }

    // ---- BGM ----------------------------------------------------------------------------------------
    function startBgmNow() {
      if (S.bgmPlaying || !S.bgmBuf || !S.unlocked) return;
      var c = S.ctx, s = c.createBufferSource();
      s.buffer = S.bgmBuf; s.loop = true; s.loopStart = 0;
      s.loopEnd = Math.min(BGM_DURATION, S.bgmBuf.duration);   // sample-exact loop even if mp3 padding exists
      s.connect(S.bgmBus); s.start(0); S.bgmSrc = s; S.bgmPlaying = true;
    }
    /** Request BGM. Before the first gesture it just remembers the request. */
    function startBgm() { S.bgmWanted = true; if (S.unlocked) { if (S.bgmBuf) startBgmNow(); else loadBgm(); } }
    function stopBgm() {
      S.bgmWanted = false;
      if (S.bgmSrc) { try { S.bgmSrc.stop(); } catch (e) { } S.bgmSrc.disconnect(); S.bgmSrc = null; }
      S.bgmPlaying = false;
    }
    /** BGM ducking for gameover / newrecord: duckBgm(0.25, 150) ... unduckBgm(600) */
    function duckBgm(level, ms) {
      if (!S.ctx) return; var t = S.ctx.currentTime;
      S.duck.gain.cancelScheduledValues(t); S.duck.gain.setTargetAtTime(level === undefined ? 0.25 : level, t, (ms || 150) / 3000);
    }
    function unduckBgm(ms) {
      if (!S.ctx) return; var t = S.ctx.currentTime;
      S.duck.gain.cancelScheduledValues(t); S.duck.gain.setTargetAtTime(1, t, (ms || 600) / 3000);
    }

    // ---- warning loop (jelly near the top line) -----------------------------------------------------
    function warningStart() { if (!S.warn) S.warn = play('warning', { loop: true, pitchVar: 0, force: true }); }
    function warningStop() { if (S.warn) { S.warn.stop(); S.warn = null; } }

    // ---- mute / volume (persisted) ------------------------------------------------------------------
    /** setMuted(true|false, kind = 'all' | 'sfx' | 'bgm') */
    function setMuted(m, kind) { cfg.muted[kind || 'all'] = !!m; save(); applyGains(); }
    function isMuted(kind) { return !!cfg.muted[kind || 'all']; }
    function toggleMuted(kind) { setMuted(!isMuted(kind), kind); return isMuted(kind); }
    function setVolume(kind, v) { cfg.vol[kind] = Math.max(0, Math.min(1, v)); save(); applyGains(); }
    function getVolume(kind) { return cfg.vol[kind]; }

    // ---- ads / tab hidden ---------------------------------------------------------------------------
    var suspendTimer = 0;
    function syncSuspend() {
      if (!S.ctx) return;
      clearTimeout(suspendTimer);
      if (silent()) {
        applyGains(false, 0.05);                                        // ~150 ms fade to 0
        suspendTimer = setTimeout(function () { if (silent() && S.ctx.state === 'running') S.ctx.suspend(); }, 200);
      } else if (S.unlocked) {
        var go = function () {
          S.ctx.resume();
          S.master.gain.cancelScheduledValues(S.ctx.currentTime);
          S.master.gain.setValueAtTime(0, S.ctx.currentTime);
          applyGains(false, 0.13);                                     // ~400 ms fade-in
        };
        suspendTimer = setTimeout(go, 200);                            // wait 200 ms after the ad ends
      }
    }
    /**
     * Platform mute (CrazyGames SDK settings.muteAudio). Takes priority over the in-game toggles:
     * effective mute = platformMuted || user toggle. While true nothing plays, and resumeAll() / unlock()
     * will NOT turn sound back on. Call with the SDK value at start and on every settings change.
     */
    function setPlatformMuted(m) { S.platformMuted = !!m; syncSuspend(); }
    function isPlatformMuted() { return S.platformMuted; }
    /**
     * Optional: wire the CrazyGames SDK v3. Safe to call when the SDK is missing or not initialised yet.
     *   audio.hookCrazyGamesSdk();                    // after await window.CrazyGames.SDK.init()
     * Reads SDK.game.settings.muteAudio and subscribes with SDK.game.addSettingsChangeListener.
     */
    function hookCrazyGamesSdk(sdk) {
      try {
        sdk = sdk || (typeof window !== 'undefined' && window.CrazyGames && window.CrazyGames.SDK);
        var game = sdk && sdk.game; if (!game) return false;
        if (game.settings) setPlatformMuted(!!game.settings.muteAudio);
        if (game.addSettingsChangeListener) game.addSettingsChangeListener(function (s) { setPlatformMuted(!!(s && s.muteAudio)); });
        return true;
      } catch (e) { return false; }
    }
    /** Ad started: silence + suspend EVERYTHING (BGM, SFX, warning loop). Call on SDK adStarted. */
    function pauseAll() { S.adPaused = true; syncSuspend(); }
    /** Ad finished OR errored: restore. Call on adFinished AND adError. Idempotent. */
    function resumeAll() { S.adPaused = false; syncSuspend(); }

    // ---- event hooks (names used in SOUND_SPEC.md) --------------------------------------------------
    var ev = {
      onTitleShow: function () { return play('whoosh', { volume: 0.5 }); },
      onGameStart: function () { return play('whoosh'); },
      onTouch: function () { return play('touch'); },                       // pointerdown / aim start
      onSpawn: function () { return play('spawn'); },                       // next jelly appears
      onDrop: function () { return play('drop', { delay: 60 }); },          // release (anim: 60 ms wind-up)
      onLand: function (intensity) { return play('drop', { volume: 0.3 + 0.7 * Math.max(0, Math.min(1, intensity === undefined ? 1 : intensity)), rate: 0.9 }); },
      onMerge: function (tier, combo) { return playMerge(tier, combo); },
      onLevelUp: function () { return play('levelup'); },                  // new highest tier reached
      onExplodeSpawn: function () { return play('spawn', { rate: 1.5 }); },
      onExplodeCharge: function () { return play('explode_charge', { pitchVar: 0 }); },
      onExplode: function () { return play('explode', { pitchVar: 0.03 }); },
      onExplodeHit: function () { return play('explode_hit'); },
      onButton: function () { return play('button'); },
      onToggleSound: function () { return play('button', { rate: 1.2, force: true }); },
      onReward: function () { return play('reward', { pitchVar: 0.02 }); },  // prep-screen reward
      onCoin: function (i) { return playCoin(i); },
      onReviveOrSwap: function () { return play('whoosh', { rate: 1.4 }); },
      onGameOver: function () { warningStop(); duckBgm(0.25, 150); return play('gameover', { pitchVar: 0 }); },
      onGameOverPop: function () { return play('merge_1', { volume: 0.4, rate: 1 + Math.random() * 0.3 }); },
      onScoreTick: function () { return play('tick'); },
      onPanelShow: function () { return play('whoosh', { rate: 1.2, volume: 0.6 }); },
      onNewRecord: function () { duckBgm(0.25, 150); return play('newrecord', { pitchVar: 0 }); },
      onDangerTick: function () { return play('tick', { rate: 0.8, volume: 1.1 }); },
      onDangerClear: function () { return play('touch', { rate: 1.25, volume: 0.7 }); },
      nearTopWarningStart: warningStart,
      nearTopWarningStop: warningStop,
      onRoundStart: function () { unduckBgm(600); resetCombo(); if (S.aimTimer) { clearTimeout(S.aimTimer); S.aimTimer = null; } }
    };


    // ---- animation event map: names = /workspace/jelly-tower/anim/anim-config.json "events" ----------
    // onEvent(name, opts)   opts: {combo, intensity, index, noDelay}.  sound_cue_ms from the anim config is applied
    // as 'delay' (drop 60, explosion_boom_text 120, coin_pickup 520) unless opts.noDelay is true.
    var MAP = {
      title_show:        function () { return play('whoosh', { volume: 0.5 }); },
      game_start:        function () { return play('whoosh'); },
      spawn:             function () { return play('spawn'); },
      drop:              function (x) { return play('drop', { delay: x.noDelay ? 0 : 60 }); },
      land:              function (x) { return ev.onLand(x.intensity); },
      merge_combo:       function (x) { var c = Math.max(1, x.combo | 0 || 1); return play('combo', { rate: rate2(STEPS[Math.min(c - 1, STEPS.length - 1)]), volume: Math.min(1, 0.6 + 0.08 * c) }); },
      explosion_spawn:   function () { return play('spawn', { rate: 1.5 }); },
      explosion_charge:  function () { return ev.onExplodeCharge(); },
      explosion_burst:   function () { return ev.onExplode(); },
      explosion_boom_text: function () { return null; },            // optional stinger: intentionally silent (burst already covers it)
      explosion_hit:     function () { return ev.onExplodeHit(); },
      danger_warn:       function () { warningStart(); return null; },
      danger_tick:       function () { return ev.onDangerTick(); },
      danger_clear:      function () { warningStop(); return ev.onDangerClear(); },
      game_over:         function () { return ev.onGameOver(); },
      game_over_pop:     function () { return ev.onGameOverPop(); },
      panel_show:        function () { return ev.onPanelShow(); },
      score_tick:        function () { return ev.onScoreTick(); },
      new_highscore:     function () { return ev.onNewRecord(); },
      button_press:      function () { return ev.onButton(); },
      toggle_sound:      function () { return ev.onToggleSound(); },
      reward_grant:      function () { return ev.onReward(); },
      coin_pickup:       function (x) { return play('coin', { rate: rate2(STEPS[Math.min(x.index | 0, 5)]), delay: x.noDelay ? 0 : 520 }); },
      continue_revive:   function () { return play('levelup', { volume: 0.8 }); },
      next_swap:         function () { return ev.onReviveOrSwap(); },
      ad_pause:          function () { pauseAll(); return null; },
      ad_resume:         function () { resumeAll(); return null; },
      ad_error:          function () { resumeAll(); return null; },  // MUST restore audio as well
      // extras that the anim list has no event for
      touch:             function () { return ev.onTouch(); },       // pointerdown / aim start
      levelup:           function () { return ev.onLevelUp(); },     // new highest jelly tier reached
      round_start:       function () { ev.onRoundStart(); return null; },
      merge_max_clear:   function (x) {                               // two tier8 vanish (+500), anim 800 ms
        var t = wall(); S.maxClearAt = t;
        if (S.t8 && t - S.t8.at < 60) { S.t8.h && S.t8.h.stop(); }   // fired in the same frame as merge_t8: keep only this one
        playMerge(8, x.combo);
        play('reward', { delay: 120, pitchVar: 0 });
        return play('coin', { delay: 420, rate: 1.335, volume: 0.6, pitchVar: 0 });
      }
    };
    // bomb aim: soft tick loop from 80 ms after phase 'start' until phase 'end' (anim info.phase)
    function stopBombAim() { if (S.aimTimer) { clearTimeout(S.aimTimer); S.aimTimer = null; } }
    MAP.bomb_aim = function (x) {
      var ph = x.phase || (x.info && x.info.phase) || 'start';
      stopBombAim();
      if (ph === 'end') return null;
      var n = 0;
      S.aimTimer = setTimeout(function tick() {
        play('tick', { volume: 0.45, rate: n % 2 ? 1.0 : 1.12, pitchVar: 0 }); n++;
        S.aimTimer = setTimeout(tick, 260);
      }, 80);
      return null;
    };
    MAP.bomb_carryover   = function () { return play('coin', { rate: 0.89 }); };                       // 300 ms badge
    MAP.prerun_offer_show = function () { play('whoosh', { rate: 1.3, volume: 0.55 }); return play('coin', { delay: 140, rate: 1.12, volume: 0.7 }); };  // 250 ms
    MAP.hs_crown_land    = function () { play('drop', { rate: 1.35, volume: 0.8 }); return play('coin', { delay: 30, rate: 0.75, volume: 0.65, pitchVar: 0 }); };  // 260 ms
    MAP.hs_ribbon        = function () { return play('whoosh', { rate: 1.45, volume: 0.45 }); };       // 260 ms
    MAP.hs_star          = function (x) {                                                             // 420 ms, 5-7x at 80 ms
      var t = wall(), i = (x.index !== undefined) ? x.index | 0 : ((t - (S.starAt || -1e9) < 300) ? (S.starI | 0) + 1 : 0);
      S.starAt = t; S.starI = i;
      return play('coin', { rate: rate2(STEPS[Math.min(i, STEPS.length - 1)]) * 1.19, volume: 0.45, pitchVar: 0 });
    };
    MAP.hs_confetti      = function () { play('spawn', { delay: 300, rate: 1.6, volume: 0.5 }); return play('spawn', { delay: 400, rate: 1.8, volume: 0.45, force: true }); };  // 600 ms, bursts at 300/400
    MAP.go_button_pop    = function () { return play('button', { rate: 1.15, volume: 0.55 }); };       // 200 ms
    MAP.button_denied    = function () { return play('button', { rate: 0.7, volume: 0.45, pitchVar: 0 }); };   // tap on a disabled button (bomb 0 = _off)
    // purchased bomb (v7): jellies inside the radius are DESTROYED. x.cleared = jellies removed.
    // Boom first, then one bomb_pop per destroyed jelly (pitch steps DOWN, opposite of merge), then a small reward.
    // If the game fires bomb_jelly_pop per jelly itself (x.i = index), pass x.perJelly = true here so pops aren't doubled.
    MAP.bomb_detonate    = function (x) {
      stopBombAim(); duckBgm(0.35, 80);
      play('explode', { rate: 0.85, pitchVar: 0, force: true });
      play('explode_hit', { delay: 40, rate: 0.9, force: true });
      var n = x.withPops ? Math.min(6, x.cleared | 0) : 0;   // default: per-jelly pops come from bomb_destroy
      for (var i = 0; i < n; i++) play('bomb_pop', { delay: 70 + i * 45, rate: rate2(-STEPS[Math.min(i, 4)] / 2), volume: 0.9 - i * 0.05, force: true });
      setTimeout(function () { unduckBgm(500); }, 700);
      var c = Math.min(10, x.cleared | 0);
      return c > 0 ? play('reward', { delay: 140 + c * 45, volume: 0.5, pitchVar: 0 }) : null;
    };
    MAP.bomb_jelly_pop   = function (x) {                                 // optional: one call per destroyed jelly, synced to 청2's pop effect
      var i = (x.i !== undefined ? x.i : x.index) | 0; return play('bomb_pop', { rate: rate2(-STEPS[Math.min(i, 4)] / 2), volume: Math.max(0.6, 0.9 - i * 0.05) });
    };
    // ---- v7 coin quest ----
    MAP.quest_start      = function () { return play('spawn', { rate: 1.2, volume: 0.6 }); };            // badge appears on the target jelly
    MAP.quest_turn_tick  = function (x) {                                   // x.left = turns left AFTER this drop. Sound only at 2 and 1
      var l = x.left | 0;
      if (l === 2) return play('quest_tick', { pitchVar: 0 });
      if (l === 1) return play('quest_tick_last', { pitchVar: 0 });
      return null;
    };
    MAP.quest_success    = function (x) {                                   // x.coins = coins paid (coin flyover pings scale with it)
      duckBgm(0.5, 60); setTimeout(function () { unduckBgm(400); }, 650);
      return play('quest_coin', { delay: 60, pitchVar: 0.02, force: true });
    };
    MAP.bomb_destroy     = MAP.bomb_jelly_pop;                            // 청2 name: one per destroyed jelly, x.i = order from blast centre
    MAP.quest_tick       = MAP.quest_turn_tick;                           // 청2 name: every turn decrement, x.left
    MAP.quest_last_turn  = function () { return null; };                  // 600 ms pulse is visual only (the tick already marks each turn)
    MAP.remove_denied    = function () { return play('remove_denied', { pitchVar: 0.03 }); };
    MAP.quest_fail       = function () { return play('quest_fail', { pitchVar: 0 }); };
    // ---- v7 remove item ----
    MAP.remove_mode_on   = function () { return play('button', { rate: 1.1, volume: 0.7 }); };          // item button tapped, select mode
    MAP.remove_select    = function () { return play('remove_select'); };                                // target jelly highlighted
    MAP.remove_cancel    = function () { return play('whoosh', { rate: 1.3, volume: 0.5 }); };
    MAP.remove_poof      = function () { return play('remove_poof', { pitchVar: 0.05 }); };              // jelly vanishes
    MAP.go_hint_show     = function () { return play('tick', { rate: 1.25, volume: 0.35, pitchVar: 0 }); };   // 220 ms, one-more-run hint line
    MAP.badge_pop        = function () { return play('spawn', { rate: 1.3, volume: 0.65 }); };         // 250 ms
    for (var _t = 1; _t <= 8; _t++) (function (t) {
      MAP['merge_t' + t] = function (x) {
        if (t === 8) {
          var now = wall();
          if (S.maxClearAt && now - S.maxClearAt < 60) return null;   // merge_max_clear already covers this frame
          var h = playMerge(8, x.combo); S.t8 = { at: now, h: h }; return h;
        }
        return playMerge(t, x.combo);
      };
    })(_t);
    function onEvent(name, opts) {
      var f = MAP[name]; if (!f) { if (typeof console !== 'undefined') console.warn('[audio] unknown event', name); return null; }
      return f(opts || {});
    }

    var api = {
      create: create, onEvent: onEvent, EVENTS: Object.keys(MAP), STEPS: STEPS, SFX_FILES: SFX_FILES,
      preloadSfx: preloadSfx, loadBgm: loadBgm, unlock: unlock, attachUnlock: attachUnlock,
      play: play, playMerge: playMerge, playCoin: playCoin, resetCombo: resetCombo,
      startBgm: startBgm, stopBgm: stopBgm, duckBgm: duckBgm, unduckBgm: unduckBgm,
      warningStart: warningStart, warningStop: warningStop, stopBombAim: stopBombAim,
      setMuted: setMuted, isMuted: isMuted, toggleMuted: toggleMuted, setVolume: setVolume, getVolume: getVolume,
      pauseAll: pauseAll, resumeAll: resumeAll,
      setPlatformMuted: setPlatformMuted, isPlatformMuted: isPlatformMuted, hookCrazyGamesSdk: hookCrazyGamesSdk,
      isSilenced: function () { return silent() || cfg.muted.all; },
      isUnlocked: function () { return S.unlocked; },
      stats: function () { return { ext: pickExt(), sfxBytes: S.bytes.sfx, bgmBytes: S.bytes.bgm, voices: S.voices.length, state: S.ctx && S.ctx.state }; },
      events: ev
    };
    return api;
  }
  return { create: create };
});
