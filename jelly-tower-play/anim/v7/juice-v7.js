/*!
 * juice-v7.js — 젤리 타워 머지 v7 연출 추가분 (청2, 오리지널 코드, 제3자 코드 없음)
 * 폭탄 소멸(bomb_destroy), 코인 퀘스트 배지(quest_start/tick/last_turn/success/fail),
 * 제거 아이템(remove_select/cancel/denied/poof).
 * 기존 anim/juice.js 의 fx 를 확장만 한다(기존 파일 수정 없음). 소리/볼륨 코드 없음.
 * 사용:
 *   <script src="anim/juice.js"><\/script><script src="anim/anim-config.js"><\/script>
 *   <script src="anim/v7/anim-v7-config.js"><\/script><script src="anim/v7/juice-v7.js"><\/script>
 *   var fx = Juice.createFX(ANIM_CONFIG, {...});
 *   JuiceV7.install(fx, window.ANIM_V7_CONFIG);
 *   매 프레임: fx.update(dt) → … → 젤리 그리기 → fx.v7.drawJellyOverlays(ctx, view) → fx.drawWorld → fx.v7.drawFront(ctx, view)
 */
(function (root) {
  'use strict';
  var TAU = Math.PI * 2, NAVY = '#1E2A4A';
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOutBack(t, s) { s = s === undefined ? 1.70158 : s; var u = t - 1; return 1 + (s + 1) * u * u * u + s * u * u; }
  function easeOutQuad(t) { return 1 - (1 - t) * (1 - t); }
  function easeInQuad(t) { return t * t; }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInBack(t) { var s = 1.70158; return (s + 1) * t * t * t - s * t * t; }
  function easeInCubic(t) { return t * t * t; }
  var EASE = { easeOutBack: easeOutBack, easeOutQuad: easeOutQuad, easeInQuad: easeInQuad, easeOutCubic: easeOutCubic, easeInBack: easeInBack, easeInCubic: easeInCubic, linear: function (t) { return t; } };
  function easeN(name, t) { return (EASE[name] || easeOutCubic)(clamp(t, 0, 1)); }
  function hexRGB(h) { var n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function mixHex(a, b, t) { var A = hexRGB(a), B = hexRGB(b), o = '#'; for (var i = 0; i < 3; i++) o += Math.round(lerp(A[i], B[i], t)).toString(16).padStart(2, '0'); return o; }
  function rgba(h, a) { var c = hexRGB(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')'; }

  var MAXB = 12;      // 동시에 추적하는 배지 수(보통 1)
  var MAXD = 16;      // 동시에 진행하는 폭탄 소멸 젤리 수
  var MAXP = 4;       // 동시에 진행하는 제거 구름 수
  var MAXDEN = 4;     // 동시에 진행하는 거절 흔들림 수
  var MAXSEL = 2;

  function install(fx, v7) {
    if (fx.v7 && fx.v7.installed) return fx.v7;
    v7 = v7 || root.ANIM_V7_CONFIG;
    if (!v7) throw new Error('JuiceV7: ANIM_V7_CONFIG 없음');
    var cfg = fx.cfg, EF = v7.effects, COL = v7.colors, PR = v7.params;
    var ev = cfg.events;
    // v7 이벤트를 기존 events 표에 합침 → fx.emit 이 같은 방식(sound_cue_ms 지연 후 onEvent)으로 발행
    for (var en in v7.events) if (!ev[en]) ev[en] = v7.events[en];

    var V = fx.v7 = { installed: true, cfg: v7, paused: false, events: [] };
    var tierR1 = cfg.tierList[0].radius_px;

    // ------------------------------------------------------------ 고정 풀(프레임 중 할당 없음)
    var badges = [], destroys = [], poofs = [], denied = [], sels = [], order = [], i;
    for (i = 0; i < MAXB; i++) badges.push({ on: false, j: null, state: 'idle', age: 0, num: 0, from: 0, tickAge: 1e9, pulseT: 0, lastOn: false, x: 0, y: 0, r: 20, tier: 2, sc: 1, alpha: 1, grey: 0, crack: 0, fall: 0, rot: 0, split: 0, numDy: 0, numSc: 1, failAge: 0, reward: 0, shown: 0, sq: 1, inDy: 0, side: 'top' });
    for (i = 0; i < MAXD; i++) destroys.push({ on: false, j: null, delay: 0, age: -1, x: 0, y: 0, r: 18, tier: 1, burst: false, done: false, flash: 0, idx: 0, total: 0, ex0: 1, ey0: 1 });
    for (i = 0; i < MAXP; i++) poofs.push({ on: false, j: null, age: 0, x: 0, y: 0, r: 18, tier: 1, seed: 0, burst: false, doneCb: null });
    for (i = 0; i < MAXDEN; i++) denied.push({ on: false, j: null, age: 0, jx0: 0 });
    for (i = 0; i < MAXSEL; i++) sels.push({ on: false, j: null, age: 0, dir: 1, k: 0, baseScale: 1, baseJy: 0, pulseT: 0, releasing: false });
    for (i = 0; i < MAXD; i++) order.push({ j: null, d: 0 });
    var bomb = { active: false, x: 0, y: 0, n: 0, shakeSum: 0, opts: null, points: 0 };
    var quest = { badge: null };
    var selCur = null;
    var stats = V.stats = { bombDestroy: 0, particlesPeak: 0 };

    function q7() { return v7.quality[fx.quality] || v7.quality.high; }
    function tierColors(t) { var T = cfg.tierList[clamp(t | 0, 1, cfg.tierList.length) - 1]; return T.colors; }
    function font() { return fx.fontFamily || '"Jua","Fredoka","Apple SD Gothic Neo","Noto Sans KR",system-ui,sans-serif'; }
    function findBadge(j) { for (var k = 0; k < MAXB; k++) if (badges[k].on && badges[k].j === j) return badges[k]; return null; }
    function freeBadge() { for (var k = 0; k < MAXB; k++) if (!badges[k].on) return badges[k]; return null; }
    function activeQuestBadge() { var b = quest.badge; return b && b.on && (b.state === 'in' || b.state === 'idle') ? b : null; }
    function isQuestJelly(j) { var b = findBadge(j); return !!(b && (b.state === 'in' || b.state === 'idle')); }

    // ------------------------------------------------------------ 폭탄 소멸
    var BD = EF.bomb_destroy;
    function destroyJelly(d) {
      var j = d.j, C = tierColors(d.tier), Q = q7(), SH = BD.shards, DU = BD.dust;
      var out = d.x < bomb.x ? Math.PI : 0; // 중심 바깥쪽으로 조금 치우친 분사
      var baseAng = Math.atan2(d.y - bomb.y, d.x - bomb.x) * 180 / Math.PI;
      fx.burst({ x: d.x, y: d.y, count: SH.count, mult: fx.q.particle_mult * Q.shard_mult, speed: [SH.speed_px_s[0] * (0.8 + d.r / 60), SH.speed_px_s[1] * (0.8 + d.r / 60)], life: SH.life_ms,
        size: [SH.size_r[0] * d.r, SH.size_r[1] * d.r], colors: SH.use_tier_light ? [C.base, C.base, C.light, C.dark] : [C.base], shapes: SH.shapes, asp: SH.aspect, spin: SH.spin_deg_s, grav: SH.gravity_px_s2, drag: SH.drag,
        angle: [baseAng - 150, baseAng + 150] });
      fx.burst({ x: d.x, y: d.y + d.r * 0.2, count: DU.count, mult: fx.q.particle_mult * Q.dust_mult, speed: DU.speed_px_s, life: DU.life_ms, size: [DU.size_r[0] * d.r, DU.size_r[1] * d.r], colors: [DU.color], shapes: [DU.shape], a0: DU.alpha, drag: DU.drag });
      if (fx.q.ring) fx.ring({ x: d.x, y: d.y, r0: d.r * 0.6, r1: d.r * BD.ring.radius_to_mult, w0: BD.ring.width_px, w1: 0, a0: 0.9, a1: 0, dur: BD.ring.ms, ease: 'easeOutCubic', color: BD.ring.color });
      j.scale = 0;
      void out;
    }
    function startDestroy(d) {
      var j = d.j, o = bomb.opts || {};
      d.age = 0; d.x = j.x; d.y = j.y; d.ex0 = j.ex || 1; d.ey0 = j.ey || 1;
      j.v7Destroying = true; fx.clearing.push(j);
      if (o.onDestroyStart) o.onDestroyStart(j);
      // 폭탄으로 터진 퀘스트 젤리 = 퀘스트 실패(배지는 젤리가 부서지는 동안 떨어짐)
      var b = findBadge(j); if (b && (b.state === 'in' || b.state === 'idle')) failBadge(b, 'bomb');
      fx.emit('bomb_destroy', { i: d.idx, index: d.idx, total: d.total, tier: d.tier, dist: Math.round(Math.hypot(d.x - bomb.x, d.y - bomb.y)), points: PR.bomb.points_each });
      stats.bombDestroy++;
    }
    function updateDestroy(d, g) {
      if (!d.on) return;
      var j = d.j;
      if (d.age < 0) { d.delay -= g; if (d.delay > 0) return; d.age = -d.delay; startDestroy(d); } else d.age += g;
      var a = d.age, F = BD.flash, S = BD.squash;
      if (!d.burst) { d.x = j.x; d.y = j.y; }
      // 플래시: 0~flash.ms 동안 따뜻한 색으로 덮였다가 스쿼시 동안 빠짐
      if (a < F.ms) { var fk = a / F.ms; d.flash = F.alpha * (fk < 0.35 ? fk / 0.35 : 1); j.scale = lerp(1, F.scale_to, easeOutQuad(fk)); j.ex = d.ex0; j.ey = d.ey0; j.glow = F.jelly_glow * fk; }
      else if (a < BD.burst.at_ms) {
        var sk = clamp((a - S.start_ms) / S.ms, 0, 1), se = easeN(S.ease, sk);
        d.flash = F.alpha * (1 - clamp((a - F.ms) / ((F.fade_by_ms || BD.burst.at_ms) - F.ms), 0, 1));
        j.ex = lerp(d.ex0, S.ex, se); j.ey = lerp(d.ey0, S.ey, se); j.scale = lerp(F.scale_to, 1.04, sk); j.glow = F.jelly_glow * (1 - sk * 0.6);
      } else {
        var BU = BD.burst;
        if (!d.burst) { d.burst = true; destroyJelly(d); shakeForJelly(); }
        // 터진 자리에 티어 색 팝(납작한 젤리가 터지며 잠깐 퍼지는 원) — 조각이 날아가는 시작점
        var pk = clamp((a - BU.at_ms) / (BU.pop_ms || 50), 0, 1); d.pop = pk < 1 ? (BU.pop_alpha || 0) * (1 - pk) : 0; d.popK = pk;
        j.scale = 0; j.glow = 0; d.flash = 0;
      }
      if (a >= BD.duration_ms && !d.done) {
        d.done = true; d.on = false; j.scale = 0; j.ex = j.ey = 1; j.glow = 0; j.v7Destroying = false;
        var k = fx.clearing.indexOf(j); if (k >= 0) fx.clearing.splice(k, 1);
        bomb.n--; if (bomb.n <= 0) bomb.active = false;
        var o = bomb.opts || {}; if (o.onDestroyDone) o.onDestroyDone(j);
      }
    }
    function shakeForJelly() {
      var Q = q7(); if (!Q.shake || fx.q.shake_mult <= 0) return;
      var S = BD.shake; bomb.shakeSum = Math.min(S.cap_px, bomb.shakeSum + (bomb.shakeSum === 0 ? S.amp_px : S.per_jelly_add_px));
      fx.shake.kick(bomb.shakeSum, S.duration_ms, S.freq_hz);
    }
    function byDist(a, b) { return a.d - b.d; }
    /**
     * 폭탄 반경 안 젤리 소멸 연출. list = 반경 안 젤리 배열(7단·킹·폭탄은 여기서 걸러 냄).
     * opts: { x, y (폭발 중심, 필수 권장), radius(기본 params.bomb.radius_px), maxTier(기본 6), maxCount(기본 10),
     *         pointsEach(기본 20) 또는 totalPoints, scorePopup(true/false), onDestroyStart(j), onDestroyDone(j), hitStop(기본 true) }
     * 반환: 소멸 연출을 시작한 젤리 수. 소멸 대상이 아닌 젤리는 호출 측이 기존 밀기 연출을 적용.
     */
    fx.bombDestroy = function (list, opts) {
      opts = opts || {}; var o = bomb.opts = opts;
      var cx = opts.x, cy = opts.y;
      if (cx === undefined) { cx = 0; cy = 0; var m = 0; for (i = 0; list && i < list.length; i++) { cx += list[i].x; cy += list[i].y; m++; } if (m) { cx /= m; cy /= m; } }
      bomb.x = cx; bomb.y = cy; bomb.shakeSum = 0;
      var R = opts.radius === undefined ? PR.bomb.radius_px : opts.radius, mt = opts.maxTier === undefined ? PR.bomb.destroy_max_tier : opts.maxTier;
      var cap = Math.min(opts.maxCount === undefined ? PR.bomb.max_destroy : opts.maxCount, MAXD), n = 0;
      for (i = 0; list && i < list.length && n < MAXD; i++) {
        var j = list[i]; if (!j || typeof j.tier !== 'number' || j.explosive || j.playerBomb || j.v7Destroying) continue;
        if (j.tier > mt) continue;
        var dd = Math.hypot(j.x - cx, j.y - cy); if (opts.radius !== undefined && dd > R + (opts.slack || 0) && !opts.preFiltered) continue;
        order[n].j = j; order[n].d = dd; n++;
      }
      for (i = n; i < MAXD; i++) { order[i].j = null; order[i].d = 0; }
      var sub = order.slice(0, n).sort(byDist);   // 호출 때만 정렬(프레임 중 아님)
      n = Math.min(n, cap);
      if (!n) { bomb.opts = null; return 0; }
      var each = opts.pointsEach === undefined ? PR.bomb.points_each : opts.pointsEach;
      bomb.points = opts.totalPoints === undefined ? each * n : opts.totalPoints;
      if (opts.hitStop !== false && BD.hit_stop_ms > 0 && fx.q.hit_stop) fx.clock.hitStop(BD.hit_stop_ms);
      if (BD.center_flash.ms > 0) fx.flash(cx, cy, R * BD.center_flash.radius_mult, BD.center_flash.alpha, BD.center_flash.ms);
      var slot, used = 0;
      for (i = 0; i < n; i++) {
        slot = null; for (var s = 0; s < MAXD; s++) if (!destroys[s].on) { slot = destroys[s]; break; }
        if (!slot) break;
        var jj = sub[i].j;
        slot.on = true; slot.j = jj; slot.delay = used * BD.stagger_ms; slot.age = -1; slot.burst = false; slot.done = false; slot.flash = 0;
        slot.r = jj.r || cfg.tierList[jj.tier - 1].radius_px; slot.tier = jj.tier; slot.idx = used; slot.total = n; slot.x = jj.x; slot.y = jj.y;
        used++;
      }
      bomb.n += used; bomb.active = true;
      // 점수: 합친 '+N' 하나(기본) 또는 젤리별 '+20'(popups_max 제한)
      var SP = BD.score_popup;
      if (opts.scorePopup !== false && bomb.points > 0) {
        if ((opts.scoreMode || SP.mode) === 'per_jelly') {
          var lim = Math.min(used, fx.q.popups_max);
          for (i = 0; i < lim; i++) fx.popup('+' + each, sub[i].j.x, sub[i].j.y - (sub[i].j.r || 20) * 0.6, SP.per_jelly_font_px, SP.color, { dur: SP.per_jelly_duration_ms + i * BD.stagger_ms, rise: SP.per_jelly_rise_px, peak: 1.1, scaleMs: 70 });
        } else fx.popup('+' + bomb.points, cx, cy + SP.offset_y_px, SP.font_px, SP.color, { dur: SP.duration_ms, rise: SP.rise_px, peak: SP.peak, scaleMs: 160 });
      }
      return used;
    };
    /** 반경 안 젤리를 소멸/밀기로 나눌 때 쓰는 헬퍼. out = {destroy:[], push:[]} (호출 측 배열 재사용) */
    fx.v7SplitBombTargets = function (x, y, jellies, out, radius) {
      var R = radius === undefined ? PR.bomb.radius_px : radius, mt = PR.bomb.destroy_max_tier;
      out = out || { destroy: [], push: [] }; out.destroy.length = 0; out.push.length = 0;
      for (var k = 0; jellies && k < jellies.length; k++) {
        var j = jellies[k]; if (!j || typeof j.tier !== 'number') continue;
        if (Math.hypot(j.x - x, j.y - y) > R) continue;
        if (j.tier <= mt && !j.explosive && !j.playerBomb && out.destroy.length < PR.bomb.max_destroy) out.destroy.push(j); else out.push.push(j);
      }
      return out;
    };

    // ------------------------------------------------------------ 퀘스트 배지
    var QB = EF.quest_badge, QS = EF.quest_start, QT = EF.quest_tick, QL = EF.quest_last_turn, QU = EF.quest_success, QF = EF.quest_fail;
    // 청1 quest_place.py 규칙: 젤리 위(실루엣 윗변과 5px 겹침) → 오른쪽 → 왼쪽 → 아래 테두리. 다른 젤리와 가장 덜 겹치는 자리.
    var TOP7 = QB.silhouette_top_px || { '2': 28, '3': 39, '4': 58.5, '5': 67 };
    var PLACE = QB.place_order || ['top', 'right', 'left', 'low_right', 'low_left'];
    function badgeSize(b, out) {
      var coin = QB.show_coin_reward !== false && b.reward > 0;
      out[0] = coin ? 64 : 42; out[1] = 37;   // 아틀라스 logical 크기(투명 여백 4 포함)
    }
    var _bs = [64, 37];
    // Lower fallback: the badge's top edge sits this many radii below the jelly centre
    // so it clears the mouth. src/tuning.js quest.questBadgeLowerOffsetR is the source.
    function lowerOffsetR() {
      var q = fx.tune && fx.tune.quest;
      var v = q && q.questBadgeLowerOffsetR;
      return typeof v === 'number' ? v : (typeof QB.lower_offset_r === 'number' ? QB.lower_offset_r : 0.8);
    }
    function badgePos(b) {
      var j = b.j, tier = String(j.tier || b.tier || 2);
      b.r = j.r || cfg.tierList[(j.tier || 2) - 1].radius_px;
      badgeSize(b, _bs);
      var bw = _bs[0] - 8, bh = _bs[1] - 8, top = TOP7[tier] || b.r;
      var x = j.x, y = j.y, cx = QB.clamp_x || [25, 335];
      var best = null, bestC = 1e18, others = V.board;
      for (var q = 0; q < PLACE.length; q++) {
        var sd = PLACE[q], px, py;
        var lowTop = y + b.r * lowerOffsetR();
        if (sd === 'top') { px = x; py = y - top - bh / 2 + (QB.overlap_top_px || 5); }
        else if (sd === 'right') { px = x + b.r + bw / 2 - 5; py = y - b.r * 0.45; }
        else if (sd === 'left') { px = x - b.r - bw / 2 + 5; py = y - b.r * 0.45; }
        else if (sd === 'low_right') { px = x + b.r * 0.55; py = lowTop + bh / 2; }
        else { px = x - b.r * 0.55; py = lowTop + bh / 2; }
        if ((px - bw / 2 < cx[0] || px + bw / 2 > cx[1]) && PLACE.length > 1 && others) continue;
        var cost = sd.indexOf('low') === 0 ? 60 : 0;
        if (others) for (var o = 0; o < others.length; o++) {
          var oj = others[o]; if (!oj || oj === j || (oj.scale !== undefined && oj.scale <= 0) || oj.removed) continue;
          var orr = oj.r || cfg.tierList[(oj.tier || 1) - 1].radius_px;
          var ox = bw / 2 + orr - Math.abs(px - oj.x), oy = bh / 2 + orr - Math.abs(py - oj.y);
          if (ox > 0 && oy > 0) cost += ox * oy;
        }
        if (cost < bestC - 1e-6) { bestC = cost; best = sd; b.x = px; b.y = py; }
        if (!others) break;
      }
      if (best === null) { b.x = x; b.y = y - top - bh / 2 + 5; best = 'top'; }
      b.x = Math.max(cx[0] + bw / 2, Math.min(cx[1] - bw / 2, b.x));
      b.side = best;
    }
    /** 배지 자리 계산에 쓰는 판 위 젤리 목록(참조만 저장). 안 주면 'top' 자리 고정 */
    V.setBoard = function (jellies) { V.board = jellies || null; };
    function startBadge(j, turns) {
      var b = findBadge(j) || freeBadge(); if (!b) return null;
      b.on = true; b.j = j; b.state = 'in'; b.age = 0; b.num = turns; b.from = turns; b.tickAge = 1e9; b.pulseT = 0; b.lastOn = false;
      b.tier = j.tier || 2; b.reward = (PR.quest.coins_by_tier && PR.quest.coins_by_tier[String(b.tier)]) || 0; b.shown = turns; b.sq = 1; b.inDy = QS.pop.drop_from_px || 0; b.sc = QS.pop.scale_from; b.alpha = 1; b.grey = 0; b.crack = 0; b.fall = 0; b.rot = 0; b.split = 0; b.numDy = 0; b.numSc = 1; b.failAge = 0; b.puffed = false;
      badgePos(b); quest.badge = b;
      var Q = q7();
      fx.burst({ x: b.x, y: b.y, count: QS.sparkle.count, mult: fx.q.particle_mult * Q.badge_sparkle_mult, speed: QS.sparkle.speed_px_s, life: QS.sparkle.life_ms, size: QS.sparkle.size_px, colors: QS.sparkle.colors, shapes: ['star'], spin: 180 });
      if (j.wob && j.wob.kick) j.wob.kick(QS.jelly_nudge.wobble_energy);
      fx.emit('quest_start', { tier: b.tier, turns: turns });
      return b;
    }
    /** 퀘스트 시작: 대상 젤리에 턴 배지 팝(400ms). turns 생략 시 params.quest.turns_by_tier[tier] */
    fx.questStart = function (jellyRef, turns) {
      if (!jellyRef) return null;
      if (turns === undefined) turns = PR.quest.turns_by_tier[String(jellyRef.tier)] || 6;
      var prev = activeQuestBadge(); if (prev && prev.j !== jellyRef) failBadge(prev, 'reset');
      return startBadge(jellyRef, turns);
    };
    function setLast(b, on, left) {
      if (on && !b.lastOn) { b.lastOn = true; b.pulseT = 0; fx.emit('quest_last_turn', { left: left }); }
      else if (!on && b.lastOn) b.lastOn = false;
    }
    /** 턴 1회 사용: 남은 턴 n 으로 배지 숫자 갱신(150ms 드롭/바운스). n<=2 면 마지막 턴 펄스 시작, n<=0 이면 실패 */
    fx.questTick = function (n, jellyRef) {
      var b = jellyRef ? findBadge(jellyRef) : activeQuestBadge(); if (!b || !(b.state === 'in' || b.state === 'idle')) return;
      b.from = b.num; b.num = n; b.tickAge = 0;
      fx.emit('quest_tick', { left: n });
      if (n <= 0) { failBadge(b, 'timeout'); return; }
      setLast(b, n <= PR.quest.last_turn_threshold, n);
    };
    function failBadge(b, reason) {
      if (!b || !b.on || b.state === 'fail' || b.state === 'success') return;
      b.state = 'fail'; b.failAge = 0; b.lastOn = false;
      if (quest.badge === b) quest.badge = null;
      fx.emit('quest_fail', { reason: reason || 'timeout' });
    }
    /** 퀘스트 실패(턴 소진, 폭탄, 기타). reason: 'timeout'|'bomb'|'removed' */
    fx.questFail = function (reason, jellyRef) { var b = jellyRef ? findBadge(jellyRef) : activeQuestBadge(); failBadge(b, reason); };
    /** 퀘스트 젤리가 사라짐(판 종료 등): 연출 없이 배지 제거, 펄스 정지 */
    fx.questClear = function () { for (var k = 0; k < MAXB; k++) { badges[k].on = false; badges[k].lastOn = false; badges[k].j = null; } quest.badge = null; };
    fx.questBadge = function () { return activeQuestBadge(); };
    fx.questIsTarget = function (j) { return isQuestJelly(j); };
    /**
     * 퀘스트 성공(800ms): 배지 터짐 + 금색 링 + '+N' 팝업 → coins_fly_delay_ms 뒤 기존 fx.coins 로 HUD 까지 비행.
     * coins = 지급 코인(강도 비례 5~16), x,y 생략 시 배지/젤리 위치. tier 는 강도 계산 보조용.
     */
    fx.questSuccess = function (coins, x, y, tier) {
      var b = activeQuestBadge();
      if (x === undefined) { if (b) { badgePos(b); x = b.j.x; y = b.j.y; } else { x = 180; y = 360; } }
      var bx = b ? b.x : x, by = b ? b.y : y;
      if (tier === undefined && b) tier = b.tier;
      var rg = PR.quest.intensity_coins_range, I = clamp((coins - rg[0]) / Math.max(1, rg[1] - rg[0]), 0, 1);
      if (b) { b.state = 'success'; b.failAge = 0; b.lastOn = false; quest.badge = null; if (b.j && b.j.face && b.j.face.set) b.j.face.set('happy', QU.jelly_happy_ms); }
      var Q = q7(), SK = QU.sparkle;
      fx.ring({ x: bx, y: by, r0: QB.radius_px * 0.6, r1: QB.radius_px * QU.ring.radius_to_mult * (1 + 0.25 * I), w0: QU.ring.width_px, w1: 0, a0: 1, a1: 0, dur: QU.ring.ms, ease: 'easeOutCubic', color: QU.ring.color, force: true });
      fx.ring({ x: x, y: y, r0: 10, r1: (b ? b.r : 30) * QU.ring2.radius_to_mult * (0.8 + 0.3 * I), w0: QU.ring2.width_px, w1: 0, a0: 0.9, a1: 0, dur: QU.ring2.ms, ease: 'easeOutCubic', color: QU.ring2.color, delay: QU.ring2.delay_ms });
      fx.burst({ x: bx, y: by, count: Math.round(lerp(SK.count[0], SK.count[1], I)), mult: fx.q.particle_mult * Q.badge_sparkle_mult, speed: SK.speed_px_s, life: SK.life_ms, size: SK.size_px, colors: SK.colors, shapes: ['star'], spin: 240, drag: 2 });
      var PP = QU.popup;
      fx.popup(PP.prefix + coins, bx, by - 6, Math.round(lerp(PP.font_px[0], PP.font_px[1], I)), PP.color, { dur: PP.duration_ms, rise: PP.rise_px, peak: PP.peak, scaleMs: 150 });
      if (QU.shake_px[1] > 0 && q7().shake) fx.shake.kick(lerp(QU.shake_px[0], QU.shake_px[1], I), 160, 30);
      var nCoins = Math.round(lerp(QU.coins_visible[0], QU.coins_visible[1], I));
      fx.tw.after(QU.coins_fly_delay_ms, function () { fx.coins(x, y, Math.min(coins, nCoins)); }, true);
      fx.emit('quest_success', { coins: coins, tier: tier, intensity: I });
    };
    function updateBadge(b, g) {
      if (!b.on) return;
      if (b.j) badgePos(b);
      if (b.state === 'in') {
        b.age += g; var k = clamp(b.age / QS.duration_ms, 0, 1), P0 = QS.pop, mid = P0.mid_at || 0.6;
        if (P0.scale_mid !== undefined) {
          b.sc = k < mid ? lerp(P0.scale_from, P0.scale_mid, easeOutCubic(k / mid)) : lerp(P0.scale_mid, 1, easeOutQuad((k - mid) / (1 - mid)));
          b.inDy = -(P0.drop_from_px || 0) * (1 - easeOutCubic(k));
        } else b.sc = easeOutBack(k, P0.overshoot || 2.2);
        if (k >= 1) { b.state = 'idle'; b.sc = 1; b.inDy = 0; }
      }
      if (b.tickAge < QT.duration_ms) {
        b.tickAge += g; var t = clamp(b.tickAge / QT.duration_ms, 0, 1);
        // 숫자가 아래로 떨어졌다 제자리로 튀어오름 + 배지 펀치
        if (QT.squash_min !== undefined) {
          // 청1: 숫자 프레임 교체 + 배지 스쿼시 1→0.85→1
          b.sq = t < 0.45 ? lerp(1, QT.squash_min, easeOutQuad(t / 0.45)) : lerp(QT.squash_min, 1, easeOutBack((t - 0.45) / 0.55));
          b.shown = t < (QT.swap_at || 0.45) ? b.from : b.num;
          b.numDy = 0; b.numSc = 1;
        } else {
          b.numDy = t < 0.4 ? lerp(0, QT.drop_px, easeInQuad(t / 0.4)) : lerp(QT.drop_px, 0, easeOutBack((t - 0.4) / 0.6));
          b.numSc = t < 0.5 ? lerp(1, QT.bounce_scale, easeOutQuad(t / 0.5)) : lerp(QT.bounce_scale, 1, easeOutCubic((t - 0.5) / 0.5));
        }
        if (t >= 1) { b.numDy = 0; b.numSc = 1; b.sq = 1; b.shown = b.num; }
      }
      if (b.lastOn && (b.state === 'idle' || b.state === 'in')) b.pulseT += g;
      if (b.state === 'success') {
        b.failAge += g; var s = clamp(b.failAge / QU.badge_burst_ms, 0, 1);
        b.sc = lerp(1, QU.badge_burst_scale, easeOutQuad(s)); b.alpha = 1 - s;
        if (s >= 1) { b.on = false; b.j = null; }
      } else if (b.state === 'fail') {
        b.failAge += g; var f = b.failAge, D = QF.duration_ms;
        b.grey = clamp(f / QF.grey_ms, 0, 1);
        b.crack = clamp((f - QF.crack_at_ms) / 80, 0, 1);
        var fk = clamp((f - QF.crack_at_ms) / (D - QF.crack_at_ms), 0, 1);
        b.crack = 0;
        b.fall = QF.fall_px * easeInQuad(fk); b.rot = QF.fall_rotate_deg * Math.PI / 180 * fk; b.split = QF.split_px * fk;
        b.sc = lerp(1, QF.shrink_to, fk); b.alpha = 1 - easeInQuad(clamp((fk - 0.45) / 0.55, 0, 1));
        if (!b.puffed && f >= QF.crack_at_ms) { b.puffed = true; var PF = QF.puff; fx.burst({ x: b.x, y: b.y, count: PF.count, speed: PF.speed_px_s, life: PF.life_ms, size: PF.size_px, colors: [PF.color], shapes: ['dot'], a0: PF.alpha, drag: 2.5 }); }
        if (f >= D) { b.on = false; b.j = null; b.puffed = false; }
      }
      if (b.state === 'in' && b.age === 0) b.puffed = false;
    }

    // ------------------------------------------------------------ 제거 아이템 (실시간)
    var RS = EF.remove_select, RC = EF.remove_cancel, RD = EF.remove_denied, RP = EF.remove_poof;
    function findSel(j) { for (var k = 0; k < MAXSEL; k++) if (sels[k].on && sels[k].j === j) return sels[k]; return null; }
    function releaseSel(s, emitCancel) {
      if (!s || !s.on || s.releasing) return;
      s.releasing = true; s.dir = -1; s.relFrom = s.k;
      if (selCur === s) selCur = null;
      if (emitCancel) fx.emit('remove_cancel', { tier: s.j ? s.j.tier : 0 });
    }
    function deny(j, reason) {
      var d = null; for (var k = 0; k < MAXDEN; k++) { if (denied[k].on && denied[k].j === j) { d = denied[k]; break; } if (!denied[k].on && !d) d = denied[k]; }
      if (d) { d.on = true; d.j = j; d.age = 0; d.jx0 = 0; }
      fx.emit('remove_denied', { reason: reason, tier: j.tier });
    }
    /**
     * 제거 아이템 첫 탭. 킹(8단)·퀘스트 젤리면 remove_denied 흔들림만 하고 false 반환.
     * 다른 젤리가 선택돼 있으면 그쪽은 remove_cancel 로 원복.
     */
    fx.removeSelect = function (j) {
      if (!j) return false;
      if (PR.remove.blocked_tiers.indexOf(j.tier) >= 0 || j.tier >= 8) { deny(j, 'king'); return false; }
      if (PR.remove.blocked_quest_jelly && isQuestJelly(j)) { deny(j, 'quest'); return false; }
      if (selCur && selCur.j === j && !selCur.releasing) return true;
      if (selCur) releaseSel(selCur, true);
      var s = findSel(j);
      if (!s) { for (var k = 0; k < MAXSEL; k++) if (!sels[k].on) { s = sels[k]; break; } }
      if (!s) s = sels[0];
      if (!s.on || s.j !== j) { s.baseScale = j.scale === undefined ? 1 : j.scale; s.baseJy = j.jy || 0; s.k = 0; }
      s.on = true; s.j = j; s.dir = 1; s.releasing = false; s.pulseT = 0; selCur = s;
      fx.emit('remove_select', { tier: j.tier });
      return true;
    };
    /** 선택 취소(120ms 원복). j 생략 시 현재 선택 */
    fx.removeCancel = function (j) { var s = j ? findSel(j) : selCur; if (s && s.on && !s.releasing) releaseSel(s, true); };
    /** 제거 확정(350ms, 실시간): 예비 눌림 60ms → 구름 퍼프 + 별, 젤리 scale 0. opts: { onPoofDone(j) } */
    fx.removePoof = function (j, opts) {
      if (!j) return false;
      var s = findSel(j); if (s) { s.on = false; s.j = null; if (selCur === s) selCur = null; }
      for (var k = 0; k < MAXSEL; k++) if (sels[k].on && sels[k].releasing && sels[k].j === j) { sels[k].on = false; }
      var p = null; for (k = 0; k < MAXP; k++) if (!poofs[k].on) { p = poofs[k]; break; }
      if (!p) p = poofs[0];
      p.on = true; p.j = j; p.age = 0; p.x = j.x; p.y = j.y + (j.jy || 0); p.r = j.r || cfg.tierList[(j.tier || 1) - 1].radius_px; p.tier = j.tier || 1; p.seed = (j.x * 0.37 + j.y * 0.11) % TAU; p.burst = false;
      p.doneCb = opts && opts.onPoofDone || null; p.baseJy = j.jy || 0;
      j.v7Poof = true; if (fx.clearing.indexOf(j) < 0) fx.clearing.push(j);
      fx.emit('remove_poof', { tier: p.tier });
      return true;
    };
    fx.removeSelected = function () { return selCur && selCur.on ? selCur.j : null; };
    function updateSel(s, rd) {
      if (!s.on) return;
      var j = s.j;
      if (s.dir > 0) { s.age = Math.min(RS.duration_ms, s.age + rd); s.k = clamp(s.age / RS.duration_ms, 0, 1); s.pulseT += rd; }
      else { s.age -= rd; s.k = clamp(s.age / RC.duration_ms, 0, 1); }
      var e = s.dir > 0 ? easeOutBack(s.k) : easeOutCubic(s.k);
      j.scale = s.baseScale * lerp(1, RS.scale, e); j.jy = s.baseJy - RS.lift_px * e;
      if (s.dir < 0 && s.k <= 0) { s.on = false; j.scale = s.baseScale; j.jy = s.baseJy; s.j = null; }
    }
    function updateDenied(d, rd) {
      if (!d.on) return;
      d.age += rd; var j = d.j, k = d.age / RD.duration_ms;
      if (k >= 1) { d.on = false; j.jx = d.jx0; d.j = null; return; }
      j.jx = d.jx0 + Math.sin(k * TAU * RD.cycles) * RD.shake_px * (1 - k);
    }
    function updatePoof(p, rd) {
      if (!p.on) return;
      var j = p.j; p.age += rd; var a = p.age, A = RP.anticipation, S = RP.shrink;
      if (a < A.ms) { var k = easeN(A.ease, a / A.ms); j.ex = lerp(1, A.ex, k); j.ey = lerp(1, A.ey, k); j.scale = 1; }
      else if (a < A.ms + S.ms) {
        if (!p.burst) { p.burst = true; p.x = j.x; p.y = j.y + (j.jy || 0); var ST = RP.stars, Q = q7();
          fx.burst({ x: p.x, y: p.y, count: ST.count, mult: fx.q.particle_mult * Q.poof_mult, speed: ST.speed_px_s, life: ST.life_ms, size: ST.size_px, colors: ST.colors, shapes: ['star'], spin: 300, drag: 2.5 }); }
        var s2 = (a - A.ms) / S.ms;
        j.scale = lerp(S.from_scale, 0, clamp(easeInBack(s2), -0.2, 1));
        var rel = easeOutQuad(s2); j.ex = lerp(A.ex, 1, rel); j.ey = lerp(A.ey, 1, rel);
      } else { j.scale = 0; j.ex = j.ey = 1; }
      if (a >= RP.duration_ms) {
        p.on = false; j.scale = 0; j.v7Poof = false; j.jy = p.baseJy;
        var ci = fx.clearing.indexOf(j); if (ci >= 0) fx.clearing.splice(ci, 1);
        if (p.doneCb) p.doneCb(j); p.j = null; p.doneCb = null;
      }
    }

    // ------------------------------------------------------------ 업데이트 훅
    var baseUpdate = fx.update;
    fx.update = function (realDt) {
      var hit0 = fx.clock.hitLeft, ps0 = fx.clock.pauseScale;
      var g = baseUpdate(realDt);
      var rd = Math.min(realDt, 50), k;
      // 선택 중 게임을 시계 정지(pauseScale=0)로 멈춘 경우: 파티클/링/팝업이 멈추지 않게 실시간으로 진행.
      // (fx.adPause 로 멈춘 광고 중에는 기존대로 정지 유지)
      if (ps0 === 0 && hit0 <= 0 && !fx.adActive) {
        fx.pool.update(rd); fx.shake.update(rd);
        for (k = fx.rings.length - 1; k >= 0; k--) { var r = fx.rings[k]; r.age += rd; if (r.age - (r.delay || 0) >= r.dur) fx.rings.splice(k, 1); }
        for (k = fx.popups.length - 1; k >= 0; k--) { var pp = fx.popups[k]; pp.age += rd; if (pp.age >= pp.dur) fx.popups.splice(k, 1); }
        for (k = fx.flashes.length - 1; k >= 0; k--) { var fl = fx.flashes[k]; fl.age += rd; if (fl.age >= fl.dur) fx.flashes.splice(k, 1); }
      }
      var gd = V.paused ? rd : g;   // V.paused=true 로 두면 폭탄/퀘스트 연출도 실시간
      for (k = 0; k < MAXD; k++) if (destroys[k].on) updateDestroy(destroys[k], gd);
      for (k = 0; k < MAXB; k++) if (badges[k].on) updateBadge(badges[k], gd);
      for (k = 0; k < MAXSEL; k++) if (sels[k].on) updateSel(sels[k], rd);
      for (k = 0; k < MAXDEN; k++) if (denied[k].on) updateDenied(denied[k], rd);
      for (k = 0; k < MAXP; k++) if (poofs[k].on) updatePoof(poofs[k], rd);
      if (rmode.on) rmode.age += rd; else if (rmode.outAge >= 0) rmode.outAge += rd;
      if (bombMk.on) { bombMk.age += gd; if (bombMk.released) { bombMk.relAge += gd; if (bombMk.relAge > 400 && !bomb.active) fx.bombAimMarkersClear(); } }
      if (fx.pool.n > stats.particlesPeak) stats.particlesPeak = fx.pool.n;
      return g;
    };
    var baseReset = fx.reset;
    fx.reset = function () {
      baseReset();
      for (var k = 0; k < MAXB; k++) { badges[k].on = false; badges[k].j = null; badges[k].lastOn = false; }
      for (k = 0; k < MAXD; k++) destroys[k].on = false;
      for (k = 0; k < MAXP; k++) poofs[k].on = false;
      for (k = 0; k < MAXDEN; k++) { if (denied[k].on && denied[k].j) denied[k].j.jx = denied[k].jx0; denied[k].on = false; }
      for (k = 0; k < MAXSEL; k++) sels[k].on = false;
      quest.badge = null; selCur = null; bomb.active = false; bomb.n = 0; bomb.opts = null;
      rmode.on = false; rmode.outAge = -1; fx.bombAimMarkersClear();
    };

    // ------------------------------------------------------------ 그리기
    function setV(ctx, v) { ctx.setTransform(v.k, 0, 0, v.k, v.ox, v.oy); }
    function drawFlashOverlay(ctx, v, d) {
      if (!d.on || d.age < 0 || d.flash <= 0.01) return;
      var j = d.j, F = BD.flash;
      setV(ctx, v); ctx.translate(j.x + (j.jx || 0), j.y + (j.jy || 0));
      ctx.scale((j.scale || 1) * (j.ex || 1) * (j.wob ? j.wob.sx : 1), (j.scale || 1) * (j.ey || 1) * (j.wob ? j.wob.sy : 1));
      ctx.globalAlpha = d.flash; ctx.fillStyle = F.color; ctx.beginPath(); ctx.arc(0, 0, d.r * 0.98, 0, TAU); ctx.fill();
      ctx.globalAlpha = Math.min(1, d.flash + 0.05); ctx.strokeStyle = F.outline; ctx.lineWidth = F.outline_px; ctx.beginPath(); ctx.arc(0, 0, d.r * 0.98, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    function drawBurstPop(ctx, v, d) {
      if (!d.on || !d.burst || !(d.pop > 0.01)) return;
      var C = tierColors(d.tier), BU = BD.burst, rr = d.r * lerp(0.9, BU.pop_scale || 1.35, easeOutCubic(d.popK));
      setV(ctx, v); ctx.translate(d.x, d.y); ctx.scale(1.25, 0.8);
      ctx.globalAlpha = d.pop; ctx.fillStyle = C.light; ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.base; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    function drawSelGlow(ctx, v, s) {
      if (!s.on || s.k <= 0.01) return;
      var j = s.j, G = RS.glow, r = j.r || 20;
      var pulse = 1 + G.pulse_amp * Math.sin(s.pulseT / G.pulse_period_ms * TAU) * (s.dir > 0 ? 1 : 0);
      var rr = r * (j.scale || 1) + 5 * pulse;
      setV(ctx, v); ctx.translate(j.x + (j.jx || 0), j.y + (j.jy || 0));
      ctx.globalAlpha = G.alpha * s.k * 0.35; ctx.strokeStyle = G.color; ctx.lineWidth = G.width_px + 8; ctx.beginPath(); ctx.arc(0, 0, rr + 2, 0, TAU); ctx.stroke();
      ctx.globalAlpha = G.alpha * s.k; ctx.strokeStyle = G.outline; ctx.lineWidth = G.width_px + 3; ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke();
      ctx.strokeStyle = G.color; ctx.lineWidth = G.width_px; ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    function drawDeniedRing(ctx, v, d) {
      if (!d.on) return;
      var j = d.j, k = d.age / RD.duration_ms, r = j.r || 20;
      setV(ctx, v); ctx.translate(j.x + (j.jx || 0), j.y + (j.jy || 0));
      ctx.globalAlpha = RD.tint_alpha * (1 - k); ctx.strokeStyle = RD.tint; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, r + 5, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
    }
    /** 젤리를 그린 직후(젤리 위, 파티클 아래): 폭탄 플래시, 제거 선택 글로우, 거절 링 */
    V.drawJellyOverlays = function (ctx, v) {
      var k;
      for (k = 0; k < MAXD; k++) { drawBurstPop(ctx, v, destroys[k]); drawFlashOverlay(ctx, v, destroys[k]); }
      drawRemoveMode(ctx, v);
      for (k = 0; k < MAXDEN; k++) drawDeniedRing(ctx, v, denied[k]);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };
    // ------------------------------------------------------------ 청1 design/v7 아틀라스
    // juice.js 의 atlas 방식과 같게: 프레임 이름 → atlas_v7.json frames[name] {x,y,w,h,logical}. 없으면 코드 도형 폴백.
    V.atlas = null;
    /** atlasJson: atlas_v7.json(또는 {frames}), img: 로드된 이미지(webp/png). null 이면 해제 */
    V.setAtlas = function (atlasJson, img) { greyKey = ''; V.atlas = atlasJson && img ? { frames: atlasJson.frames || atlasJson, img: img } : null; return !!V.atlas; };
    V.hasArt = function () { return !!V.atlas; };
    function aframe(name) { var a = V.atlas; return a ? a.frames[name] || null : null; }
    // 실패 시 회색: 오프스크린에 한 번만 구워 둠(필터 미지원이면 반투명 회색 덮기 폴백). getImageData 는 file:// 에서 막힐 수 있어 쓰지 않음
    var greyC = null, greyX = null, greyKey = '';
    function greyBadge(f) {
      var key = f.x + ',' + f.y;
      if (greyC && greyKey === key) return greyC;
      if (typeof document === 'undefined') return null;
      if (!greyC) { greyC = document.createElement('canvas'); greyX = greyC.getContext('2d'); }
      if (!('filter' in greyX)) return null;
      if (greyC.width < f.w || greyC.height < f.h) { greyC.width = Math.max(greyC.width, f.w); greyC.height = Math.max(greyC.height, f.h); }
      greyX.setTransform(1, 0, 0, 1, 0, 0); greyX.clearRect(0, 0, greyC.width, greyC.height);
      greyX.filter = 'grayscale(1) brightness(0.92)';
      greyX.drawImage(V.atlas.img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
      greyX.filter = 'none'; greyKey = key;
      return greyC;
    }
    var _gb = [64, 37];
    function badgeFrameName(b, urgent, n) {
      var coin = QB.show_coin_reward !== false && b.reward > 0;
      return 'v7_quest_badge_' + (urgent ? 'urgent' : 'normal') + '_' + clamp(n | 0, 1, 15) + (coin ? '_coin' + b.reward : '');
    }
    function pillPath(ctx, w, h) { var r = h / 2, x = -w / 2, y = -h / 2; ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2); ctx.lineTo(x + r, y + h); ctx.arc(x + r, y + r, r, Math.PI / 2, Math.PI * 1.5); ctx.closePath(); }
    /** 폴백: 코드 알약(아틀라스 없을 때) */
    function drawPillFallback(ctx, b, urgent) {
      badgeSize(b, _gb); var coin = QB.show_coin_reward !== false && b.reward > 0, w = _gb[0] - 8, h = _gb[1] - 8;
      var fill = urgent ? '#FF3B52' : '#FFF6DC';
      if (b.grey > 0) fill = mixHex(fill, COL.badge_grey, b.grey);
      ctx.save(); ctx.translate(1.5, 2.5); ctx.fillStyle = rgba(NAVY, 0.3); pillPath(ctx, w, h); ctx.fill(); ctx.restore();
      if (urgent) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4.4; pillPath(ctx, w + 4, h + 4); ctx.stroke(); }
      ctx.fillStyle = NAVY; pillPath(ctx, w + (urgent ? 6 : 4.8), h + (urgent ? 6 : 4.8)); ctx.fill();
      ctx.fillStyle = fill; pillPath(ctx, w, h); ctx.fill();
      var n = b.tickAge < QT.duration_ms ? b.shown : b.num;
      ctx.fillStyle = urgent ? '#ffffff' : NAVY; ctx.font = '19px "Do Hyeon","Jua",' + font(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (coin) {
        ctx.fillText(String(n), -w / 2 + 13, 1);
        ctx.strokeStyle = '#D9CBA6'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-w / 2 + 23, -h / 2 + 5); ctx.lineTo(-w / 2 + 23, h / 2 - 5); ctx.stroke();
        ctx.fillStyle = '#FFD21F'; ctx.beginPath(); ctx.arc(-w / 2 + 31, 0, 5.5, 0, TAU); ctx.fill();
        ctx.strokeStyle = NAVY; ctx.lineWidth = 1.4; ctx.stroke();
        ctx.fillStyle = urgent ? '#ffffff' : '#B8650B'; ctx.font = '13px "Do Hyeon","Jua",' + font(); ctx.fillText(String(b.reward), -w / 2 + 44, 1);
      } else ctx.fillText(String(n), 0, 1);
    }
    function drawBadge(ctx, v, b) {
      if (!b.on || b.alpha <= 0.01) return;
      var active = b.state === 'idle' || b.state === 'in';
      var urgent = b.lastOn && (active || b.state === 'success');
      var sc = b.sc * (b.sq || 1);
      if (b.lastOn && active) {
        var ph = (b.pulseT % QL.period_ms) / QL.period_ms;          // 0→1, 한 주기 600ms
        var pu = 0.5 - 0.5 * Math.cos(ph * TAU);                     // 0→1→0 ease-in-out
        sc *= lerp(QL.scale[0], QL.scale[1], pu);
      }
      setV(ctx, v); ctx.globalAlpha = b.alpha;
      ctx.translate(b.x, b.y + b.fall + (b.inDy || 0)); ctx.scale(sc, sc);
      var n = b.tickAge < QT.duration_ms ? b.shown : b.num;
      var f = aframe(badgeFrameName(b, urgent, n));
      if (f) {
        var lw = f.logical[0], lh = f.logical[1];
        if (b.grey > 0.01) {
          var gcv = greyBadge(f);
          ctx.globalAlpha = b.alpha * (1 - b.grey); ctx.drawImage(V.atlas.img, f.x, f.y, f.w, f.h, -lw / 2, -lh / 2, lw, lh);
          if (gcv) { ctx.globalAlpha = b.alpha * b.grey; ctx.drawImage(gcv, 0, 0, f.w, f.h, -lw / 2, -lh / 2, lw, lh); }
          else { ctx.globalAlpha = b.alpha * 0.55 * b.grey; ctx.fillStyle = COL.badge_grey; pillPath(ctx, lw - 8, lh - 8); ctx.fill(); }
        } else ctx.drawImage(V.atlas.img, f.x, f.y, f.w, f.h, -lw / 2, -lh / 2, lw, lh);
      } else drawPillFallback(ctx, b, urgent);
      ctx.globalAlpha = 1;
    }
    function drawPoofCloud(ctx, v, p) {
      if (!p.on) return;
      var C = RP.cloud, a = p.age - RP.anticipation.ms; if (a <= 0) return;
      var Q = q7(), n = Math.max(3, Math.round(C.puffs * (fx.quality === 'low' ? 0.7 : fx.quality === 'medium' ? 0.85 : 1)));
      var grow = easeOutBack(clamp(a / C.grow_ms, 0, 1)), fade = 1 - easeInQuad(clamp((a - C.fade_from_ms) / (RP.duration_ms - RP.anticipation.ms - C.fade_from_ms), 0, 1));
      var spread = C.radius_mult * p.r * (0.55 + 0.45 * easeOutCubic(clamp(a / (RP.duration_ms - RP.anticipation.ms), 0, 1)));
      setV(ctx, v); ctx.translate(p.x, p.y); ctx.globalAlpha = fade;
      ctx.lineJoin = 'round';
      for (var pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        for (var k = 0; k < n; k++) {
          var ang = p.seed + k / n * TAU, wob = 0.85 + 0.15 * Math.sin(k * 2.3 + p.seed);
          var px = Math.cos(ang) * spread * wob + Math.cos(ang) * C.drift_px * grow * 0.3, py = Math.sin(ang) * spread * wob * 0.9 - a * 0.02;
          var pr = p.r * lerp(C.puff_r_mult[0], C.puff_r_mult[1], (k % 3) / 2) * grow * (0.9 + 0.1 * Math.sin(k)) + (pass === 0 ? C.outline_px : 0);
          ctx.moveTo(px + pr, py); ctx.arc(px, py, pr, 0, TAU);
        }
        var cr = p.r * 0.7 * grow + (pass === 0 ? C.outline_px : 0); ctx.moveTo(cr, 0); ctx.arc(0, 0, cr, 0, TAU);
        ctx.fillStyle = pass === 0 ? C.outline : C.color; ctx.fill();
      }
      ctx.globalAlpha = fade * 0.55; ctx.fillStyle = C.shade;
      for (k = 0; k < n; k++) { var a2 = p.seed + k / n * TAU; ctx.beginPath(); ctx.arc(Math.cos(a2) * spread, Math.sin(a2) * spread * 0.9 + p.r * 0.2, p.r * 0.2 * grow, 0, TAU); ctx.fill(); }
      ctx.globalAlpha = 1; void Q;
    }
    // ------------------------------------------------------------ 청1 제거 모드 링/표식, 폭탄 표식 (레이어 3: 젤리 위, 베일 아래)
    var MK = v7.markers || {}, MB = MK.bomb || {}, MR = MK.remove || {};
    var rmode = { on: false, age: 0, list: null, outAge: -1 };
    var bombMk = { on: false, x: 0, y: 0, list: null, age: 0, released: false, relAge: 0 };
    var MAXBM = 24, bmarks = [];
    for (i = 0; i < MAXBM; i++) bmarks.push({ on: false, j: null, kind: 0, ang: 0 });
    /** 제거 선택 모드 시작/끝: 판 위 젤리 목록을 주면 선택 가능 젤리에 금색 점선 링, 킹·퀘스트 젤리에 회색 금지 표식을 그림. 베일(남색 18%)은 청1/게임 쪽에서 그림 — 여기서는 그리지 않음 */
    fx.removeModeOn = function (jellies) { rmode.on = true; rmode.age = 0; rmode.outAge = -1; rmode.list = jellies || V.board || null; };
    fx.removeModeOff = function () { if (!rmode.on) return; rmode.on = false; rmode.outAge = 0; };
    fx.removeModeActive = function () { return rmode.on; };
    function isBlockedRemove(j) { return PR.remove.blocked_tiers.indexOf(j.tier) >= 0 || j.tier >= 8 || (PR.remove.blocked_quest_jelly && isQuestJelly(j)); }
    /** 폭탄 조준 중: 반경 안 젤리에 X(소멸) / >>(밀기) 표식. 매 프레임 또는 조준 위치가 바뀔 때 호출 */
    fx.bombAimMarkers = function (x, y, jellies, radius) {
      var R = radius === undefined ? PR.bomb.radius_px : radius, list = jellies || V.board, n = 0, mt = PR.bomb.destroy_max_tier, destroyed = 0;
      if (!bombMk.on) { bombMk.on = true; bombMk.age = 0; }
      bombMk.released = false; bombMk.x = x; bombMk.y = y; bombMk.list = list;
      for (var k = 0; list && k < list.length && n < MAXBM; k++) {
        var j = list[k]; if (!j || typeof j.tier !== 'number' || (j.scale !== undefined && j.scale <= 0)) continue;
        var dd = Math.hypot(j.x - x, j.y - y); if (dd > R) continue;
        var m = bmarks[n++], push = j.tier > mt || j.explosive || j.playerBomb;
        if (!push && destroyed >= PR.bomb.max_destroy) push = true;
        if (!push) destroyed++;
        m.on = true; m.j = j; m.kind = push ? 1 : 0;
        m.ang = dd < 0.5 ? -Math.PI / 2 : Math.atan2(j.y - y, j.x - x);   // 폭발 중심에서 젤리 쪽으로
      }
      for (k = n; k < MAXBM; k++) bmarks[k].on = false;
      return n;
    };
    fx.bombAimMarkersClear = function () { bombMk.on = false; bombMk.released = false; for (var k = 0; k < MAXBM; k++) bmarks[k].on = false; };
    /** 폭탄 터짐: 소멸 표식은 젤리와 함께 사라지고, 밀기 표식은 바깥으로 6px 미끄러지며 200ms 페이드 */
    fx.bombMarkersRelease = function () { if (!bombMk.on) return; bombMk.released = true; bombMk.relAge = 0; };
    function findDestroy(j) { for (var k = 0; k < MAXD; k++) if (destroys[k].on && destroys[k].j === j) return destroys[k]; return null; }
    function dashedRing(ctx, rr, color, w, alpha) {
      var dash = rr * 20 * Math.PI / 180, gap = rr * 12 * Math.PI / 180;
      ctx.setLineDash([dash, gap]); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.globalAlpha = alpha;
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    }
    function selectableRing(ctx, r, alpha, rot) {
      ctx.save(); ctx.rotate(rot || 0);
      dashedRing(ctx, r + 4, '#FFFFFF', 5.6, alpha * 0.94);
      dashedRing(ctx, r + 4, '#FFD21F', 3.0, alpha);
      ctx.restore();
    }
    function selectedRing(ctx, rr, alpha) {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = rgba(NAVY, 0.78); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(0, 0, rr + 4.2, 0, TAU); ctx.stroke();
      ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 5.2; ctx.beginPath(); ctx.arc(0, 0, rr + 2.6, 0, TAU); ctx.stroke();
      ctx.strokeStyle = '#FFD21F'; ctx.lineWidth = 4.0; ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke();
      ctx.strokeStyle = NAVY; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, rr - 2.6, 0, TAU); ctx.stroke();
    }
    function markerArt(ctx, name, x, y, size, rot, alpha) {
      var f = aframe(name);
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0); ctx.globalAlpha = alpha;
      if (f) { var lw = f.logical[0] * (/^v7_marker_bomb_/.test(name) ? 64 / 47 : 1); ctx.drawImage(V.atlas.img, f.x, f.y, f.w, f.h, -lw * size / 32 / 2 * 1, -lw * size / 32 / 2, lw * size / 32, lw * size / 32); }
      else {  // 폴백
        var R = size / 2;
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, R + 1.8, 0, TAU); ctx.fill();
        ctx.strokeStyle = NAVY; ctx.lineWidth = 1.8; ctx.stroke();
        if (name === 'v7_marker_remove_check') {
          ctx.fillStyle = '#3CCB6E'; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = R * 0.28; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-R * 0.45, R * 0.02); ctx.lineTo(-R * 0.12, R * 0.36); ctx.lineTo(R * 0.48, -R * 0.36); ctx.stroke();
        } else if (name === 'v7_marker_remove_blocked') {
          ctx.fillStyle = '#5B6680'; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = R * 0.22; ctx.beginPath(); ctx.arc(0, 0, R * 0.52, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-R * 0.38, R * 0.38); ctx.lineTo(R * 0.38, -R * 0.38); ctx.stroke();
        } else if (name === 'v7_marker_bomb_push') {
          ctx.fillStyle = '#2F8CFF'; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = R * 0.26; ctx.lineCap = 'round';
          for (var c = -1; c <= 1; c += 2) { ctx.beginPath(); ctx.moveTo(c * R * 0.45 - R * 0.22, -R * 0.4); ctx.lineTo(c * R * 0.45 + R * 0.2, 0); ctx.lineTo(c * R * 0.45 - R * 0.22, R * 0.4); ctx.stroke(); }
        } else {
          ctx.fillStyle = '#FF3B52'; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = R * 0.3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-R * 0.4, -R * 0.4); ctx.lineTo(R * 0.4, R * 0.4); ctx.moveTo(R * 0.4, -R * 0.4); ctx.lineTo(-R * 0.4, R * 0.4); ctx.stroke();
        }
      }
      ctx.restore();
    }
    function jellyAlive(j) { return j && !(j.scale !== undefined && j.scale <= 0) && !j.removed; }
    function drawRemoveMode(ctx, v) {
      if (!rmode.list || (!rmode.on && rmode.outAge < 0)) return;
      var fadeIn = rmode.on ? easeOutQuad(clamp(rmode.age / 120, 0, 1)) : 1 - clamp(rmode.outAge / (RC.duration_ms || 120), 0, 1);
      if (fadeIn <= 0.01) { rmode.outAge = -1; return; }
      var list = rmode.list, IP = RS.idle_pulse || { period_ms: 700, r_add: [5, 7] };
      for (var k = 0; k < list.length; k++) {
        var j = list[k]; if (!jellyAlive(j) || j.v7Poof) continue;
        var r = j.r || cfg.tierList[(j.tier || 1) - 1].radius_px;
        var jx = j.x + (j.jx || 0), jy = j.y + (j.jy || 0);
        setV(ctx, v); ctx.translate(jx, jy);
        if (isBlockedRemove(j)) {
          var Rb = Math.max(8.5, Math.min(12, r * 0.3)), sh = 0;
          for (var d = 0; d < MAXDEN; d++) if (denied[d].on && denied[d].j === j) { var kk = denied[d].age / RD.duration_ms; sh = Math.sin(kk * TAU * RD.cycles) * RD.shake_px * (1 - kk); }
          ctx.globalAlpha = fadeIn;
          markerArt(ctx, 'v7_marker_remove_blocked', r * 0.66 + sh, -r * 0.66, Rb * 2, 0, 1);
          continue;
        }
        var s = findSel(j);
        if (s && s.on) {
          var kk2 = s.k, pop = s.dir > 0 ? lerp(RS.ring_pop_scale || 1.12, 1, easeOutCubic(kk2)) : lerp(1.06, 1, kk2);
          var add;
          if (s.dir > 0 && kk2 >= 1) { var ph = (s.pulseT % IP.period_ms) / IP.period_ms; add = lerp(IP.r_add[0], IP.r_add[1], 0.5 - 0.5 * Math.cos(ph * TAU)); }
          else add = 5;
          // 점선 → 실선 교차 페이드
          if (kk2 < 1) selectableRing(ctx, r, fadeIn * (1 - kk2), 0);
          ctx.save(); ctx.scale(pop, pop); selectedRing(ctx, r + add, fadeIn * (s.dir > 0 ? Math.min(1, kk2 * 2 + 0.2) : kk2)); ctx.restore();
          var cs = s.dir > 0 ? (kk2 < 0.6 ? lerp(0, 1.15, easeOutCubic(kk2 / 0.6)) : lerp(1.15, 1, easeOutQuad((kk2 - 0.6) / 0.4))) : kk2;
          if (cs > 0.01) markerArt(ctx, 'v7_marker_remove_check', r * 0.7, -r * 0.7 - (j.jy ? 0 : 0), (MR.check_radius_px || 12) * 2 * cs, 0, fadeIn);
        } else {
          selectableRing(ctx, r * (j.scale || 1), fadeIn, rmode.age / 1000 * 0.35);
        }
      }
      ctx.globalAlpha = 1;
    }
    function drawBombMarkers(ctx, v) {
      if (!bombMk.on) return;
      var appear = easeOutBack(clamp(bombMk.age / (MB.appear_ms || 120), 0, 1));
      for (var k = 0; k < MAXBM; k++) {
        var m = bmarks[k]; if (!m.on || !m.j) continue;
        var j = m.j, r = j.r || cfg.tierList[(j.tier || 1) - 1].radius_px;
        var R = clamp(r * 0.34, 8, 11), alpha = 1, slide = 0, sc = appear;
        var ang = m.kind === 0 ? m.ang + Math.PI : m.ang;   // 소멸: 폭발 쪽 테두리 / 밀기: 반대쪽 테두리
        if (m.kind === 0) {
          var d = findDestroy(j);
          if (d && d.age >= 0) { var pk = clamp(d.age / (MB.pop_off_ms || 160), 0, 1); sc *= 1 + 0.35 * Math.sin(pk * Math.PI) ; alpha = 1 - pk; }
          if (d && d.burst) alpha = 0;
          if (bombMk.released && !d) { alpha = 1 - clamp(bombMk.relAge / 200, 0, 1); }
        } else if (bombMk.released) {
          var rp = clamp(bombMk.relAge / (MB.push_fade_ms || 200), 0, 1); slide = (MB.push_slide_px || 6) * easeOutCubic(rp); alpha = 1 - rp;
        }
        if (alpha <= 0.01 || !jellyAlive(j) && m.kind === 1) continue;
        var dist = r * (MB.rim || 0.95) + slide;
        setV(ctx, v);
        markerArt(ctx, m.kind === 0 ? 'v7_marker_bomb_destroy' : 'v7_marker_bomb_push', j.x + Math.cos(ang) * dist, j.y + Math.sin(ang) * dist, R * 2 * sc, m.kind === 1 ? m.ang : 0, alpha);
      }
      ctx.globalAlpha = 1;
    }
    /** fx.drawWorld 뒤(파티클 위): 제거 구름, 퀘스트 배지 */
    V.drawFront = function (ctx, v) {
      drawBombMarkers(ctx, v);   // 7b: 조준 영역(drawWorld) 위에 그려 잘리지 않게
      ctx.globalAlpha = 1;
      var k;
      for (k = 0; k < MAXP; k++) drawPoofCloud(ctx, v, poofs[k]);
      for (k = 0; k < MAXB; k++) drawBadge(ctx, v, badges[k]);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
    };
    /** 한 번에 그리고 싶을 때: 오버레이 + 앞 레이어 */
    V.draw = function (ctx, v) { V.drawJellyOverlays(ctx, v); V.drawFront(ctx, v); };
    V.counts = function () { var b = 0, d = 0, p = 0; for (var k = 0; k < MAXB; k++) if (badges[k].on) b++; for (k = 0; k < MAXD; k++) if (destroys[k].on) d++; for (k = 0; k < MAXP; k++) if (poofs[k].on) p++; return { badges: b, destroying: d, poofs: p, particles: fx.pool.n, shakeX: fx.shake.x, quality: fx.quality }; };
    V.tierR1 = tierR1;
    return V;
  }

  root.JuiceV7 = { install: install, version: '7.0.0' };
  if (typeof module !== 'undefined') module.exports = root.JuiceV7;
})(typeof window !== 'undefined' ? window : globalThis);
