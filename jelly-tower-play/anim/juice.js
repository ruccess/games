/*!
 * juice.js — 젤리 타워 머지 연출(애니메이션/이펙트) 레퍼런스 구현
 * 순수 바닐라 JS, 외부 라이브러리 없음. 원본 코드(제3자 코드/에셋 없음). CC0 1.0 (공개 도메인) 으로 자유롭게 사용 가능.
 * 사용: Juice.createFX(ANIM_CONFIG, { onEvent(name, info){ ... } })
 *  - 매 프레임:  fx.update(realDtMs);  그린 뒤:  fx.drawWorld(ctx, view); fx.drawScreen(ctx, view);
 *  - view = { k: 논리→캔버스 배율(dpr 포함), ox, oy, W, H }  (ox/oy 에 fx.shake.x*k 를 더해 사용)
 *  - 이벤트 이름/사운드 타이밍은 anim-config.json 의 events 표 참조.
 */
(function (root) {
  'use strict';
  var TAU = Math.PI * 2;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pair(v, d) { return Array.isArray(v) ? v : [v === undefined ? d : v, v === undefined ? d : v]; }

  // ---------------------------------------------------------------- 이징
  var Easing = {
    linear: function (t) { return t; },
    easeInQuad: function (t) { return t * t; },
    easeOutQuad: function (t) { return 1 - (1 - t) * (1 - t); },
    easeInOutQuad: function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; },
    easeInCubic: function (t) { return t * t * t; },
    easeOutCubic: function (t) { return 1 - Math.pow(1 - t, 3); },
    easeInOutCubic: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    easeOutExpo: function (t) { return t === 1 ? 1 : 1 - Math.pow(2, -10 * t); },
    easeInOutSine: function (t) { return -(Math.cos(Math.PI * t) - 1) / 2; },
    easeInBack: function (t, s) { s = s === undefined ? 1.70158 : s; return (s + 1) * t * t * t - s * t * t; },
    easeOutBack: function (t, s) { s = s === undefined ? 1.70158 : s; var u = t - 1; return 1 + (s + 1) * u * u * u + s * u * u; },
    easeInOutBack: function (t, s) {
      s = (s === undefined ? 1.70158 : s) * 1.525;
      return t < 0.5 ? (Math.pow(2 * t, 2) * ((s + 1) * 2 * t - s)) / 2 : (Math.pow(2 * t - 2, 2) * ((s + 1) * (t * 2 - 2) + s) + 2) / 2;
    },
    easeOutElastic: function (t) { if (t === 0 || t === 1) return t; return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1; },
    easeOutBounce: function (t) {
      var n = 7.5625, d = 2.75;
      if (t < 1 / d) return n * t * t;
      if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
      if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
      return n * (t -= 2.625 / d) * t + 0.984375;
    },
  };
  function ease(name, t, p) { var f = Easing[name] || Easing.linear; return f(clamp(t, 0, 1), p); }
  /** 감쇠 스프링(언더댐프): amp*exp(-decay*t)*cos(2π f t) — t 는 초 */
  function spring(amp, tSec, decay, freq) { return amp * Math.exp(-decay * tSec) * Math.cos(TAU * freq * tSec); }

  // ---------------------------------------------------------------- 시계(히트스톱/슬로모/일시정지)
  function Clock() { this.time = 0; this.real = 0; this.pauseScale = 1; this.slow = 1; this.slowLeft = 0; this.slowTotal = 1; this.hitLeft = 0; this.skip = 1; }
  Clock.prototype.hitStop = function (ms) { if (ms > this.hitLeft) this.hitLeft = ms; };
  Clock.prototype.slowMo = function (scale, ms) { this.slow = scale; this.slowLeft = ms; this.slowTotal = ms; };
  /** 실시간 dt(ms) → 게임 dt(ms). 히트스톱 중엔 0. */
  Clock.prototype.step = function (realDt) {
    realDt = Math.min(realDt, 50); this.real += realDt;
    if (this.hitLeft > 0) { this.hitLeft -= realDt; return 0; }
    var s = 1;
    if (this.slowLeft > 0) { this.slowLeft -= realDt; s = lerp(this.slow, 1, Easing.easeOutQuad(clamp(1 - this.slowLeft / this.slowTotal, 0, 1))); }
    var d = realDt * s * this.pauseScale * this.skip; this.time += d; return d;
  };

  // ---------------------------------------------------------------- 트윈
  function Tweens(clock) { this.list = []; this.clock = clock; }
  /** o: {dur, delay, ease, back(overshoot), real, update(e,k), done()} */
  Tweens.prototype.add = function (o) {
    var t = { el: -(o.delay || 0), dur: o.dur || 0, ease: o.ease || 'linear', p: o.back, real: !!o.real, update: o.update, done: o.done, dead: false };
    this.list.push(t); return t;
  };
  /** obj 의 숫자 속성들을 현재값→목표값으로 */
  Tweens.prototype.to = function (obj, props, dur, o) {
    o = o || {}; var keys = Object.keys(props), from = {}, i;
    var t = this.add({ dur: dur, delay: o.delay, ease: o.ease, back: o.back, real: o.real, done: o.done, update: function (e) { for (var j = 0; j < keys.length; j++) obj[keys[j]] = lerp(from[keys[j]], props[keys[j]], e); } });
    // 시작 시점의 값을 캡처(delay 후)
    var started = false, upd = t.update;
    t.update = function (e, k) { if (!started) { started = true; for (i = 0; i < keys.length; i++) from[keys[i]] = o.from && o.from[keys[i]] !== undefined ? o.from[keys[i]] : obj[keys[i]]; } upd(e, k); };
    return t;
  };
  Tweens.prototype.after = function (ms, fn, real) { return this.add({ dur: 0, delay: ms, real: real, done: fn }); };
  Tweens.prototype.cancel = function (t) { if (t) t.dead = true; };
  Tweens.prototype.update = function (gdt, rdt) {
    var L = this.list, i = 0;
    while (i < L.length) {
      var t = L[i];
      if (t.dead) { L[i] = L[L.length - 1]; L.pop(); continue; }
      t.el += t.real ? rdt : gdt;
      if (t.el < 0) { i++; continue; }
      var k = t.dur <= 0 ? 1 : Math.min(t.el / t.dur, 1);
      if (t.update) t.update(ease(t.ease, k, t.p), k);
      if (k >= 1) { t.dead = true; if (t.done) t.done(); }
      i++;
    }
  };

  // ---------------------------------------------------------------- 파티클 풀(SoA, 사전 할당)
  var SHAPE = { dot: 0, blob: 1, star: 2, rect: 3 };
  var FIELDS = ['x', 'y', 'vx', 'vy', 'age', 'life', 's0', 's1', 'a0', 'a1', 'rot', 'vr', 'grav', 'drag', 'asp'];
  function ParticlePool(cap) {
    this.cap = cap; this.n = 0; this.max = cap; this.dropped = 0;
    for (var i = 0; i < FIELDS.length; i++) this[FIELDS[i]] = new Float32Array(cap);
    this.shape = new Uint8Array(cap); this.col = new Uint8Array(cap); this.add = new Uint8Array(cap);
  }
  ParticlePool.prototype.emit = function (o) {
    if (this.n >= this.max) { this.dropped++; return false; }   // 가득 차면 버림(덮어쓰기 없음)
    var i = this.n++;
    this.x[i] = o.x; this.y[i] = o.y; this.vx[i] = o.vx || 0; this.vy[i] = o.vy || 0; this.age[i] = 0; this.life[i] = o.life || 500;
    this.s0[i] = o.s0 === undefined ? 4 : o.s0; this.s1[i] = o.s1 === undefined ? 0 : o.s1; this.a0[i] = o.a0 === undefined ? 1 : o.a0; this.a1[i] = o.a1 || 0;
    this.rot[i] = o.rot || 0; this.vr[i] = o.vr || 0; this.grav[i] = o.grav || 0; this.drag[i] = o.drag || 0; this.asp[i] = o.asp || 1;
    this.shape[i] = o.shape || 0; this.col[i] = o.col || 0; this.add[i] = o.add ? 1 : 0; return true;
  };
  ParticlePool.prototype._move = function (dst, src) { for (var f = 0; f < FIELDS.length; f++) { var a = this[FIELDS[f]]; a[dst] = a[src]; } this.shape[dst] = this.shape[src]; this.col[dst] = this.col[src]; this.add[dst] = this.add[src]; };
  ParticlePool.prototype.update = function (dtMs) {
    var dt = dtMs / 1000, i = 0;
    while (i < this.n) {
      this.age[i] += dtMs;
      if (this.age[i] >= this.life[i]) { this.n--; if (i !== this.n) this._move(i, this.n); continue; }
      var d = Math.exp(-this.drag[i] * dt);
      this.vx[i] *= d; this.vy[i] = this.vy[i] * d + this.grav[i] * dt;
      this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.rot[i] += this.vr[i] * dt; i++;
    }
  };
  ParticlePool.prototype.draw = function (ctx, atlas, v) {
    var c = atlas.cell, k = v.k, add = 0;
    for (var i = 0; i < this.n; i++) {
      var t = this.age[i] / this.life[i], s = lerp(this.s0[i], this.s1[i], t), a = lerp(this.a0[i], this.a1[i], t * t);
      if (s <= 0.1 || a <= 0.01) continue;
      if (this.add[i] !== add) { add = this.add[i]; ctx.globalCompositeOperation = add ? 'lighter' : 'source-over'; }
      var r = this.rot[i], cs = Math.cos(r) * k, sn = Math.sin(r) * k;
      ctx.setTransform(cs, sn, -sn, cs, this.x[i] * k + v.ox, this.y[i] * k + v.oy);
      ctx.globalAlpha = a;
      ctx.drawImage(atlas.canvas, this.col[i] * c, this.shape[i] * c, c, c, -s / 2, -s * this.asp[i] / 2, s, s * this.asp[i]);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.setTransform(1, 0, 0, 1, 0, 0);
  };

  /** 파티클 스프라이트시트: 행=모양(dot, blob, star, rect), 열=색. 코드로 생성. */
  function buildAtlas(colors, cell) {
    cell = cell || 32;
    var cv = document.createElement('canvas'); cv.width = cell * colors.length; cv.height = cell * 4;
    var g = cv.getContext('2d'), idx = {};
    colors.forEach(function (col, i) {
      idx[col] = i; var x = i * cell, h = cell / 2;
      var rg = g.createRadialGradient(x + h, h, 0, x + h, h, h * 0.95); rg.addColorStop(0, col); rg.addColorStop(0.45, col); rg.addColorStop(1, 'rgba(255,255,255,0)');
      g.globalAlpha = 1; g.fillStyle = rg; g.beginPath(); g.arc(x + h, h, h * 0.95, 0, TAU); g.fill();                       // dot(부드러운 원)
      g.fillStyle = col; g.beginPath(); g.arc(x + h, cell + h, h * 0.78, 0, TAU); g.fill(); g.lineWidth = 2.5; g.strokeStyle = NAVY; g.stroke();                                  // blob(단단한 원)
      g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.arc(x + h - 3, cell + h - 3, h * 0.28, 0, TAU); g.fill();
      g.fillStyle = col; g.beginPath(); var cx = x + h, cy = cell * 2 + h, o = h * 0.84, inn = h * 0.2;                     // star(4각 반짝)
      for (var p = 0; p < 8; p++) { var rr = p % 2 ? inn : o, an = p * Math.PI / 4 - Math.PI / 2; g.lineTo(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr); }
      g.closePath(); g.fill(); g.lineWidth = 2.5; g.lineJoin = 'round'; g.strokeStyle = NAVY; g.stroke();
      g.fillStyle = col; g.fillRect(x + 5, cell * 3 + 5, cell - 10, cell - 10); g.lineWidth = 2.5; g.strokeStyle = NAVY; g.strokeRect(x + 5, cell * 3 + 5, cell - 10, cell - 10);                                               // rect(컨페티)
    });
    return { canvas: cv, cell: cell, idx: idx };
  }

  // ---------------------------------------------------------------- 화면 흔들림 / 스쿼시 / 출렁임
  function Shake() { this.x = 0; this.y = 0; this.amp = 0; this.dur = 1; this.t = 1e9; this.freq = 30; this.mult = 1; this.seed = Math.random() * 10; }
  Shake.prototype.kick = function (amp, dur, freq) {
    amp *= this.mult; if (amp <= 0.01) return;
    var cur = this.amp * Math.pow(Math.max(0, 1 - this.t / this.dur), 2);
    if (amp >= cur) { this.amp = amp; this.dur = dur; this.t = 0; this.freq = freq || 30; }
  };
  Shake.prototype.update = function (dt) {
    this.t += dt;
    if (this.t >= this.dur) { this.x = this.y = 0; return; }
    var d = Math.pow(1 - this.t / this.dur, 2), ph = this.t / 1000 * this.freq * TAU;   // 이차 감쇠
    this.x = this.amp * d * Math.sin(ph + this.seed); this.y = this.amp * d * 0.8 * Math.cos(ph * 1.31 + this.seed * 2);
  };

  /** 충돌 스쿼시&스트레치: 충격 방향(angle)으로 납작해지고 직각으로 퍼짐 → 스프링으로 복귀 */
  function SquashSpring(cfg) { this.cfg = cfg; this.amp = 0; this.t = 1e9; this.angle = Math.PI / 2; this.along = 1; this.across = 1; }
  SquashSpring.prototype.kick = function (amp, angle) { this.amp = amp; this.t = 0; if (angle !== undefined) this.angle = angle; };
  SquashSpring.prototype.update = function (dtMs) {
    this.t += dtMs; var s = this.cfg;
    if (this.t > s.duration_ms) { this.along = this.across = 1; return; }
    var o = spring(this.amp, this.t / 1000, s.decay, s.freq_hz);
    this.along = 1 - o; this.across = 1 + o * s.across_ratio;
  };

  /** 평상시 숨쉬기(부피 보존 출렁임) + 충격 에너지 */
  function Wobble(cfg, tier) { this.cfg = cfg; this.tier = tier; this.phase = Math.random() * TAU; this.t = Math.random() * 1000; this.energy = 0; this.sx = 1; this.sy = 1; }
  Wobble.prototype.kick = function (e) { this.energy = Math.min(1, this.energy + e); };
  Wobble.prototype.update = function (dtMs) {
    var c = this.cfg; this.t += dtMs; this.energy *= Math.exp(-dtMs / c.energy_decay_tau_ms);
    var f = Math.max(0.3, c.freq_hz_base + c.freq_hz_per_tier * (this.tier - 1)) * (1 + this.energy * (c.energy_freq_mult - 1));
    var s = (c.base_amp + this.energy * c.energy_amp) * Math.sin(TAU * f * this.t / 1000 + this.phase);
    this.sx = 1 + s; this.sy = 1 - s;
  };

  // ---------------------------------------------------------------- 표정
  var POSE = {
    idle:      { eyes: 'round', mouth: 'smile', eyeScale: 1, pupil: 1, cheek: 0.35, sweat: false, tremble: false },
    excited:   { eyes: 'round', mouth: 'o_small', eyeScale: 1.15, pupil: 1, cheek: 0.4, sweat: false, tremble: false },
    surprised: { eyes: 'round', mouth: 'o', eyeScale: 1.35, pupil: 0.7, cheek: 0.25, sweat: false, tremble: false },
    happy:     { eyes: 'arc', mouth: 'big_smile', eyeScale: 1, pupil: 1, cheek: 0.6, sweat: false, tremble: false },
    scared:    { eyes: 'round', mouth: 'wavy', eyeScale: 1.2, pupil: 0.6, cheek: 0.1, sweat: true, tremble: true },
    sad:       { eyes: 'x', mouth: 'frown', eyeScale: 1, pupil: 1, cheek: 0.1, sweat: false, tremble: false },
    determined:{ eyes: 'angled', mouth: 'grit', eyeScale: 1, pupil: 1, cheek: 0.2, sweat: false, tremble: false },
  };
  function Face(cfg) {
    this.cfg = cfg; this.state = 'idle'; this.left = 0; this.blinkIn = rand(cfg.blink.interval_ms[0], cfg.blink.interval_ms[1]); this.bt = -1; this.dbl = false;
    this.pose = POSE.idle; this.pmix = 0; this.lastPs = null; this.partsState = null; this.partsMix = 0; this.eyeOpen = 1; this.lookX = 0; this.lookY = 0; this.tx = 0; this.ty = 0; this.time = 0;
  }
  Face.prototype._pr = function (s) { var i = this.cfg.priority.indexOf(s); return i < 0 ? 99 : i; };
  /** state 설정. ms 가 Infinity 면 clear(state) 로 끝낼 때까지 유지. 우선순위 낮은 상태는 높은 상태를 덮지 않음 */
  Face.prototype.set = function (state, ms) {
    if (this.state !== 'idle' && this.left > 0 && this._pr(state) > this._pr(this.state)) return;
    this.state = state; this.left = ms === undefined ? 600 : ms;
  };
  Face.prototype.clear = function (state) { if (this.state === state) { this.left = 0; this.state = 'idle'; } };
  Face.prototype.update = function (dtMs) {
    var b = this.cfg.blink; this.time += dtMs;
    if (this.state !== 'idle') { this.left -= dtMs; if (this.left <= 0) this.state = 'idle'; }
    this.pose = POSE[this.state] || POSE.idle;
    if (this.bt < 0) { this.blinkIn -= dtMs; if (this.blinkIn <= 0) { this.bt = 0; } }
    if (this.bt >= 0) {
      this.bt += dtMs; var tot = b.close_ms + b.hold_ms + b.open_ms;
      if (this.bt < b.close_ms) this.eyeOpen = 1 - Easing.easeInOutSine(this.bt / b.close_ms);
      else if (this.bt < b.close_ms + b.hold_ms) this.eyeOpen = 0;
      else if (this.bt < tot) this.eyeOpen = Easing.easeInOutSine((this.bt - b.close_ms - b.hold_ms) / b.open_ms);
      else { this.eyeOpen = 1; this.bt = -1; this.blinkIn = !this.dbl && Math.random() < b.double_blink_chance ? 120 : rand(b.interval_ms[0], b.interval_ms[1]); this.dbl = this.blinkIn === 120; }
    }
    var pc = this.cfg.parts;
    if (pc && pc.enabled) {   // 파츠 표정 크로스페이드: 표정 상태면 pmix↑, 아니면 ↓. 깜빡임은 (1-eyeOpen)이 곧 믹스
      var st = this.state, ps = st === 'scared' ? 'scared' : st === 'surprised' ? 'surprised' : st === 'happy' ? 'smile' : null;
      if (ps) { this.lastPs = ps; this.pmix = Math.min(1, this.pmix + dtMs / pc.crossfade_in_ms); } else this.pmix = Math.max(0, this.pmix - dtMs / pc.crossfade_out_ms);
      var bm = this.bt >= 0 ? 1 - this.eyeOpen : 0;
      if (this.pmix > 0.003) { this.partsState = this.lastPs; this.partsMix = Easing.easeInOutSine(this.pmix); } else if (bm > 0.003) { this.partsState = 'blink'; this.partsMix = bm; } else { this.partsState = null; this.partsMix = 0; }
    }
    if (this.pose.tremble) { var tr = this.cfg.scared; this.tx = Math.sin(this.time / 1000 * tr.tremble_hz * TAU) * tr.tremble_px; this.ty = Math.cos(this.time / 1000 * tr.tremble_hz * TAU * 1.3) * tr.tremble_px * 0.6; } else { this.tx = this.ty = 0; }
  };
  function drawFace(ctx, f, r) {
    var L = f.cfg.layout, P = f.pose, er = Math.max(L.eye_r * r, L.min_eye_r_px) * P.eyeScale, ink = NAVY;
    var open = P.eyes === 'round' || P.eyes === 'angled' ? f.eyeOpen : 1, lw = Math.max(1.5, er * 0.4), i, s;
    ctx.save(); ctx.translate(f.tx, f.ty); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var ex = s * L.eye_x * r, ey = L.eye_y * r;
      if (P.eyes === 'round' || P.eyes === 'angled') {
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(ex, ey, er, Math.max(er * open, 0.8), 0, 0, TAU); ctx.fill();
        if (open > 0.3) {
          var pr = er * 0.62 * P.pupil; ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(ex + f.lookX * er * 0.35, ey + f.lookY * er * 0.35, pr, 0, TAU); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex + f.lookX * er * 0.35 - pr * 0.3, ey + f.lookY * er * 0.35 - pr * 0.35, Math.max(0.8, pr * 0.3), 0, TAU); ctx.fill();
        }
        if (P.eyes === 'angled') { ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(ex - s * er * 1.1, ey - er * (s < 0 ? 1.7 : 0.9)); ctx.lineTo(ex + s * er * 1.1, ey - er * (s < 0 ? 0.9 : 1.7)); ctx.stroke(); }
      } else if (P.eyes === 'arc') {
        ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(ex, ey + er * 0.35, er * 0.9, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      } else { // x
        ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(ex - er * 0.8, ey - er * 0.8); ctx.lineTo(ex + er * 0.8, ey + er * 0.8); ctx.moveTo(ex + er * 0.8, ey - er * 0.8); ctx.lineTo(ex - er * 0.8, ey + er * 0.8); ctx.stroke();
      }
      if (P.cheek > 0.02) { ctx.fillStyle = 'rgba(255,90,120,' + (P.cheek * L.cheek_alpha / 0.35 * 0.35).toFixed(2) + ')'; ctx.beginPath(); ctx.ellipse(s * L.cheek_x * r, L.cheek_y * r + er * 0.6, er * 0.8, er * 0.5, 0, 0, TAU); ctx.fill(); }
    }
    var my = L.mouth_y * r, mw = L.mouth_w * r; ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = lw * 0.8;
    switch (P.mouth) {
      case 'smile': ctx.beginPath(); ctx.arc(0, my - mw * 0.25, mw * 0.55, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke(); break;
      case 'big_smile': ctx.beginPath(); ctx.moveTo(-mw * 0.6, my - mw * 0.1); ctx.quadraticCurveTo(0, my + mw * 1.1, mw * 0.6, my - mw * 0.1); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#ff7a95'; ctx.beginPath(); ctx.ellipse(0, my + mw * 0.3, mw * 0.28, mw * 0.16, 0, 0, TAU); ctx.fill(); break;
      case 'o': ctx.beginPath(); ctx.ellipse(0, my + mw * 0.1, mw * 0.28, mw * 0.4, 0, 0, TAU); ctx.fill(); break;
      case 'o_small': ctx.beginPath(); ctx.ellipse(0, my + mw * 0.05, mw * 0.2, mw * 0.25, 0, 0, TAU); ctx.fill(); break;
      case 'frown': ctx.beginPath(); ctx.arc(0, my + mw * 0.7, mw * 0.55, Math.PI * 1.2, Math.PI * 1.8); ctx.stroke(); break;
      case 'wavy': ctx.beginPath(); for (i = 0; i <= 6; i++) { var wx = -mw * 0.6 + i * mw * 0.2, wy = my + (i % 2 ? -1 : 1) * mw * 0.1; if (i) ctx.lineTo(wx, wy); else ctx.moveTo(wx, wy); } ctx.stroke(); break;
      case 'grit': ctx.fillStyle = '#fff'; ctx.fillRect(-mw * 0.5, my - mw * 0.1, mw, mw * 0.4); ctx.strokeRect(-mw * 0.5, my - mw * 0.1, mw, mw * 0.4); ctx.beginPath(); ctx.moveTo(-mw * 0.17, my - mw * 0.1); ctx.lineTo(-mw * 0.17, my + mw * 0.3); ctx.moveTo(mw * 0.17, my - mw * 0.1); ctx.lineTo(mw * 0.17, my + mw * 0.3); ctx.stroke(); break;
    }
    if (P.sweat) { ctx.fillStyle = '#7fd4ff'; ctx.beginPath(); var sx = r * 0.62, sy = -r * 0.3; ctx.moveTo(sx, sy - er); ctx.quadraticCurveTo(sx + er * 0.9, sy, sx, sy + er * 0.6); ctx.quadraticCurveTo(sx - er * 0.9, sy, sx, sy - er); ctx.fill(); }
    ctx.restore();
  }

  // ---------------------------------------------------------------- 젤리(플레이스홀더 스프라이트) 렌더
  function mixHex(h, to, t) { var n = parseInt(h.slice(1), 16), tn = parseInt(to.slice(1), 16), o = '#'; [16, 8, 0].forEach(function (sh) { var a = n >> sh & 255, b = tn >> sh & 255; o += Math.round(lerp(a, b, t)).toString(16).padStart(2, '0'); }); return o; }
  var NAVY = '#1E2A4A';
  /** 티어별 몸통을 오프스크린에 1회 렌더(방향 C: 굵은 남색 외곽선 + 하드 셀 음영 + 흰 하이라이트). grayMix>0 이면 게임오버용 회색 버전 */
  function buildJellySprites(cfg, dpr, grayMix) {
    return (cfg.tierList || cfg.tiers).map(function (T) {
      var r = T.radius_px, pad = 4, size = Math.ceil((r * 2 + pad * 2) * dpr), cv = document.createElement('canvas'); cv.width = cv.height = size;
      var g = cv.getContext('2d'), c = size / 2, R = r * dpr, C = T.colors, gm = grayMix || 0, lw = Math.max(2 * dpr, R * 0.06);
      var base = gm ? mixHex(C.base, '#8a90a0', gm) : C.base, dark = gm ? mixHex(C.dark, '#5a6070', gm) : C.dark;
      g.save(); g.beginPath(); g.arc(c, c, R - lw / 2, 0, TAU); g.clip();
      g.fillStyle = dark; g.fillRect(0, 0, size, size);                                   // 셀 음영(그림자 면)
      g.fillStyle = base; g.beginPath(); g.arc(c - R * 0.16, c - R * 0.16, R * 0.98, 0, TAU); g.fill(); // 밝은 면(좌상단 광원)
      g.restore();
      g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(c - R * 0.4, c - R * 0.5, R * 0.2, R * 0.11, -0.6, 0, TAU); g.fill();
      g.beginPath(); g.arc(c - R * 0.15, c - R * 0.66, R * 0.045, 0, TAU); g.fill();
      g.strokeStyle = NAVY; g.lineWidth = lw; g.beginPath(); g.arc(c, c, R - lw / 2, 0, TAU); g.stroke();
      return { canvas: cv, size: size, r: r, pad: pad, dpr: dpr };
    });
  }
  /** 폭발 젤리 스프라이트: 남색 둥근 몸통 + 주황 균열(별도 캔버스 → 차징 때 밝기만 올림). 기준 반지름 50 */
  function buildBombSprite(cfg, dpr) {
    var X = cfg.explosion_jelly, r = 50, pad = 4, size = Math.ceil((r * 2 + pad * 2) * dpr), mk = function () { var cv = document.createElement('canvas'); cv.width = cv.height = size; return cv; };
    var body = mk(), crack = mk(), g = body.getContext('2d'), c = size / 2, R = r * dpr, lw = Math.max(2 * dpr, R * 0.06);
    g.save(); g.beginPath(); g.arc(c, c, R - lw / 2, 0, TAU); g.clip(); g.fillStyle = X.colors.shade; g.fillRect(0, 0, size, size); g.fillStyle = X.colors.base; g.beginPath(); g.arc(c - R * 0.14, c - R * 0.14, R * 0.98, 0, TAU); g.fill(); g.restore();
    g.fillStyle = 'rgba(160,190,255,.45)'; g.beginPath(); g.ellipse(c - R * 0.4, c - R * 0.5, R * 0.2, R * 0.11, -0.6, 0, TAU); g.fill();
    g.strokeStyle = X.colors.outline; g.lineWidth = lw; g.beginPath(); g.arc(c, c, R - lw / 2, 0, TAU); g.stroke();
    var h = crack.getContext('2d'); h.lineCap = 'round'; h.lineJoin = 'round';
    var paths = [[[-0.05, -0.85], [-0.2, -0.55], [0.0, -0.4], [-0.15, -0.15]], [[0.7, 0.35], [0.45, 0.3], [0.4, 0.55], [0.15, 0.6]], [[-0.8, 0.3], [-0.5, 0.4], [-0.55, 0.65], [-0.3, 0.8]]];
    [[X.colors.crack, 5], [X.colors.crack_core, 2]].forEach(function (sty) { h.strokeStyle = sty[0]; h.lineWidth = sty[1] * dpr; paths.forEach(function (p) { h.beginPath(); p.forEach(function (q, i) { var x = c + q[0] * R, y = c + q[1] * R; if (i) h.lineTo(x, y); else h.moveTo(x, y); }); h.stroke(); }); });
    return { body: { canvas: body, size: size, r: r, pad: pad }, crack: { canvas: crack } };
  }
  // ---------------------------------------------------------------- 청1 아트(스프라이트) 로더
  /** jelly-art.json/.js(window.JELLY_ART)의 경로로 WebP 우선, 실패 시 PNG, 그것도 실패하면 null(코드 그림 폴백) */
  function loadArt(art, P) {
    var keys = Object.keys(art.sprites), images = {}, fmt = {}, pages = {};
    var jobs = keys.map(function (k) {
      return new Promise(function (res) {
        var s = art.sprites[k], img = new Image(), step = 0, list = [s.webp, s.png].filter(Boolean);
        img.onload = function () { images[k] = img; fmt[k] = list[step].split('.').pop(); res(); };
        img.onerror = function () { step++; if (step < list.length) img.src = list[step]; else { images[k] = null; fmt[k] = null; res(); } };
        img.src = list[0];
      });
    });
    if (P) Object.keys(P.pages).forEach(function (n) { jobs.push(new Promise(function (res) { var im = new Image(); im.onload = function () { pages[n] = im; res(); }; im.onerror = function () { pages[n] = null; res(); }; im.src = P.pages[n]; })); });
    return Promise.all(jobs).then(function () { return { images: images, fmt: fmt, art: art, P: P || null, pages: pages }; });
  }
  /** 로드된 이미지로 티어별 오프스크린 스프라이트 생성. sp.r=논리반지름, sp.pad=juice_pad_logical_px (캔버스 반쪽 = r+pad), sp.dy=바닥 맞춤 보정(논리px).
   *  fb = 코드 그림 스프라이트({color,gray,bomb}) — 이미지가 없는 티어에 사용 */
  function buildArtSprites(L, dpr, grayMix, fb) {
    var art = L.art, out = { color: [], gray: [], bomb: null, fmt: L.fmt };
    function mk(k, gm) {
      var img = L.images[k]; if (!img) return null; var s = art.sprites[k], size = Math.ceil((s.r + s.pad) * 2 * dpr), cv = document.createElement('canvas'); cv.width = cv.height = size;
      var g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, size, size);
      if (gm) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(138,144,160,' + gm + ')'; g.fillRect(0, 0, size, size); }
      return { canvas: cv, size: size, r: s.r, pad: s.pad, dy: s.dy || 0, baked: true };
    }
    for (var i = 1; i <= 8; i++) { out.color.push(mk('tier' + i, 0) || (fb ? fb.color[i - 1] : null)); out.gray.push(mk('tier' + i, grayMix || 0.8) || (fb ? fb.gray[i - 1] : null)); }
    var body = mk('explosion', 0);
    if (body) {   // 균열 마스크(주황/노랑 픽셀만) — file:// 처럼 캔버스가 오염되면 null → 전체 가산 폴백
      var mask = null; try { var g2 = body.canvas.getContext('2d'), id = g2.getImageData(0, 0, body.size, body.size), d = id.data;
        mask = document.createElement('canvas'); mask.width = mask.height = body.size; var m = mask.getContext('2d'), od = m.createImageData(body.size, body.size), o = od.data;
        for (var p = 0; p < d.length; p += 4) { var R = d[p], G = d[p + 1], B = d[p + 2]; if (d[p + 3] > 40 && R > 190 && G > 70 && B < 120 && R > B * 1.8) { o[p] = R; o[p + 1] = G; o[p + 2] = B; o[p + 3] = d[p + 3]; } }
        m.putImageData(od, 0, 0); } catch (e) { mask = null; }
      out.bomb = { body: body, mask: mask };
    } else if (fb) out.bomb = fb.bomb;
    out.parts = L.P && L.pages ? makeParts(L, out) : null;
    return out;
  }
  /** 청1 jelly_parts 합성기: 티어×표정 상태 → 통짜 스프라이트와 같은 크기/좌표계의 캔버스(캐시). 바디+외곽선+하이라이트+머리장식+볼+눈/입/눈썹 */
  var PART_STATES = {
    blink: { eyes: 'closed', brows: 'default', nob: true, bakedMouth: true }, surprised: { eyes: 'surprised', mouth: 'surprised', brows: 'surprised' },
    scared: { eyes: 'scared', mouth: 'scared', brows: 'scared', sweat: true }, smile: { eyes: 'default', mouth: 'smile', brows: 'default' }, neutral: { eyes: 'default', mouth: 'default', brows: 'default' }
  };
  var NOBROW_MISSING = { tier2: { cheeks: true, mouth: true } };   // tier2_nobrow는 입·볼도 비어 있음 → jelly_parts의 mouth_default + cheeks를 얹는다
  function makeParts(L, S) {
    var P = L.P, cache = {}, order = [], built = 0, names = Object.keys(PART_STATES);
    for (var i = 1; i <= 8; i++) names.forEach(function (st) { order.push('tier' + i + ':' + st); }); names.forEach(function (st) { order.push('explosion:' + st); });
    function spriteOf(key) { return key === 'explosion' ? (S.bomb && S.bomb.body) : S.color[+key.slice(4) - 1]; }
    function dl(g, def, cx, cy, sc) {
      if (!def) return; var f = P.frames[def.atlas], img = f && L.pages[f.page]; if (!img) return;
      var sw = def.size_logical[0] * sc, sh = def.size_logical[1] * sc;
      g.drawImage(img, f.x, f.y, f.w, f.h, cx + def.offset_logical[0] * sc - sw / 2, cy + def.offset_logical[1] * sc - sh / 2, sw, sh);
    }
    function compose(key, st) {
      var sp = spriteOf(key), T = P.tiers[key], def = PART_STATES[st]; if (!sp || !sp.baked || !T || !def) return null;
      var size = sp.size, sc = size / ((sp.r + sp.pad) * 2), cv = document.createElement('canvas'); cv.width = cv.height = size;
      var g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; var cx = size / 2, cy = size / 2 + (sp.dy || 0) * sc, ly = T.layers, ex = T.extras || {};
      var eo = T.eyes && T.eyes[def.eyes], nb = P.frames[key + '_nobrow'], nbi = nb && L.pages[nb.page], miss = NOBROW_MISSING[key];
      if (def.nob && nbi) {   // 청1 nobrow 스프라이트(눈/눈썹 제거, 같은 캔버스·중심·알파)를 바탕으로 → 눈썹 파편 없음
        g.drawImage(nbi, nb.x, nb.y, nb.w, nb.h, 0, 0, size, size);
        if (miss && miss.cheeks) dl(g, ex.cheeks, cx, cy, sc);
        if (def.bakedMouth) { if (miss && miss.mouth) dl(g, T.mouth && T.mouth['default'], cx, cy, sc); } else dl(g, T.mouth && T.mouth[def.mouth], cx, cy, sc);
        dl(g, eo, cx, cy, sc); dl(g, T.brows && T.brows[def.brows], cx, cy, sc);
        if (def.sweat) dl(g, ex.sweat, cx, cy, sc);
        built++; return cv;
      }
      dl(g, ly.body, cx, cy, sc); dl(g, ly.outline, cx, cy, sc); dl(g, ly.highlight, cx, cy, sc); dl(g, ly.headpiece, cx, cy, sc);
      dl(g, ex.cheeks, cx, cy, sc); if (def.sweat) dl(g, ex.sweat, cx, cy, sc);
      dl(g, eo, cx, cy, sc); dl(g, T.mouth && T.mouth[def.mouth], cx, cy, sc); dl(g, T.brows && T.brows[def.brows], cx, cy, sc);
      built++; return cv;
    }
    return {
      states: names, count: order.length,
      get: function (key, st) { var id = key + ':' + st, c = cache[id]; if (c === undefined) c = cache[id] = compose(key, st); return c; },
      /** 프레임당 n개씩 미리 합성(히치 방지). 다 끝나면 true */
      prewarm: function (n) { for (var i = 0; i < order.length && n > 0; i++) { if (cache[order[i]] === undefined) { var q = order[i].split(':'); this.get(q[0], q[1]); n--; } } return built >= order.length || (n > 0); },
      built: function () { return built; }, compose: compose
    };
  }
  /** 청1 9-slice(2x px 인셋 ins={L,T,R,B}) → 논리 좌표 (x,y,w,h)로 그림. 코너는 0.5배(논리px) */
  function nineSlice(ctx, img, f, ins, x, y, w, h) {
    var k = 0.5, l = ins.L * k, t = ins.T * k, r = ins.R * k, b = ins.B * k, sx = [0, ins.L, f.w - ins.R, f.w], sy = [0, ins.T, f.h - ins.B, f.h], dx = [x, x + l, x + w - r, x + w], dy = [y, y + t, y + h - b, y + h];
    for (var j = 0; j < 3; j++) for (var i = 0; i < 3; i++) ctx.drawImage(img, f.x + sx[i], f.y + sy[j], sx[i + 1] - sx[i], sy[j + 1] - sy[j], dx[i], dy[j], dx[i + 1] - dx[i], dy[j + 1] - dy[j]);
  }
  /** 스프라이트에 얼굴이 이미 그려져 있을 때: 표정 상태를 오버레이(느낌표/식은땀/반짝)로 표현 */
  function drawBakedExpr(ctx, f, r) {
    var s = f.state, t = f.time / 1000;
    if (s === 'surprised') { ctx.fillStyle = '#FFD21F'; ctx.strokeStyle = NAVY; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(r * 0.72, -r * 0.82, Math.max(5, r * 0.2), 0, TAU); ctx.fill(); ctx.stroke(); ctx.fillStyle = NAVY; ctx.font = '900 ' + Math.max(8, r * 0.28) + 'px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', r * 0.72, -r * 0.8); }
    else if (s === 'scared') { ctx.fillStyle = '#7fd4ff'; ctx.strokeStyle = NAVY; ctx.lineWidth = 1.5; var sx = r * 0.7, sy = -r * 0.45 + Math.sin(t * 6) * 1.5, q = Math.max(3, r * 0.1); ctx.beginPath(); ctx.moveTo(sx, sy - q * 1.4); ctx.quadraticCurveTo(sx + q * 1.1, sy, sx, sy + q * 0.9); ctx.quadraticCurveTo(sx - q * 1.1, sy, sx, sy - q * 1.4); ctx.fill(); ctx.stroke(); }
    else if (s === 'happy') { ctx.fillStyle = '#FFD21F'; for (var i = 0; i < 2; i++) { var a = (i ? 1 : -1), px = a * r * 0.78, py = -r * 0.7, sz = Math.max(3, r * 0.12) * (1 + 0.25 * Math.sin(t * 14 + i)); ctx.beginPath(); for (var p = 0; p < 8; p++) { var rr = p % 2 ? sz * 0.35 : sz, an = p * Math.PI / 4 - Math.PI / 2; ctx.lineTo(px + Math.cos(an) * rr, py + Math.sin(an) * rr); } ctx.closePath(); ctx.fill(); } }
  }

  /** j: {x,y,r,tier,scale,ex,ey,jx,jy,gray,alpha,sq,wob,face,glow,outline,explosive,crackGlow,fuseLit} */
  function drawJelly(ctx, S, j, k, ox, oy) {
    var bomb = j.explosive && S.bomb, sp = bomb ? S.bomb.body : S.color[j.tier - 1], gr = S.gray && !bomb ? S.gray[j.tier - 1] : null, sq = j.sq, w = j.wob, sc = j.scale === undefined ? 1 : j.scale;
    if (sc <= 0.001) return;
    var sa = sq ? sq.angle : 0, al = sq ? sq.along : 1, ac = sq ? sq.across : 1, d = (sp.r + sp.pad), baked = !!sp.baked, dy = sp.dy || 0;
    ctx.save(); ctx.setTransform(k, 0, 0, k, ox + (j.x + (j.jx || 0)) * k, oy + (j.y + (j.jy || 0)) * k);
    if (j.rot) ctx.rotate(j.rot);
    if (j.alpha !== undefined) ctx.globalAlpha = j.alpha;
    ctx.rotate(sa); ctx.scale(al, ac); ctx.rotate(-sa);
    if (baked && j.face && j.face.pose && j.face.pose.tremble) ctx.translate(j.face.tx, j.face.ty);
    ctx.scale(sc * (w ? w.sx : 1) * (j.ex || 1), sc * (w ? w.sy : 1) * (j.ey || 1));
    var ratio = (j.r || sp.r) / sp.r; ctx.scale(ratio, ratio);
    ctx.drawImage(sp.canvas, -d, -d + dy, d * 2, d * 2);
    if (baked && S.parts && j.face && j.face.partsMix > 0.004) { var pcv = S.parts.get(bomb ? 'explosion' : 'tier' + j.tier, j.face.partsState); if (pcv) { var pa1 = ctx.globalAlpha; ctx.globalAlpha = pa1 * j.face.partsMix; ctx.drawImage(pcv, -d, -d + dy, d * 2, d * 2); ctx.globalAlpha = pa1; } }
    if (bomb && baked) {
      var cg0 = j.crackGlow === undefined ? 0.3 : j.crackGlow, pa0 = ctx.globalAlpha; ctx.globalCompositeOperation = 'lighter';
      if (S.bomb.mask) { ctx.globalAlpha = pa0 * Math.min(1, cg0 * 1.1); ctx.drawImage(S.bomb.mask, -d, -d + dy, d * 2, d * 2); ctx.globalAlpha = pa0 * Math.max(0, cg0 - 0.4) * 0.8; ctx.drawImage(S.bomb.mask, -d, -d + dy, d * 2, d * 2); }
      else { ctx.globalAlpha = pa0 * cg0 * 0.3; ctx.drawImage(sp.canvas, -d, -d + dy, d * 2, d * 2); }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = pa0;
    }
    if (bomb && !baked) {
      var cg = j.crackGlow === undefined ? 0.3 : j.crackGlow, pa = ctx.globalAlpha;
      ctx.globalAlpha = pa * (0.45 + 0.55 * cg); ctx.drawImage(S.bomb.crack.canvas, -d, -d, d * 2, d * 2);
      if (cg > 0.5) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = pa * (cg - 0.5) * 1.2; ctx.drawImage(S.bomb.crack.canvas, -d, -d, d * 2, d * 2); ctx.globalCompositeOperation = 'source-over'; }
      ctx.globalAlpha = pa; ctx.strokeStyle = NAVY; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(4, -sp.r + 2); ctx.quadraticCurveTo(10, -sp.r - 12, 22, -sp.r - 16); ctx.stroke();   // 퓨즈
      ctx.fillStyle = j.fuseLit ? '#FFD21F' : '#9aa3bd'; ctx.beginPath(); ctx.arc(22, -sp.r - 16, j.fuseLit ? 4 + 2 * cg : 3, 0, TAU); ctx.fill();
    }
    if (j.gray > 0 && gr) { var pb = ctx.globalAlpha; ctx.globalAlpha = pb * j.gray; ctx.drawImage(gr.canvas, -d, -d + (gr.dy || 0), d * 2, d * 2); ctx.globalAlpha = pb; }
    if (j.glow > 0 && !bomb) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = j.glow; ctx.drawImage(sp.canvas, -d, -d + dy, d * 2, d * 2); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; }
    if (j.outline > 0) { ctx.strokeStyle = 'rgba(255,138,31,' + j.outline.toFixed(2) + ')'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, sp.r + 2, 0, TAU); ctx.stroke(); }
    if (j.face) { if (baked) drawBakedExpr(ctx, j.face, sp.r); else drawFace(ctx, j.face, sp.r); }
    ctx.restore();
  }

  // ---------------------------------------------------------------- FX 매니저
  function createFX(cfg, opts) {
    opts = opts || {};
    if (!cfg.tierList) cfg.tierList = cfg.tiers;
    var E = cfg.effects, ev = cfg.events;
    var fx = { cfg: cfg, clock: new Clock(), onEvent: opts.onEvent || function () {}, quality: 'high', q: null, stats: { merges: 0, explosions: 0 } };
    fx.tw = new Tweens(fx.clock);
    // 팔레트 → 아틀라스 색 목록
    var cols = ['#ffffff'].concat(cfg.palette.extra_particle_colors || [], cfg.palette.fire, cfg.palette.confetti, [cfg.palette.gold, cfg.palette.danger]);
    cfg.tierList.forEach(function (T) { cols.push(T.colors.base, T.colors.light, T.colors.dark, T.colors.accent); });
    var XJ = cfg.explosion_jelly.colors; cols.push(XJ.crack, XJ.crack_core, XJ.base);
    cols = cols.filter(function (c, i) { return cols.indexOf(c) === i; });
    fx.atlas = buildAtlas(cols, 32);
    fx.pool = new ParticlePool(cfg.budget.particles_pool_size);
    fx.shake = new Shake(); fx.rings = []; fx.popups = []; fx.flashes = []; fx.screenFlash = { a: 0, c: '#fff' }; fx.flashColor = (E.merge.flash && E.merge.flash.color) || '#FFF6C9'; fx.ringUnder = (E.merge.flash && E.merge.flash.ring_underlay) || NAVY; fx.dangerX = [cfg.meta.board.wall_l || 10, cfg.meta.board.wall_r || 350]; fx.ui = null;
    fx.zoom = { s: 1, x: 180, y: 320 }; fx.hud = { coinScale: 1, coins: 0, coinX: 318, coinY: 28 }; fx.coinsFly = []; fx.speedLines = [];
    fx.dim = { a: 0 }; fx.telegraphs = []; fx.combo = { n: 0, last: -1e9 }; fx.mergeCount = 0;
    fx.dangerLineY = cfg.meta.board.danger_line_y;
    fx.danger = { state: 'calm', timer: 0, phase: 0, alpha: E.danger.line.calm_alpha, vig: 0, count: 0, countPop: 1, lastSec: 0 };
    fx.go = null; fx.banner = null; fx.bannerAt = null; fx.zoomT = null;
    function col(c) { var i = fx.atlas.idx[c]; return i === undefined ? 0 : i; }
    function pick(a) { return a[(Math.random() * a.length) | 0]; }

    fx.setQuality = function (name) { fx.quality = name; fx.q = cfg.quality.levels[name]; fx.pool.max = Math.min(fx.q.max_particles, fx.pool.cap); fx.shake.mult = fx.q.shake_mult; };
    fx.setQuality(opts.quality || cfg.quality.default);

    /** 사운드/로그용 이벤트 발행. sound_cue_ms 만큼 실시간 지연 후 onEvent 호출 */
    fx.emit = function (name, info) {
      var e = ev[name]; if (!e) { console.warn('unknown event', name); return; }
      var cue = e.sound_cue_ms || 0, call = function () { fx.onEvent(name, info || {}, e); };
      if (cue > 0) fx.tw.add({ dur: 0, delay: cue, real: true, done: call }); else call();
    };
    /** 파티클 한 덩어리. o: {x,y,count,speed:[a,b],life:[a,b],size:[s0,s1],colors,shapes,grav,drag,angle:[deg,deg],add,a0,asp,spin,mult} */
    fx.burst = function (o) {
      var n = Math.round(o.count * (o.mult === undefined ? fx.q.particle_mult : o.mult)); if (o.count > 0 && n < 1) n = 1;
      var sp = pair(o.speed, 0), lf = pair(o.life, 500), sz = pair(o.size, 4), an = o.angle || [0, 360], shp = o.shapes || ['blob'];
      for (var i = 0; i < n; i++) {
        var a = rand(an[0], an[1]) * Math.PI / 180, s = rand(sp[0], sp[1]);
        fx.pool.emit({ x: o.x, y: o.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(lf[0], lf[1]), s0: sz[0] * rand(0.8, 1.2), s1: sz[1], a0: o.a0 === undefined ? 1 : o.a0, grav: o.grav || 0, drag: o.drag || 0,
          shape: SHAPE[pick(shp)], col: col(pick(o.colors)), add: o.add, asp: o.asp || 1, rot: o.spin ? rand(0, TAU) : 0, vr: o.spin ? rand(-o.spin, o.spin) * Math.PI / 180 : 0 });
      }
    };
    fx.ring = function (r) { if (!fx.q.ring && !r.force) return; r.age = 0; r.dash = r.dash || null; fx.rings.push(r); };
    fx.popup = function (text, x, y, size, color, o) { if (fx.popups.length >= fx.q.popups_max) fx.popups.shift(); o = o || {}; fx.popups.push({ text: text, x: x, y: y, size: size, color: color || '#fff', age: 0, dur: o.dur || E.merge.score_popup.duration_ms, rise: o.rise || E.merge.score_popup.rise_px, scaleMs: o.scaleMs || 150, peak: o.peak || 1.2, ease: o.ease || 'easeOutCubic' }); };
    // 콤보 라벨은 하나만: 이전 라벨이 남아 있으면 새로 띄우지 않고 숫자만 바꾸고 제자리로 옮겨 1.25 펀치(back, 150ms)
    fx.comboPopup = function (text, x, y, color) {
      var prev = null; for (var i = 0; i < fx.popups.length; i++) if (fx.popups[i].combo && fx.popups[i].fadeT === undefined) prev = fx.popups[i];
      if (prev) { prev.text = text; prev.x = x; prev.y = y; prev.age = 0; prev.punch = 0; return prev; }
      fx.popup(text, x, y, 20, color, { dur: 700, peak: 1.35 }); var p = fx.popups[fx.popups.length - 1]; p.combo = true; return p;
    };
    fx.flash = function (x, y, r, a, ms) { if (fx.q.flash_mult <= 0) return; fx.flashes.push({ x: x, y: y, r: r, a: a * fx.q.flash_mult, age: 0, dur: ms }); };
    fx.screenFlashNow = function (color, a, ms) { fx.screenFlash.c = color; fx.screenFlash.a0 = a * fx.q.flash_mult; fx.screenFlash.age = 0; fx.screenFlash.dur = ms; fx.screenFlash.a = fx.screenFlash.a0; };
    fx.hitStop = function (frames) { if (fx.q.hit_stop && frames > 0) fx.clock.hitStop(frames * 1000 / 60); };

    // ---- 젤리 오브젝트 생성(플레이스홀더용 헬퍼)
    fx.makeJelly = function (tier, x, y) {
      var T = cfg.tierList[tier - 1];
      return { tier: tier, x: x, y: y, vx: 0, vy: 0, r: T.radius_px, scale: 1, ex: 1, ey: 1, jx: 0, jy: 0, gray: 0, glow: 0, outline: 0, alpha: 1, sq: new SquashSpring(E.drop.landing.spring), wob: new Wobble(E.idle.wobble, tier), face: new Face(E.face), explosive: false };
    };
    fx.updateJelly = function (j, dtMs) { j.sq.update(dtMs); j.wob.update(dtMs); j.face.update(dtMs); };

    // ---- 드롭
    fx.spawn = function (j) { var d = E.drop.spawn; j.scale = 0; j.jy = d.from_offset_y_px; fx.tw.to(j, { scale: 1, jy: 0 }, d.duration_ms, { ease: d.ease, back: d.overshoot }); fx.emit('spawn'); };
    fx.hoverUpdate = function (j, baseX, baseY, dtMs, tNow) { // 조준 중: 스무딩 추종 + 둥실 + 기울기
      var h = E.drop.hover, a = 1 - Math.exp(-dtMs / h.follow_tau_ms); j.x += (baseX - j.x) * a; j.y = baseY;
      j.jy = (j.jy || 0) * 0 + Math.sin(tNow / 1000 * h.bob_hz * TAU) * h.bob_amp_px;
    };
    fx.release = function (j, onFall) { // 예비동작(납작) 60ms → 낙하
      var r = E.drop.release, d = r.anticipation_scale; fx.emit('drop');
      fx.tw.to(j, { ex: d[0], ey: d[1] }, r.anticipation_ms, { ease: r.ease, done: function () { j.ex = j.ey = 1; if (onFall) onFall(); } });
    };
    fx.fallStretch = function (j, vy) { var f = E.drop.fall, s = Math.min(f.stretch_max, Math.max(0, Math.abs(vy)) * f.stretch_per_px_s); j.ey = 1 + s; j.ex = f.volume_preserve ? 1 / (1 + s) : 1; };
    fx.land = function (j, impact, nx, ny) { // impact: px/s
      var L = E.drop.landing; if (impact < L.min_impact_px_s) return 0;
      var f = clamp(impact / L.squash_amp.impact_for_max_px_s, 0, 1), tierF = 1 - L.tier_amp_falloff_per_tier * (j.tier - 1);
      var amp = lerp(L.squash_amp.min, L.squash_amp.max, f) * tierF; j.ex = j.ey = 1;
      j.sq.kick(amp, Math.atan2(ny === undefined ? 1 : ny, nx || 0)); j.wob.kick(impact * L.wobble_energy_gain_per_px_s);
      var FP = E.face.parts || {}; if (impact > E.face.surprised.trigger_impact_px_s || (j.y - j.r < fx.dangerLineY + (FP.land_near_danger_margin_px || 60))) j.face.set('surprised', E.face.surprised.duration_ms);
      if (impact > L.dust.min_impact_px_s) fx.burst({ x: j.x, y: j.y + j.r * 0.9, count: Math.round(rand(L.dust.count[0], L.dust.count[1])), speed: L.dust.speed_px_s, life: L.dust.life_ms, size: L.dust.size_px.concat([0]).slice(0, 2).map(function (v, i) { return i ? 0 : v; }), colors: [L.dust.color], shapes: [L.dust.shape], angle: [200, 340], a0: L.dust.alpha, drag: 3 });
      fx.emit('land', { intensity: lerp(L.sound_volume.min, L.sound_volume.max, f) }); return f;
    };

    // ---- 합치기
    fx.popScale = function (j, tier) {
      var M = E.merge, T = M.tiers[tier - 1], P = M.pop, peak = T.pop_peak_scale, set = T.settle_ms;
      j.scale = P.scale_from;
      fx.tw.add({ dur: T.pop_ms, ease: P.ease_up, update: function (e) { j.scale = lerp(P.scale_from, peak, e); }, done: function () {
        fx.tw.add({ dur: set, update: function (e, k) { j.scale = 1 + spring(peak - 1, k * set / 1000, P.spring.decay, P.spring.freq_hz); }, done: function () { j.scale = 1; } });
      } });
    };
    /** 합치기 연출 전체. tier=합쳐진 두 젤리의 단계(1~8). newJ=생성된 젤리(8단계는 null). neighbors=주변 젤리 배열 */
    fx.merge = function (tier, x, y, newJ, neighbors, score) {
      var M = E.merge, T = M.tiers[tier - 1], tc = cfg.tierList[tier - 1], r = tc.radius_px;
      fx.mergeCount++; fx.stats.merges++;
      // 콤보
      var now = fx.clock.real; fx.combo.n = now - fx.combo.last <= M.combo.window_ms ? fx.combo.n + 1 : 1; fx.combo.last = now;
      var big = tier / 8;
      if (newJ) { fx.popScale(newJ, tier); newJ.face.set('happy', M.new_jelly_face.duration_ms); newJ.wob.kick(0.5); }
      fx.flash(x, y, r * T.flash.radius_mult, T.flash.alpha, T.flash.duration_ms);
      if (T.ring) fx.ring({ x: x, y: y, r0: r, r1: r * M.ring.radius_to_mult, w0: M.ring.line_width_px[0], w1: M.ring.line_width_px[1], a0: M.ring.alpha[0], a1: 0, dur: M.ring.duration_ms, ease: M.ring.ease, color: tc.colors.light });
      var P = T.particles; fx.burst({ x: x, y: y, count: P.count, speed: P.speed_px_s, life: P.life_ms, size: P.size_px, colors: P.colors, shapes: P.shapes, grav: P.gravity_px_s2, drag: P.drag });
      fx.shake.kick(T.shake.amp_px, T.shake.duration_ms, T.shake.freq_hz); fx.hitStop(T.hit_stop_frames);
      // 점수 팝업(콤보면 금색+콤보 텍스트)
      var comboOn = fx.combo.n >= M.combo.min_n, pts = score === undefined ? tier * 10 : score;
      if (tier !== 8) fx.popup('+' + pts, x, y - r * 0.4, T.score_popup_font_px + (comboOn ? 4 : 0), comboOn ? M.score_popup.combo_color : '#fff');
      if (comboOn) { fx.comboPopup(M.combo.popup_text.replace('{n}', fx.combo.n), x, y - r - 22, M.score_popup.combo_color); fx.emit('merge_combo', { n: fx.combo.n, pitchSteps: Math.min(M.combo.pitch_max_steps, fx.combo.n - 1) }); }
      if (tier === 8) fx.maxClear(x, y, neighbors, pts);
      (neighbors || []).forEach(function (n) { var dx = n.x - x, dy = n.y - y; if (dx * dx + dy * dy < Math.pow(r * M.neighbors_nudge.radius_mult + n.r, 2)) n.wob.kick(M.neighbors_nudge.wobble_energy); });
      fx.emit('merge_t' + tier, { tier: tier, pitch_semitones: cfg.tierList[tier - 1].pitch_semitones, intensity: big });
      return { everyFifth: fx.mergeCount % 5 === 0 };
    };

    // ---- 폭발 젤리(시그니처)
    fx.explosionSpawn = function (j) {
      var S = E.explosion.spawn; j.explosive = true; if (cfg.explosion_jelly.radius_px) j.r = cfg.explosion_jelly.radius_px; j.scale = 0; fx.tw.to(j, { scale: 1 }, S.duration_ms, { ease: S.ease, back: S.overshoot });
      fx.burst({ x: j.x, y: j.y, count: S.ring_particles, speed: [120, 200], life: 350, size: [5, 0], colors: [S.color, '#ffd34e'], shapes: ['star'], mult: 1 }); fx.emit('explosion_spawn');
    };
    fx.explosionCharge = function (j, onBurst) {
      var C = E.explosion.charge, tg = { x: j.x, y: j.y, j: j, k: 0 }, ph = 0, spark = 0, last = 0;
      fx.telegraphs.push(tg); j.face.set('determined', C.duration_ms); var FPc = E.face.parts || {}; var reach = j.blastRadius || FPc.explosion_charge_radius_px || E.explosion.burst.blast_radius_px; if (onBurst && onBurst.jellies) onBurst.jellies.forEach(function (n) { if (n !== j && Math.hypot(n.x - j.x, n.y - j.y) < reach) n.face.set('surprised', FPc.explosion_charge_ms || 500); }); fx.emit('explosion_charge');
      fx.tw.add({ dur: C.duration_ms, update: function (e, k) {
        tg.k = k; var hz = lerp(C.pulse.hz_from, C.pulse.hz_to, Easing.easeInQuad(k)); var dt = k * C.duration_ms - last; last = k * C.duration_ms; ph += hz * dt / 1000 * TAU;
        var amp = lerp(C.pulse.scale_amp_from, C.pulse.scale_amp_to, k), pu = (Math.sin(ph) + 1) / 2;
        j.ex = j.ey = 1 + amp * pu; j.fuseLit = true; j.crackGlow = C.crack_glow.alpha[0] + (C.crack_glow.alpha[1] - C.crack_glow.alpha[0]) * clamp(0.35 + 0.65 * pu, 0, 1) * (0.3 + 0.7 * k); j.glow = j.explosive ? 0 : C.glow.alpha_to * k * pu; j.outline = pu * C.affected_hint.alpha * 2 * (fx.q.affected_hint ? 1 : 0);
        j.jx = (Math.random() - 0.5) * 2 * lerp(C.jitter_px[0], C.jitter_px[1], k); j.jy = (Math.random() - 0.5) * 2 * lerp(C.jitter_px[0], C.jitter_px[1], k);
        spark += dt; if (spark >= C.fuse_sparks.every_ms) { spark = 0; var fo = cfg.explosion_jelly.fuse_tip_offset_r || [0, -1]; fx.burst({ x: j.x + j.r * fo[0], y: j.y + j.r * fo[1], count: C.fuse_sparks.count, speed: C.fuse_sparks.speed_px_s, life: C.fuse_sparks.life_ms, size: C.fuse_sparks.size_px, colors: C.fuse_sparks.colors, shapes: ['star'], angle: [220, 320], add: false }); }
      }, done: function () { j.ex = j.ey = 1; j.glow = 0; j.outline = 0; j.jx = j.jy = 0; j.fuseLit = false; var i = fx.telegraphs.indexOf(tg); if (i >= 0) fx.telegraphs.splice(i, 1); if (j.playerBomb) { var BR = j.blastRadius || E.explosion.burst.blast_radius_px, CL = onBurst.clearMaxTier ? fx.bombClearTargets(j.x, j.y, onBurst.jellies, BR, onBurst.clearMaxTier) : null; fx.bombDetonate(j.x, j.y, onBurst.jellies, onBurst.apply, j.blastRadius, { purchased: true, clear: CL, onClearStart: onBurst.onClearStart, onClearDone: onBurst.onClearDone, pointsEach: onBurst.pointsEach, totalPoints: onBurst.totalPoints }); } else fx.explosionBurst(j.x, j.y, j.r, onBurst.jellies, onBurst.apply, j.blastRadius); } });
    };
    /** 터짐. jellies=밀려날 젤리들, applyImpulse(jelly, vx, vy) 로 물리 엔진에 속도 적용(중심에서 가까울수록 강함) */
    /** opts(선택): {purchased:true(산 폭탄), clear:[없어질 젤리], cleared:n(clear 없이 숫자만), onClearStart(j), onClearDone(j), pointsEach, totalPoints}. purchased 면 explosion_burst 대신 bomb_detonate{cleared} 발행 + 더 강한 연출 */
    fx.explosionBurst = function (x, y, rj, jellies, applyImpulse, blastR, opts) {
      opts = opts || {}; var PB = opts.purchased ? E.bomb.detonate : null, clearList = opts.clear && opts.clear.length ? opts.clear : null, nCleared = opts.cleared !== undefined ? opts.cleared : (clearList ? clearList.length : 0);
      var B0 = E.explosion.burst; if (!B0._base) B0._base = B0.blast_radius_px; var R = blastR || B0._base, k = R / B0._base;
      var B = Object.assign({}, B0, { blast_radius_px: R, impulse: Object.assign({}, B0.impulse, { radius_px: R }), shake: Object.assign({}, B0.shake, { amp_px: B0.shake.amp_px * k }), ring1: Object.assign({}, B0.ring1, { radius_to_px: (B0.ring1.radius_to_px || B0._base) * k }) });
      if (PB) B = Object.assign({}, B, { hit_stop_frames: B.hit_stop_frames + PB.hit_stop_extra_frames, shake: Object.assign({}, B.shake, { amp_px: B.shake.amp_px * PB.shake_mult, duration_ms: B.shake.duration_ms * PB.shake_ms_mult }), impulse: Object.assign({}, B.impulse, { speed_center_px_s: B.impulse.speed_center_px_s * PB.impulse_mult }), fire: Object.assign({}, B.fire, { count: Math.round(B.fire.count * PB.fire_count_mult) }), screen_flash: Object.assign({}, B.screen_flash, { color: PB.screen_flash_color, alpha: Math.min(1, B.screen_flash.alpha * PB.flash_alpha_mult) }), core_flash: Object.assign({}, B.core_flash, { radius_to_mult_blast: B.core_flash.radius_to_mult_blast * PB.core_flash_mult }) });
      fx.stats.explosions++;
      if (PB) fx.emit('bomb_detonate', { cleared: nCleared }); else fx.emit('explosion_burst');
      fx.emit('explosion_boom_text');
      fx.hitStop(B.hit_stop_frames);
      fx.tw.add({ dur: 0, delay: 0, real: true, done: function () { fx.clock.slowMo(B.slow_mo.time_scale, B.slow_mo.duration_ms + B.hit_stop_ms_at_60fps); } });
      fx.screenFlashNow(B.screen_flash.color, B.screen_flash.alpha, B.screen_flash.duration_ms);
      fx.shake.kick(B.shake.amp_px, B.shake.duration_ms, B.shake.freq_hz);
      fx.flash(x, y, B.blast_radius_px * B.core_flash.radius_to_mult_blast, B.core_flash.alpha[0], B.core_flash.duration_ms);
      fx.ring({ x: x, y: y, r0: rj, r1: B.ring1.radius_to_px, w0: B.ring1.line_width_px[0], w1: 0, a0: 1, a1: 0, dur: B.ring1.duration_ms, ease: B.ring1.ease, colors: B.ring1.colors, force: true });
      fx.ring({ x: x, y: y, r0: rj, r1: B.blast_radius_px * B.ring2.radius_to_mult, w0: B.ring2.line_width_px[0], w1: 0, a0: 0.9, a1: 0, dur: B.ring2.duration_ms, ease: B.ring2.ease, color: B.ring2.color, delay: B.ring2.delay_ms, force: true });
      if (PB) { var G = PB.ring_gold, SP = PB.stars; fx.ring({ x: x, y: y, r0: rj, r1: R * G.radius_mult, w0: G.width_px, w1: 0, a0: 1, a1: 0, dur: G.ms, ease: G.ease, color: G.color, force: true });
        fx.burst({ x: x, y: y, count: SP.count, speed: SP.speed_px_s, life: SP.life_ms, size: SP.size_px, colors: [SP.color, '#ffffff'], shapes: ['star'], add: false }); }
      var F = B.fire; fx.burst({ x: x, y: y, count: F.count, speed: F.speed_px_s, life: F.life_ms, size: F.size_px, colors: F.colors, shapes: F.shapes, grav: F.gravity_px_s2, drag: F.drag, add: false });
      var S = B.smoke; fx.burst({ x: x, y: y, count: S.count, speed: S.speed_px_s, life: S.life_ms, size: S.size_px, colors: [S.color], shapes: [S.shape], a0: S.alpha[0], drag: 2.5 });
      if (fx.q.ring) for (var i = 0; i < B.speed_lines.count; i++) { var a = (i / B.speed_lines.count) * TAU + rand(-0.1, 0.1); fx.speedLines.push({ x: x, y: y, a: a, d0: rj * 0.6, len: rand(B.speed_lines.length_px[0], B.speed_lines.length_px[1]), w: rand(B.speed_lines.width_px[0], B.speed_lines.width_px[1]), age: 0, dur: B.speed_lines.life_ms }); }
      fx.zoom.x = x; fx.zoom.y = y; fx.zoom.s = B.zoom_punch.scale_from; fx.tw.to(fx.zoom, { s: 1 }, B.zoom_punch.duration_ms, { ease: B.zoom_punch.ease, from: { s: B.zoom_punch.scale_from } });
      var bt = B.board_flip_text; fx.bigText = fx.boomTextPlacement(bt);
      (jellies || []).forEach(function (n) {
        if (n.explosive && n.x === x && n.y === y) return; if (clearList && clearList.indexOf(n) >= 0) return; var dx = n.x - x, dy = n.y - y, d = Math.sqrt(dx * dx + dy * dy) || 0.001;
        if (d > B.impulse.radius_px + n.r) return;
        var f = clamp(1 - d / (B.impulse.radius_px + n.r), 0, 1), delay = (d / B.impulse.radius_px) * B.affected_visual.wave_speed_ms_per_full_radius;
        if (applyImpulse) applyImpulse(n, dx / d * B.impulse.speed_center_px_s * f, dy / d * B.impulse.speed_center_px_s * f);
        fx.tw.after(delay, function () { n.sq.kick(B.affected_visual.squash_amp * f + 0.05, Math.atan2(dy, dx)); n.wob.kick(B.affected_visual.wobble_energy); n.face.set(B.affected_visual.face, B.affected_visual.face_ms); if (!PB) fx.emit('explosion_hit', { dist: d, strength: f }); });
      });
      if (clearList) fx.bombClear(x, y, clearList, opts);
    };

    // ---- 위험선 (게임 루프에서 매 프레임 호출. over=true 가 3초 지속되면 true 반환 = 게임오버)
    fx.updateDanger = function (dtMs, warn, over) {
      var D = fx.danger, C = E.danger, st = over ? 'over' : warn ? 'warn' : 'calm', hz;
      if (st !== D.state) {
        if (D.state === 'calm' && st !== 'calm') fx.emit('danger_warn'); if (st === 'calm') fx.emit('danger_clear');
        if (st !== 'over') { D.timer = 0; D.lastSec = 0; D.count = 0; } D.state = st;
      }
      if (st === 'over') { D.timer += dtMs; var sec = Math.floor(D.timer / 1000); if (sec > D.lastSec) { D.lastSec = sec; fx.emit('danger_tick', { sec: sec }); } var left = Math.ceil((C.over_line.game_over_timer_ms - D.timer) / 1000); if (left !== D.count) { D.count = left; D.countPopAge = 0; } }
      if (D.countPopAge !== undefined) D.countPopAge += dtMs;
      var prog = clamp(D.timer / C.over_line.game_over_timer_ms, 0, 1); hz = st === 'over' ? lerp(C.over_line.pulse_hz[0], C.over_line.pulse_hz[1], Easing.easeInQuad(prog)) : C.line.pulse_hz;
      D.phase += hz * dtMs / 1000 * TAU; var pu = (Math.sin(D.phase) + 1) / 2;
      D.alpha = st === 'calm' ? C.line.calm_alpha : lerp(C.line.alpha_range[0], C.line.alpha_range[1], pu);
      var vt = st === 'over' ? C.over_line.vignette.alpha_max * Easing.easeInQuad(prog) : 0; D.vig += (vt - D.vig) * (1 - Math.exp(-dtMs / 120));
      return D.timer >= C.over_line.game_over_timer_ms;
    };
    fx.dangerReset = function () { fx.danger.state = 'calm'; fx.danger.timer = 0; fx.danger.vig = 0; fx.danger.count = 0; fx.danger.lastSec = 0; };


    // ================================================================ 청1 UI 아트 기반 연출 (스테이지 3)
    var FONT = '"Jua","Fredoka","Apple SD Gothic Neo","Noto Sans KR",system-ui,sans-serif';
    function uiFont() { return fx.fontFamily || FONT; }
    var HC = E.gameover.hero, MX = E.max_clear, BM = E.bomb;
    /** 아틀라스 프레임 조회: 키 또는 키 배열(앞에서부터 폴백). 없으면 null */
    function uimg(keys) {
      var u = fx.ui; if (!u) return null; if (typeof keys === 'string') keys = [keys];
      for (var i = 0; i < keys.length; i++) { var f = u.P.frames[keys[i]], img = f && u.pages[f.page]; if (img) return { img: img, f: f, key: keys[i] }; }
      return null;
    }
    fx.uimg = uimg;
    function drawFrame(ctx, q, x, y, sx, sy, bottom) { var f = q.f, w = f.w / 2, h = f.h / 2; ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy === undefined ? sx : sy); ctx.drawImage(q.img, f.x, f.y, f.w, f.h, -w / 2, bottom ? -h : -h / 2, w, h); ctx.restore(); }
    function textF(ctx, s, x, y, px, fill, stroke, weight, maxW) {
      ctx.font = (weight || 800) + ' ' + px + 'px ' + uiFont(); if (maxW) { var mw = ctx.measureText(s).width; if (mw > maxW) { px = px * maxW / mw; ctx.font = (weight || 800) + ' ' + px + 'px ' + uiFont(); } }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; if (stroke) { ctx.lineWidth = Math.max(3, px / 7); ctx.lineJoin = 'round'; ctx.strokeStyle = stroke; ctx.strokeText(s, x, y); } ctx.fillStyle = fill; ctx.fillText(s, x, y);
    }
    function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
    function hexMix(a, b, t) { var A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16), r = Math.round(lerp(A >> 16, B >> 16, t)), g = Math.round(lerp((A >> 8) & 255, (B >> 8) & 255, t)), bl = Math.round(lerp(A & 255, B & 255, t)); return 'rgb(' + r + ',' + g + ',' + bl + ')'; }
    /** 버튼/뱃지 라벨: 프레임의 text_rect_px(스프라이트 px, 눌림 시 8px 아래) 안에 맞춰 그림. ctx 원점 = 프레임 중심 */
    function frameLabel(ctx, q, txt, pressed, fill, stroke, hFrac, o) {
      var f = q.f, tr = f.tr; if (!tr && q.key && /_p$/.test(q.key)) { var nf = fx.ui.P.frames[q.key.replace(/_p$/, '_n')]; if (nf) { tr = nf.tr; pressed = true; } } if (!tr) return; o = o || {};
      // text_rect_px is [x, y, w, h] in sprite pixels. l/extR overrides are ignored so the rect stays the text box.
      var midX = tr[0] + tr[2] / 2, midY = tr[1] + tr[3] / 2;
      var cx = midX / 2 - f.w / 4, cy = midY / 2 - f.h / 4 + (pressed ? (f.fp || 8) / 2 : 0), wl = tr[2] / 2, hl = tr[3] / 2;
      textF(ctx, txt, cx, cy, Math.min(hl * (hFrac || 0.78), o.maxPx || 99), fill || '#fff', stroke === undefined ? NAVY : stroke, 800, wl);
    }
    // ---- 스프라이트 파티클 풀 (고정 96칸, 할당 0) — 컨페티/왕관 조각/반짝이
    var SPN = 96; fx.spr = []; for (var si = 0; si < SPN; si++) fx.spr.push({ on: false, scr: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, age: 0, life: 1, fade: 250, q: null, sc: 1, grav: 600, drag: 0.6, col: '#fff' });
    fx.sprActive = function () { var n = 0; for (var i = 0; i < SPN; i++) if (fx.spr[i].on) n++; return n; };
    /** o: {x,y,count,keys[],speed[2],angle[2](deg),life[2],spin,grav,drag,scale,fade,scr,cap,colors} */
    fx.spriteBurst = function (o) {
      var cap = Math.min(o.cap || fx.q.confetti_count, SPN), n = Math.min(o.count, cap - fx.sprActive()), a0 = o.angle ? o.angle[0] : 0, a1 = o.angle ? o.angle[1] : 360, i, c, q = uimg(o.keys);
      for (i = 0; i < SPN && n > 0; i++) {
        c = fx.spr[i]; if (c.on) continue; n--; c.on = true; c.scr = !!o.scr; c.x = o.x; c.y = o.y; var a = rand(a0, a1) * Math.PI / 180, sp = rand(o.speed[0], o.speed[1]);
        c.vx = Math.cos(a) * sp; c.vy = Math.sin(a) * sp; c.rot = rand(0, TAU); c.vr = o.spin ? rand(-o.spin, o.spin) * Math.PI / 180 : 0; c.age = 0; c.life = rand(o.life[0], o.life[1]); c.fade = o.fade || 250;
        c.sc = (o.scale || 1) * rand(0.85, 1.15); c.grav = o.grav === undefined ? 600 : o.grav; c.drag = o.drag === undefined ? 0.6 : o.drag;
        c.q = o.keys.length > 1 && q ? uimg(o.keys[(Math.random() * o.keys.length) | 0]) || q : q; c.col = o.colors ? o.colors[(Math.random() * o.colors.length) | 0] : '#FFD21F';
      }
    };
    function drawSprites(ctx, v, scr) {
      for (var i = 0; i < SPN; i++) {
        var c = fx.spr[i]; if (!c.on || c.scr !== scr) continue; var a = Math.min(1, (c.life - c.age) / c.fade); setV(ctx, v); ctx.globalAlpha = a < 0 ? 0 : a;
        ctx.translate(c.x, c.y); ctx.rotate(c.rot); ctx.scale(c.sc, c.sc);
        if (c.q) { var f = c.q.f, w = f.w / 2, h = f.h / 2; ctx.drawImage(c.q.img, f.x, f.y, f.w, f.h, -w / 2, -h / 2, w, h); } else { ctx.fillStyle = c.col; ctx.strokeStyle = NAVY; ctx.lineWidth = 1.5; ctx.fillRect(-5, -3, 10, 6); ctx.strokeRect(-5, -3, 10, 6); }
      }
      ctx.globalAlpha = 1;
    }
    fx.updateHero = function (g, rd) {
      var i, c, dt = g / 1000;
      if (fx.go && fx.go.started) fx.go.t += g;
      for (i = 0; i < SPN; i++) { c = fx.spr[i]; if (!c.on) continue; c.age += g; if (c.age >= c.life) { c.on = false; continue; } c.vy += c.grav * dt; c.vx *= Math.max(0, 1 - c.drag * dt); c.vy *= Math.max(0, 1 - c.drag * dt * 0.5); c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt; }
      if (fx.aim) fx.aim.t += rd;
      if (fx.crownPop) { fx.crownPop.age += g; if (fx.crownPop.age >= fx.crownPop.dur) fx.crownPop = null; }
    };

    // ---- 최고 단계 합치기: merge_max_clear
    fx.maxClear = function (x, y, jellies, pts) {
      fx.emit('merge_max_clear', { x: x, y: y });
      fx.hitStop(MX.hit_stop_frames); fx.shake.kick(MX.shake.amp_px, MX.shake.duration_ms, MX.shake.freq_hz);
      fx.screenFlashNow(MX.screen_flash.color, MX.screen_flash.alpha, MX.screen_flash.duration_ms); fx.flash(x, y, MX.flash.radius_px, MX.flash.alpha, MX.flash.duration_ms);
      MX.rings.forEach(function (R) { fx.ring({ x: x, y: y, r0: 30, r1: R.r1_px, w0: R.w0, w1: 0, a0: 1, a1: 0, dur: R.duration_ms, ease: 'easeOutCubic', color: R.color, delay: R.delay_ms, force: true }); });
      var P = MX.particles; fx.burst({ x: x, y: y, count: P.count, speed: [200, 520], life: [600, 1000], size: [9, 3], colors: cfg.palette.confetti.concat([cfg.palette.gold]), shapes: ['rect', 'star'], grav: 700, drag: 0.8, spin: 600, asp: 0.6 });
      var S = MX.shards, shardKeys = S.art.filter(function (k) { return uimg(k); }); if (!shardKeys.length) shardKeys = S.fallback; fx.spriteBurst({ x: x, y: y, count: S.count, keys: shardKeys, speed: S.speed_px_s, angle: [-180, 0], life: S.life_ms, spin: S.spin_deg_s[1], grav: S.gravity_px_s2, drag: S.drag, scale: S.scale, fade: S.fade_last_ms, colors: [cfg.palette.gold, '#fff3b0'] });
      var K = MX.sparkle, spKeys = uimg(K.art) ? [K.art] : K.fallback; fx.spriteBurst({ x: x, y: y, count: K.count, keys: spKeys, speed: K.speed_px_s, life: K.life_ms, spin: 200, grav: K.gravity_px_s2, drag: 1.5, scale: K.scale, fade: 300, cap: SPN });
      var pp = MX.popup; fx.popup('+' + (pts === undefined ? 500 : pts), x, y - 20, pp.font_px, pp.color, { dur: pp.duration_ms, rise: pp.rise_px, peak: pp.peak, scaleMs: 200, ease: 'easeOutCubic' });
      fx.crownPop = { x: x, y: y - 30, age: 0, dur: MX.crown_pop.ms };
      (jellies || []).forEach(function (n) { var dx = n.x - x, dy = n.y - y, d = Math.sqrt(dx * dx + dy * dy); if (d < 220) { n.wob.kick(0.8); n.sq.kick(0.15, Math.atan2(dy, dx)); } });
    };

    // ---- 폭탄 조준 (bomb_aim) / 이월 (bomb_carryover)
    fx.aim = null; fx.carry = null; fx.crownPop = null;
    fx.bombAim = function (x, y, radius) {
      var A = BM.aim; fx.aim = { x: x, y: y, s: A.appear_scale_from, a: 0, t: 0, R: radius || 0 }; fx.emit('bomb_aim', { phase: 'start' });
      fx.tw.to(fx.aim, { s: 1, a: 1 }, A.appear_ms, { ease: A.appear_ease, back: 1.7, real: true, from: { s: A.appear_scale_from, a: 0 } });
    };
    fx.bombAimMove = function (x, y) { if (fx.aim) { fx.aim.x = x; fx.aim.y = y; } };
    /** 손을 뗌: 조준점을 돌려주고 링을 80ms에 걷음. 호출 측이 이 좌표로 fx.bombDetonate */
    fx.bombAimRelease = function () {
      var a = fx.aim; if (!a) return null; var pos = { x: a.x, y: a.y }; fx.emit('bomb_aim', { phase: 'end' });
      fx.tw.to(a, { a: 0, s: 0.7 }, BM.aim.release_fade_ms, { ease: 'easeInQuad', real: true, done: function () { if (fx.aim === a) fx.aim = null; } }); a.rel = true; return pos;
    };
    /** 조준점 정중앙에서 폭발(시그니처와 동일한 explosion_burst 연출) */
    /** 산 폭탄 폭발(기본 purchased=true → bomb_detonate{cleared} 발행 + 강한 연출). opts: {purchased, clear:[젤리], cleared:n, onClearStart, onClearDone, pointsEach(number|fn(j)), totalPoints}. 무료 폭발 젤리는 fx.explosionBurst(opts 없음) */
    fx.bombDetonate = function (x, y, jellies, applyImpulse, radius, opts) { opts = Object.assign({ purchased: true }, opts || {}); fx.explosionBurst(x, y, cfg.explosion_jelly.radius_px, jellies, applyImpulse, radius, opts); };
    // ---- 산 폭탄 젤리 소거 연출 (소리 이벤트 없음: bomb_detonate 가 담당)
    fx.clearing = [];
    /** 반경 R(중심거리) 안, 단계 <= maxTier(기본 6)인 일반 젤리만. 폭탄/폭발 젤리/이미 소거 중인 젤리/센티널(tier 없음) 제외 */
    fx.bombClearTargets = function (x, y, jellies, R, maxTier) { var mt = maxTier || BM.clear.max_tier_default, out = []; (jellies || []).forEach(function (n) { if (typeof n.tier !== 'number' || n.explosive || n.playerBomb || n.clearing || n.tier > mt) return; if (Math.hypot(n.x - x, n.y - y) <= R) out.push(n); }); return out; };
    /** list 의 젤리를 폭발 중심에서 바깥으로 20ms/링 스태거로: 확대 1.15(70ms)→0(110ms) + 색 퍼프 + 작은 점수 팝업. 최대 ~320ms, 실시간 트윈. 호출 측: onClearStart(j)에서 물리 바디 제거(시각은 fx.clearing 으로 계속 그림), onClearDone(j) 에서 시각 제거 */
    fx.bombClear = function (x, y, list, o) {
      o = o || {}; var C = BM.clear, n = list.length; if (!n) return 0;
      var order = list.map(function (j) { return { j: j, d: Math.hypot(j.x - x, j.y - y) }; }).sort(function (a, b) { return a.d - b.d; });
      var PF = C.puff, PP = C.popup, per = clamp(Math.round(PF.budget_total / n), PF.per_jelly[0], PF.per_jelly[1]), tinyMax = Math.min(PP.max_individual, Math.max(0, fx.q.popups_max - 1));
      if (o.totalPoints) { var TP = C.total_popup; fx.popup('+' + fmt0(o.totalPoints), x, y - 30, TP.font_px, TP.color, { dur: TP.duration_ms, rise: TP.rise_px, peak: TP.peak, scaleMs: 160, ease: 'easeOutCubic' }); }
      var BD = (fx.tune && fx.tune.fx && fx.tune.fx.bomb_destroy) || { staggerMs: 40, durationMs: 280 };
      var upMs = Math.max(40, Math.round(BD.durationMs * 0.28)), downMs = Math.max(40, BD.durationMs - upMs);
      order.forEach(function (it, i) {
        var j = it.j, px = j.x, py = j.y, T = cfg.tierList[j.tier - 1].colors, delay = i * BD.staggerMs;
        j.clearing = true; fx.clearing.push(j); if (o.onClearStart) o.onClearStart(j);
        fx.tw.add({ delay: delay, dur: 0, real: true, done: function () { fx.emit('bomb_destroy', { index: i, tier: j.tier }); } });
        fx.tw.add({ delay: delay, dur: upMs, real: true, ease: C.up_ease, update: function (e) { j.scale = lerp(1, C.up_scale, e); j.ex = lerp(1, C.squash_up.ex, e); j.ey = lerp(1, C.squash_up.ey, e); },
          done: function () {
            if (j.face) j.face.set(C.face, 300);
            fx.burst({ x: px, y: py, count: per, speed: PF.speed_px_s, life: PF.life_ms, size: PF.size_px, colors: [T.base, T.light], shapes: ['blob'], grav: PF.gravity_px_s2, drag: PF.drag });
            var pts = typeof o.pointsEach === 'function' ? o.pointsEach(j) : o.pointsEach; if (pts && i < tinyMax) fx.popup('+' + fmt0(pts), px, py - j.r * 0.5, PP.font_px, PP.color, { dur: PP.duration_ms, rise: PP.rise_px, peak: 1.1, scaleMs: 70, ease: 'easeOutCubic' });
            fx.tw.add({ dur: downMs, real: true, ease: C.down_ease, update: function (e) { j.scale = lerp(C.up_scale, 0, e); j.ex = lerp(C.squash_up.ex, C.squash_down.ex, e); j.ey = lerp(C.squash_up.ey, C.squash_down.ey, e); },
              done: function () { j.scale = 0; j.ex = j.ey = 1; var k = fx.clearing.indexOf(j); if (k >= 0) fx.clearing.splice(k, 1); if (o.onClearDone) o.onClearDone(j); } });
          } });
      });
      return n;
    };
    function fmt0(v) { return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
    function drawAim(ctx, v) {
      var a = fx.aim, A = BM.aim; if (!a || a.a < 0.01) return; var pulse = 1 + A.pulse_amp * Math.sin(a.t / 1000 * TAU * A.pulse_hz), R = a.R || E.explosion.burst.blast_radius_px, q = uimg(A.art);
      setV(ctx, v); ctx.translate(a.x, a.y); ctx.globalAlpha = a.a;
      if (fx.v7 && fx.v7.drawBombZone) fx.v7.drawBombZone(ctx, a, pulse, R);
      if (A.blast_preview && !q) { ctx.save(); ctx.globalAlpha = a.a * A.blast_preview.alpha; ctx.setLineDash(A.blast_preview.dash_px); ctx.lineDashOffset = -a.t * 0.02; ctx.strokeStyle = NAVY; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, R * (0.97 + 0.03 * pulse), 0, TAU); ctx.stroke(); ctx.strokeStyle = '#FF8A1F'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.restore(); }
      var s = a.s;
      if (q) { var po = uimg(A.parts.outer), pi = uimg(A.parts.inner), pd = uimg(A.parts.dot);
        if (po && pi && pd) { var DR = q.f.stroke_outer_radius || po.f.stroke_outer_radius || q.f.drawn_radius || po.f.drawn_radius || A.art_radius_px, kR = R / DR, ph = a.t / 1000 * TAU * A.pulse_hz, so = s * kR, si = s * kR * (1 + A.pulse_amp * Math.sin(ph)), sd = s * kR; ctx.save(); ctx.rotate(a.t / 1000 * A.outer_spin_deg_s * Math.PI / 180); drawFrame(ctx, po, 0, 0, so, so); ctx.restore(); drawFrame(ctx, pi, 0, 0, si, si); drawFrame(ctx, pd, 0, 0, sd, sd); }
        else { var DR1 = q.f.stroke_outer_radius || q.f.drawn_radius || A.art_radius_px; drawFrame(ctx, q, 0, 0, s * R / DR1, s * R / DR1); } }
      else { var r = A.reticle_radius_px * s; ctx.lineCap = 'round'; ctx.strokeStyle = NAVY; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke(); ctx.strokeStyle = '#FF8A1F'; ctx.lineWidth = 4.5; ctx.stroke();
        for (var k = 0; k < 4; k++) { var an = k * Math.PI / 2; ctx.strokeStyle = NAVY; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(Math.cos(an) * (r - 7), Math.sin(an) * (r - 7)); ctx.lineTo(Math.cos(an) * (r + 9), Math.sin(an) * (r + 9)); ctx.stroke(); ctx.strokeStyle = '#FFD21F'; ctx.lineWidth = 3.5; ctx.stroke(); }
        ctx.fillStyle = '#FF4D4D'; ctx.strokeStyle = NAVY; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, TAU); ctx.fill(); ctx.stroke(); }
      ctx.globalAlpha = 1; ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    fx.bombCarryover = function (x, y) {
      var C = BM.carryover, c = fx.carry = { x: x, y: y, s: 0, a: 1 }; fx.emit('bomb_carryover');
      fx.tw.add({ dur: C.pop_ms, update: function (e, k) { c.s = k < 0.6 ? lerp(C.scale[0], C.scale[1], Easing.easeOutQuad(k / 0.6)) : lerp(C.scale[1], C.scale[2], Easing.easeInOutSine((k - 0.6) / 0.4)); } });
      fx.tw.add({ delay: C.pop_ms + C.hold_ms, dur: C.fade_ms, ease: 'easeInQuad', update: function (e) { c.a = 1 - e; }, done: function () { if (fx.carry === c) fx.carry = null; } });
      fx.spriteBurst({ x: x, y: y, count: C.sparkles, keys: uimg('fx_gold_sparkle') ? ['fx_gold_sparkle'] : ['ui_hs_star_s'], speed: [60, 140], life: [350, 550], spin: 200, grav: 0, drag: 2, scale: 0.7, fade: 200, scr: true, cap: SPN });
    };
    function drawCarry(ctx, v) {
      var c = fx.carry; if (!c || c.s <= 0.01) return; var q = uimg(BM.carryover.art); setV(ctx, v); ctx.translate(c.x, c.y); ctx.scale(c.s, c.s); ctx.globalAlpha = c.a;
      if (q) drawFrame(ctx, q, 0, 0, 1, 1);
      else { var b = uimg('ui_badge_count'), ic = uimg('ui_icon_boom'); if (b) drawFrame(ctx, b, 0, 0, 1.5, 1.5); else { ctx.fillStyle = '#ff4f9a'; rr(ctx, -45, -20, 90, 40, 20); ctx.fill(); }
        if (ic) drawFrame(ctx, ic, -22, 0, 0.62, 0.62); textF(ctx, 'x1', 16, 1, 19, '#fff', NAVY); }
      ctx.globalAlpha = 1; ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    function drawCrownPop(ctx, v) {
      var p = fx.crownPop, C = MX.crown_pop; if (!p) return; var k = p.age / p.dur, q = uimg(C.art); if (!q) return; var sc = C.scale * (k < 0.25 ? lerp(0.2, 1.1, Easing.easeOutBack(k / 0.25)) : lerp(1.1, 1, Easing.easeOutQuad((k - 0.25) / 0.75)));
      setV(ctx, v); ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3; drawFrame(ctx, q, p.x, p.y - C.rise_px * Easing.easeOutCubic(k), sc, sc, true); ctx.globalAlpha = 1; ctx.setTransform(1, 0, 0, 1, 0, 0);
    }

    // ---- 게임오버 카드(청1 아트) — 연출 스케줄
    function heroOK() { return !!(fx.ui && HC && ['ui_card', 'ui_card_gold', 'ui_ribbon', 'ui_hs_ribbon', 'ui_hs_crown', 'ui_hs_burst', 'ui_btn_continue_ad_n', 'ui_btn_retry_lbl_n', 'ui_btn_retry_lbl_big_n', 'ui_btn_coin_ad_n', 'ui_badge_count'].every(function (k) { return uimg(k); })); }
    function heroKeys(mode) { return mode === 'nocontinue' ? { p: 'ui_btn_retry_lbl_big', s: 'ui_btn_coin_ad', ids: ['retry', 'coin'], pt: 'retry', st: 'coin' } : { p: 'ui_btn_continue_ad', s: 'ui_btn_retry_lbl_big', ids: ['continue', 'retry'], pt: 'continue', st: 'retry' }; }
    function scheduleHero(go, t0, onDone, score, isBest) {
      var B = HC.buttons, HN = HC.newbest, lay = HC.layout[go.mode], cu = HC.countup, lastTick = 0;
      var A = go.A = { card: { s: HC.card.scale_from, a: 0 }, rays: { s: HN.rays.scale_from, a: 0 }, crown: { dy: -HN.crown.drop_from_px, sx: 1, sy: 1, a: 0, landed: false }, ribbon: { sx: 0, a: 0, ta: 0 } };
      go.btn = [{ s: 0, a: 0, press: 1, down: false }, { s: 0, a: 0, press: 1, down: false }]; go.badge = { s: 0 }; go.started = false; go.t = 0; go.ready = false; go.scoreStr = '0'; go.scoreGold = 0;
      fx.tw.add({ delay: t0, dur: 0, done: function () { go.started = true; go.t = 0; } });
      fx.tw.add({ delay: t0, dur: HC.card.pop_ms, ease: HC.card.ease, back: HC.card.overshoot, update: function (e) { A.card.s = lerp(HC.card.scale_from, 1, e); } });
      fx.tw.add({ delay: t0, dur: HC.card.alpha_ms, ease: 'easeOutQuad', update: function (e) { A.card.a = e; go.panelA = e; } }); fx.tw.after(t0, function () { fx.emit('panel_show'); });
      fx.tw.add({ delay: t0 + cu.delay_ms, dur: cu.duration_ms, ease: cu.ease, update: function (e, k) { go.score = Math.round(score * e); go.scoreStr = fmt(go.score); var t = k * cu.duration_ms; if (t - lastTick >= cu.tick_every_ms) { lastTick = t; fx.emit('score_tick'); } },
        done: function () { go.score = score; go.scoreStr = fmt(score); if (isBest) heroHighlight(go, lay); go.countDone = true; hintStart(go); } });
      [0, 1].forEach(function (i) { var at = t0 + (i ? B.secondary_at_ms : B.primary_at_ms); fx.tw.add({ delay: at, dur: B.pop_ms, ease: B.ease, back: B.overshoot, update: function (e, k) { go.btn[i].s = lerp(B.scale_from, 1, e); go.btn[i].a = Math.min(1, k * 4); } }); fx.tw.after(at, function () { fx.emit('go_button_pop'); }); });
      if (lay.badge) { fx.tw.add({ delay: t0 + B.badge_at_ms, dur: B.badge_pop_ms, update: function (e, k) { go.badge.s = k < 0.6 ? lerp(B.badge_scale[0], B.badge_scale[1], Easing.easeOutQuad(k / 0.6)) : lerp(B.badge_scale[1], B.badge_scale[2], Easing.easeInOutSine((k - 0.6) / 0.4)); } }); fx.tw.after(t0 + B.badge_at_ms, function () { fx.emit('badge_pop'); }); }
      fx.tw.after(t0 + B.ready_ms, function () { go.ready = true; if (onDone) onDone(); });
      if (go.mode !== 'newbest') return;
      var R = HN.rays, Cr = HN.crown, Rb = HN.ribbon, St = HN.stars, Cf = HN.confetti;
      fx.tw.add({ delay: t0 + R.at_ms, dur: R.in_ms, ease: 'easeOutCubic', update: function (e) { A.rays.s = lerp(R.scale_from, 1, e); A.rays.a = e; } });
      fx.tw.add({ delay: t0 + Cr.drop_at_ms, dur: Cr.drop_ms, ease: Cr.ease, update: function (e, k) { A.crown.dy = lerp(-Cr.drop_from_px, 0, e); A.crown.a = Math.min(1, k * 6); },
        done: function () { A.crown.landed = true; fx.tw.add({ dur: Cr.squash.ms, ease: Cr.squash.ease, update: function (e) { A.crown.sx = lerp(Cr.squash.sx, 1, e); A.crown.sy = lerp(Cr.squash.sy, 1, e); } });
          fx.shake.kick(Cr.shake.amp_px, Cr.shake.ms, Cr.shake.hz); fx.emit('hs_crown_land'); fx.burst({ x: 180, y: lay.crown_y - 60, count: 8, speed: [60, 180], life: [300, 500], size: [8, 0], colors: [cfg.palette.gold, '#ffffff'], shapes: ['star'], add: false }); } });
      fx.tw.add({ delay: t0 + Rb.at_ms, dur: Rb.unfurl_ms, ease: Rb.ease, back: Rb.overshoot, update: function (e, k) { A.ribbon.sx = e; A.ribbon.a = Math.min(1, k * 5); A.ribbon.ta = clamp((k - Rb.text_fade_from) / (1 - Rb.text_fade_from), 0, 1); } }); fx.tw.after(t0 + Rb.at_ms, function () { fx.emit('hs_ribbon'); });
      (lay.stars || []).forEach(function (s, i) { fx.tw.after(t0 + St.first_at_ms + i * St.stagger_ms, function () { fx.emit('hs_star'); }); });
      var keys = ['ui_hs_confetti_a', 'ui_hs_confetti_b', 'ui_hs_confetti_c', 'ui_hs_confetti_d'];
      Cf.bursts.forEach(function (b, bi) { fx.tw.after(t0 + b.at_ms, function () { if (bi === 0) fx.emit('hs_confetti'); fx.spriteBurst({ x: 180, y: lay.crown_y - 40, count: Math.round(fx.q.confetti_count * b.frac), keys: keys, speed: Cf.speed_px_s, angle: b.angle_deg, life: Cf.life_ms, spin: Cf.spin_deg_s[1], grav: Cf.gravity_px_s2, drag: Cf.drag, scale: Cf.size_scale, fade: Cf.fade_last_ms, scr: true }); }); });
    }
    function heroHighlight(go, lay) {
      var Hh = HC.newbest.highlight; fx.emit('new_highscore');
      fx.tw.to(go, { scoreGold: 1 }, 120, { ease: 'easeOutQuad' });
      fx.tw.add({ dur: Hh.ms, ease: Hh.ease, update: function (e, k) { go.scorePulse = k < 0.5 ? lerp(Hh.pulse[0], Hh.pulse[1], Easing.easeOutQuad(k / 0.5)) : lerp(Hh.pulse[1], Hh.pulse[2], Easing.easeOutBack((k - 0.5) / 0.5)); }, done: function () { go.scorePulse = 1; } });
      fx.burst({ x: 180, y: lay.score_y, count: Hh.sparkles, speed: [80, 200], life: [400, 700], size: [9, 0], colors: [cfg.palette.gold, '#ffffff'], shapes: ['star'], add: false });
    }
    // 광고 꺼짐(rewarded===false)으로 버튼 하나가 숨으면 남은 버튼을 두 자리의 가운데로 모은다
    function goHidden(go, K, i) { return go.rewarded === false && (K.ids[i] === 'continue' || K.ids[i] === 'coin'); }
    function goBtnY(go, K, lay, i) { var y0 = lay.primary_y, y1 = lay.secondary_y; if (goHidden(go, K, 0) !== goHidden(go, K, 1)) return (y0 + y1) / 2; return i ? y1 : y0; }
    fx.goHit = function (x, y) {
      var go = fx.go; if (!go || !go.A || !go.ready) return null; var K = heroKeys(go.mode), lay = HC.layout[go.mode];
      for (var i = 0; i < 2; i++) { if (K.ids[i] === 'coin') continue; if (go.rewarded === false && K.ids[i] === 'continue') continue; var f = fx.ui.P.frames[(i ? K.s : K.p) + '_n'], sc = i ? lay.secondary_scale : lay.primary_scale, cy = goBtnY(go, K, lay, i), w = f.w / 4 * sc + 6, h = f.h / 4 * sc + 6; if (Math.abs(x - 180) <= w && Math.abs(y - cy) <= h) return { idx: i, id: K.ids[i] }; }
      return null;
    };
    fx.goPress = function (idx) { var b = fx.go && fx.go.btn[idx]; if (!b) return; b.down = true; fx.tw.to(b, { press: HC.buttons.press.scale }, HC.buttons.press.ms, { ease: 'easeOutQuad', real: true }); fx.emit('button_press'); };
    fx.goRelease = function (idx) { var b = fx.go && fx.go.btn[idx]; if (!b) return; b.down = false; fx.tw.to(b, { press: 1 }, HC.buttons.release.ms, { ease: HC.buttons.release.ease, back: 1.7, real: true }); };
  // ---- 런 시작 전 폭탄 제안 카드(prerun_offer_show): 카드 팝 + 버튼 2개 순차 팝 + 눌림(70ms)
    var PR = E.prerun; fx.pre = null;
    function preHidden(pr, i) { return pr.rewarded === false && PR.buttons.ids[i] === 'bomb_ad'; }
    function preBtnY(pr, i) { var Y = PR.buttons.y; if (preHidden(pr, 0) !== preHidden(pr, 1)) return (Y[0] + Y[1]) / 2; return Y[i]; }
    fx.prerunOffer = function (o) {
      o = o || {}; var P = PR, pr = fx.pre = { t: 0, card: { s: P.card.scale_from, a: 0 }, btn: [{ s: 0, a: 0, press: 1, down: false }, { s: 0, a: 0, press: 1, down: false }], ready: false, lb: o.labels || P.labels };
      fx.emit('prerun_offer_show');
      fx.tw.add({ dur: P.card.pop_ms, ease: P.card.ease, back: P.card.overshoot, update: function (e, k) { pr.card.s = lerp(P.card.scale_from, 1, e); pr.card.a = Math.min(1, k * 4); } });
      [0, 1].forEach(function (i) { var at = P.buttons.at_ms + i * P.buttons.stagger_ms; fx.tw.add({ delay: at, dur: P.buttons.pop_ms, ease: P.buttons.ease, back: P.buttons.overshoot, update: function (e, k) { pr.btn[i].s = lerp(P.buttons.scale_from, 1, e); pr.btn[i].a = Math.min(1, k * 4); } }); fx.tw.after(at, function () { fx.emit('go_button_pop'); }); });
      fx.tw.after(P.ready_ms, function () { pr.ready = true; });
    };
    fx.prerunHide = function () { var pr = fx.pre; if (!pr) return; fx.tw.to(pr.card, { s: 0.9, a: 0 }, 150, { ease: 'easeInQuad', real: true, done: function () { if (fx.pre === pr) fx.pre = null; } }); pr.ready = false; };
    fx.prerunHit = function (x, y) {
      var pr = fx.pre; if (!pr || !pr.ready) return null; var P = PR;
      for (var i = 0; i < 2; i++) { if (pr.rewarded === false && P.buttons.ids[i] === 'bomb_ad') continue; var f = fx.ui.P.frames[P.buttons.keys[i] + '_n'], w = f.w / 4 * P.buttons.scale + 6, h = f.h / 4 * P.buttons.scale + 6; if (Math.abs(x - 180) <= w && Math.abs(y - preBtnY(pr, i)) <= h) return { idx: i, id: P.buttons.ids[i] }; }
      return null;
    };
    fx.prerunPress = function (idx) { var b = fx.pre && fx.pre.btn[idx]; if (!b) return; b.down = true; fx.tw.to(b, { press: HC.buttons.press.scale }, HC.buttons.press.ms, { ease: 'easeOutQuad', real: true }); fx.emit('button_press'); };
    fx.prerunRelease = function (idx) { var b = fx.pre && fx.pre.btn[idx]; if (!b) return; b.down = false; fx.tw.to(b, { press: 1 }, HC.buttons.release.ms, { ease: HC.buttons.release.ease, back: 1.7, real: true }); };
    fx.drawPrerun = function (ctx, v) {
      var pr = fx.pre, P = PR, q = uimg('ui_card'); if (!pr || !q) return; pr.t += 0; var f = q.f, cy = P.card.y + P.card.h / 2;
      setV(ctx, v); ctx.save(); ctx.globalAlpha = pr.card.a; ctx.translate(180, cy); ctx.scale(pr.card.s, pr.card.s);
      nineSlice(ctx, q.img, f, { L: f.sl[0], T: f.sl[1], R: f.sl[2], B: f.sl[3] }, -P.card.w / 2, -P.card.h / 2, P.card.w, P.card.h); textF(ctx, pr.lb.title, 0, P.card.title_y - cy, 17, NAVY, null, 800, 250); ctx.restore();
      if (pr.decorate) pr.decorate(ctx);
      var full = !!pr.bombFull;
      for (var i = 0; i < 2; i++) { if (pr.rewarded === false && P.buttons.ids[i] === 'bomb_ad') continue; var b = pr.btn[i]; if (b.s < 0.01) continue; var kq = uimg(P.buttons.keys[i] + (!full && b.down ? '_p' : '_n')); if (!kq) continue; var sc = P.buttons.scale * b.s * (full ? 1 : b.press), lo = P.buttons.label[i];
        ctx.save(); ctx.globalAlpha = b.a * (full ? 0.42 : 1); ctx.translate(180, preBtnY(pr, i)); ctx.scale(sc, sc); drawFrame(ctx, kq, 0, 0, 1, 1); frameLabel(ctx, kq, pr.lb[i ? 'coin' : 'ad'], b.down && !full, '#fff', NAVY, 0.78, { maxPx: lo && lo.maxPx }); ctx.restore(); }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };
    fx.drawGameOverArt = function (ctx, v) {
      var go = fx.go, A = go.A, L = HC.layout, lay = L[go.mode], LB = go.lb || HC.labels[go.lang] || HC.labels.en, nb = go.mode === 'newbest', HN = HC.newbest, K = heroKeys(go.mode), i, q, f;
      if (!go.started) return; var cardW = L.card.w, cy = lay.y + lay.h / 2;
      setV(ctx, v);
      if (nb && A.rays.a > 0.01 && (q = uimg('ui_hs_burst'))) { ctx.save(); ctx.globalAlpha = A.rays.a * lerp(HN.rays.alpha[0], HN.rays.alpha[1], 0.5 + 0.5 * Math.sin(go.t / 1000 * TAU * HN.rays.pulse_hz)); ctx.translate(180, lay.burst_y); ctx.rotate(go.t / 1000 * HN.rays.rot_deg_s * Math.PI / 180); ctx.scale(A.rays.s * lay.burst_scale, A.rays.s * lay.burst_scale); var bf = q.f; ctx.drawImage(q.img, bf.x, bf.y, bf.w, bf.h, -bf.w / 4, -bf.h / 4, bf.w / 2, bf.h / 2); ctx.restore(); }
      // 카드 + 정적 텍스트(카드 팝 스케일에 같이 묶임)
      ctx.save(); ctx.globalAlpha = A.card.a; ctx.translate(180, cy); ctx.scale(A.card.s, A.card.s);
      q = uimg(nb ? 'ui_card_gold' : 'ui_card'); f = q.f; nineSlice(ctx, q.img, f, { L: f.sl[0], T: f.sl[1], R: f.sl[2], B: f.sl[3] }, -cardW / 2, -lay.h / 2, cardW, lay.h);
      if (!nb) { var rq = uimg('ui_ribbon'); drawFrame(ctx, rq, 0, lay.ribbon_y - cy, lay.ribbon_scale, lay.ribbon_scale); textF(ctx, LB.title, 0, lay.ribbon_y - cy - 1, 24, '#fff', NAVY, 800, 150); }
      textF(ctx, LB.score, 0, lay.label_y - cy, 14, nb ? '#8a6a1f' : '#8a7f9a', null, 700);
      ctx.save(); ctx.translate(0, lay.score_y - cy); ctx.scale(go.scorePulse, go.scorePulse);
      if (nb) textF(ctx, go.scoreStr, 0, 0, 52, hexMix('#ffffff', HC.newbest.highlight.color, go.scoreGold), NAVY, 800, 250); else textF(ctx, go.scoreStr, 0, 0, 52, NAVY, null, 800, 250);
      ctx.restore();
      if (!nb) { var ci = uimg('ui_icon_crown'); if (ci) drawFrame(ctx, ci, -50, lay.best_y - cy, 0.5, 0.5); textF(ctx, fmt(go.best), 14, lay.best_y - cy, 19, '#8a7f9a', null, 700); }
      if (go.hintText && go.hint && go.hint.a > 0.01) { var HT = HC.hint, hy = nb ? lay.score_y + HT.y_below_score_px_newbest : lay.best_y + HT.y_below_best_px; ctx.save(); ctx.globalAlpha = A.card.a * go.hint.a; textF(ctx, go.hintText, 0, hy - cy + go.hint.dy, HT.font_px, HT.color, HT.stroke, 800, HT.max_w_px); ctx.restore(); }
      ctx.restore();
      // 왕관(위에서 낙하 → 착지 스쿼시 → 살짝 흔들) / 리본(좌우로 펼침) / 별 반짝
      if (nb) {
        if (go.A.crown.a > 0.01 && (q = uimg('ui_hs_crown'))) { var cr = HN.crown, wob = A.crown.landed ? Math.sin(go.t / 1000 * TAU * cr.wobble.hz) * cr.wobble.deg * Math.PI / 180 : 0; ctx.save(); ctx.globalAlpha = A.crown.a; ctx.translate(180, lay.crown_y + A.crown.dy); ctx.rotate(wob); drawFrame(ctx, q, 0, 0, lay.crown_scale * A.crown.sx, lay.crown_scale * A.crown.sy, true); ctx.restore(); }
        if (A.ribbon.a > 0.01 && (q = uimg('ui_hs_ribbon'))) { ctx.save(); ctx.globalAlpha = A.ribbon.a; ctx.translate(180, lay.ribbon_y); ctx.scale(Math.max(0.001, A.ribbon.sx) * lay.ribbon_scale, lay.ribbon_scale); drawFrame(ctx, q, 0, 0, 1, 1); ctx.globalAlpha = A.ribbon.a * A.ribbon.ta; frameLabel(ctx, q, LB.best, false, '#fff', NAVY, 0.8, HN.ribbon.label); ctx.restore(); }
        var st = lay.stars || [], St = HN.stars; for (i = 0; i < st.length; i++) { var age = go.t - (St.first_at_ms + i * St.stagger_ms); if (age < 0) continue; var u = (age % St.loop_ms) / St.twinkle_ms; if (u > 1) continue; var sq2 = uimg(st[i].key); if (!sq2) continue; var ss = Math.sin(Math.PI * u) * st[i].s; ctx.save(); ctx.translate(st[i].x, st[i].y); ctx.rotate(u * St.rot_deg * Math.PI / 180); drawFrame(ctx, sq2, 0, 0, ss, ss); ctx.restore(); }
      }
      // 버튼 2개 (+ 뱃지)
      for (i = 0; i < 2; i++) {
        if (K.ids[i] === 'coin') continue; if (go.rewarded === false && K.ids[i] === 'continue') continue;
        var b = go.btn[i]; if (b.s < 0.01) continue; var key = i ? K.s : K.p, kq = uimg(key + (b.down ? '_p' : '_n')), sc = (i ? lay.secondary_scale : lay.primary_scale) * b.s * b.press, by = goBtnY(go, K, lay, i);
        if (i === 0 && go.mode !== 'nocontinue' && go.ready) sc *= 1 + HC.buttons.pulse.amp * clamp((go.t - HC.buttons.ready_ms) / HC.buttons.pulse.ramp_ms, 0, 1) * Math.sin(go.t / 1000 * TAU * HC.buttons.pulse.hz);
        ctx.save(); ctx.globalAlpha = b.a; ctx.translate(180, by); ctx.scale(sc, sc); drawFrame(ctx, kq, 0, 0, 1, 1); frameLabel(ctx, kq, LB[i ? K.st : K.pt], b.down, '#fff', NAVY, 0.78, { extR: (HC.buttons.label_ext_right_px || {})[key], maxPx: (HC.buttons.label_max_px || {})[key] });
        if (i === 0 && lay.badge && go.badge.s > 0.01 && (q = uimg(go.mode === 'continue' || nb ? 'ui_badge_count' : 'ui_badge_count_off'))) { ctx.save(); ctx.translate(lay.badge.dx, lay.badge.dy); ctx.scale(go.badge.s, go.badge.s); drawFrame(ctx, q, 0, 0, 1, 1); frameLabel(ctx, q, '1/1', false, '#fff', NAVY, 0.85); ctx.restore(); }
        ctx.restore();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
    };

    // ---- 게임오버 / 신기록
    fx.gameOver = function (jellies, score, best, onDone, opts) {
      var G = E.gameover, n = jellies.length, isBest = score > best, st = Math.min(G.cascade.stagger_ms, G.cascade.max_total_ms / Math.max(1, n)), casc = st * n, partsLeft = G.cascade.particles_total_cap;
      var go = fx.go = { panelY: G.overlay.panel.slide_from_y_px, panelA: 0, score: 0, target: score, best: best, isBest: isBest, btn: [0, 0], banner: 0, scorePulse: 1, active: true }; opts = opts || {}; go.lang = opts.lang || 'ko'; go.lb = opts.labels || null; go.hintText = opts.hint || null; go.hintShown = false; go.countDone = false; go.hint = { a: 0, dy: 0 }; go.mode = isBest ? 'newbest' : (opts.mode || (opts.canContinue === false ? 'nocontinue' : (best <= 0 || score >= best * 0.7 ? 'continue' : 'nocontinue'))); var heroArt = opts.art !== false && heroOK(); fx.dangerReset();
      fx.emit('game_over');
      jellies.forEach(function (j) { fx.tw.to(j, { gray: G.freeze.tint_gray_to }, G.freeze.duration_ms, { ease: 'easeOutQuad' }); j.face.set('sad', 99999); });
      fx.shake.kick(2, 160, 30);
      var order = jellies.slice().sort(function (a, b) { return a.y - b.y; });
      order.forEach(function (j, i) {
        var d = G.cascade.start_ms + i * st;
        fx.tw.add({ delay: d, dur: 0, done: function () {
          var s = G.cascade.scale_curve; fx.tw.to(j, { scale: s[0].to }, s[0].ms, { ease: s[0].ease, done: function () { fx.tw.to(j, { scale: 0 }, s[1].ms, { ease: s[1].ease }); } });
          var c = Math.min(G.cascade.particles_each, partsLeft); partsLeft -= c; if (c > 0) fx.burst({ x: j.x, y: j.y, count: c, speed: [80, 200], life: [300, 500], size: [5, 0], colors: [cfg.tierList[j.tier - 1].colors.base, cfg.tierList[j.tier - 1].colors.light], shapes: ['blob'], grav: 300, drag: 1.5 });
          fx.emit('game_over_pop');
        } });
      });
      var tPanel = G.cascade.start_ms + casc - 300; tPanel = Math.max(G.freeze.duration_ms, tPanel);
      fx.tw.add({ delay: tPanel, dur: G.overlay.dim_fade_ms, ease: 'easeOutQuad', update: function (e) { fx.dim.a = e * G.overlay.dim_alpha; } });
      if (heroArt) { scheduleHero(go, tPanel, onDone, score, isBest); return; }
      var P = G.overlay.panel;
      fx.tw.add({ delay: tPanel, dur: P.duration_ms, ease: P.ease, back: P.overshoot, update: function (e) { go.panelY = lerp(P.slide_from_y_px, 0, e); }, done: function () {} });
      fx.tw.add({ delay: tPanel, dur: P.alpha_ms, ease: 'easeOutQuad', update: function (e) { go.panelA = e; } }); fx.tw.after(tPanel, function () { fx.emit('panel_show'); });
      var tCount = tPanel + G.countup.delay_after_panel_ms, lastTick = 0;
      fx.tw.add({ delay: tCount, dur: G.countup.duration_ms, ease: G.countup.ease, update: function (e, k) { go.score = Math.round(score * e); var t = k * G.countup.duration_ms; if (t - lastTick >= G.countup.tick_every_ms) { lastTick = t; fx.emit('score_tick'); } }, done: function () { go.score = score; if (isBest) fx.highScore(go); go.countDone = true; hintStart(go); } });
      G.buttons && [0, 1].forEach(function (i) { fx.tw.add({ delay: tCount + G.countup.duration_ms * 0.5 + i * G.buttons.stagger_ms, dur: G.buttons.duration_ms, ease: G.buttons.ease, update: function (e) { go.btn[i] = lerp(G.buttons.scale_from, 1, e); }, done: function () { if (i === 1 && onDone) onDone(); } }); });
    };
    /** '한 판 더' 한 줄: 카운트업 종료 직후 12px 위로 슬라이드+페이드 인(220ms), go_hint_show 발행. fx.gameOver(..., {hint:text}) 로 넘기거나 이후 fx.goHint(text) 로 (카운트업이 이미 끝났으면 즉시). 문구 선택/우선순위/신기록 시 생략은 게임 몫 */
    function hintStart(go) { var H = HC.hint; if (!go.hintText || go.hintShown || fx.go !== go) return; go.hintShown = true; go.hint.a = 0; go.hint.dy = H.slide_px; fx.emit('go_hint_show', { text: go.hintText }); fx.tw.to(go.hint, { a: 1, dy: 0 }, H.ms, { ease: H.ease, real: true }); }
    fx.goHint = function (text) { var go = fx.go; if (!go || !text) return; go.hintText = text; if (go.countDone) hintStart(go); };
    fx.skipGameOver = function () { fx.clock.skip = E.gameover.skip.time_scale; };
    fx.highScore = function (go) {
      var H = E.highscore, C = H.confetti; fx.emit('new_highscore');
      go = go || fx.go || {}; var ban = { s: 0 }; fx.banner = ban; fx.bannerAt = { t: 0 };
      fx.tw.to(ban, { s: 1 }, H.banner.duration_ms, { ease: H.banner.ease });
      var pulse = 0; (function rep(n) { if (n >= H.score_pulse.repeat) return; fx.tw.add({ dur: H.score_pulse.duration_ms, update: function (e) { go.scorePulse = 1 + (H.score_pulse.scale[1] - 1) * Math.sin(e * Math.PI); }, done: function () { go.scorePulse = 1; rep(n + 1); } }); })(0);
      C.bursts.forEach(function (b) {
        fx.tw.add({ delay: b.at_ms, dur: 0, done: function () {
          var cnt = Math.round(b.count * fx.q.confetti_count / H.confetti.count_total), ox = b.origin === 'bottom_left' ? 10 : 350;
          fx.burst({ x: ox, y: 630, count: cnt, mult: 1, speed: C.speed_px_s, life: C.life_ms, size: [C.size_px[0], C.size_px[0]], asp: C.size_px[1] / C.size_px[0], colors: cfg.palette.confetti, shapes: ['rect'], grav: C.gravity_px_s2, drag: C.drag, angle: b.angle_deg, spin: C.spin_deg_s[1] });
        } });
      });
      fx.tw.after(0, function () { fx.burst({ x: 180, y: 250, count: H.sparkles.count, speed: [60, 160], life: H.sparkles.life_ms, size: H.sparkles.size_px, colors: [H.sparkles.color, '#ffffff'], shapes: ['star'], add: false }); });
      fx.tw.add({ delay: H.total_ms, dur: 0, done: function () {} });
    };

    // ---- UI 버튼 / 코인 / 보상 / 광고
    /** 버튼 상태 객체: {scale, bright}. pointerdown→press(), pointerup→release(), hover(true/false) */
    fx.makeButton = function () {
      var B = E.ui.button, b = { scale: 1, bright: 1, down: false, hov: false, _t: null };
      function go(target, br, ms, ea, back) { fx.tw.cancel(b._t); b._t = fx.tw.to(b, { scale: target, bright: br }, ms, { ease: ea, back: back, real: true }); }
      b.press = function () { b.down = true; go(B.press.scale, 1, B.press.duration_ms, B.press.ease); fx.emit('button_press'); if (typeof navigator !== 'undefined' && navigator.vibrate && fx.clock.real - (b._v || -1e9) > B.haptic_throttle_ms) { b._v = fx.clock.real; try { navigator.vibrate(B.haptic_ms); } catch (e) {} } };
      b.release = function () { b.down = false; go(b.hov ? B.hover.scale : 1, b.hov ? B.hover.brightness : 1, B.release.duration_ms, B.release.ease, B.release.overshoot); };
      b.hover = function (on) { b.hov = on; if (b.down) return; go(on ? B.hover.scale : 1, on ? B.hover.brightness : 1, B.hover.duration_ms, B.hover.ease); };
      return b;
    };
    fx.coins = function (fromX, fromY, n) {
      var C = E.coin.pickup, cnt = Math.min(n, C.max_visible), h = fx.hud;
      for (var i = 0; i < cnt; i++) (function (i) {
        var c = { x: fromX, y: fromY, s: 0, rot: 0 }, cx = (fromX + h.coinX) / 2 + C.fly.control_offset_px[0], cy = Math.min(fromY, h.coinY) + C.fly.control_offset_px[1];
        fx.coinsFly.push(c);
        fx.tw.add({ delay: i * C.stagger_ms, dur: C.pop.duration_ms, ease: C.pop.ease, update: function (e) { c.s = C.pop.scale[1] * e; } });
        fx.tw.add({ delay: i * C.stagger_ms + C.pop.duration_ms, dur: C.fly.duration_ms, ease: C.fly.ease, update: function (e, k) { var u = 1 - e; c.x = u * u * fromX + 2 * u * e * cx + e * e * h.coinX; c.y = u * u * fromY + 2 * u * e * cy + e * e * h.coinY; c.s = lerp(1.2, 0.8, e); c.rot += 0.2; },
          done: function () { var q = fx.coinsFly.indexOf(c); if (q >= 0) fx.coinsFly.splice(q, 1); h.coins++; fx.burst({ x: h.coinX, y: h.coinY, count: C.arrive_sparkles.count, speed: [60, 140], life: C.arrive_sparkles.life_ms, size: C.arrive_sparkles.size_px, colors: [C.arrive_sparkles.color, '#ffffff'], shapes: ['star'], add: false });
            fx.tw.add({ dur: C.counter_bump.duration_ms, ease: C.counter_bump.ease, update: function (e) { h.coinScale = 1 + (C.counter_bump.scale[1] - 1) * (1 - e); } }); fx.emit('coin_pickup', { index: i, pitchSteps: Math.min(5, i) }); } });
      })(i);
    };
    fx.reward = function (x, y, label, item) {
      var R = E.reward.grant; fx.emit('reward_grant'); item = item || { s: 1 };
      fx.ring({ x: x, y: y, r0: 10, r1: R.glow_ring.radius_to_px, w0: 6, w1: 0, a0: R.glow_ring.alpha[0], a1: 0, dur: R.glow_ring.duration_ms, ease: R.glow_ring.ease, color: R.glow_ring.color, force: true });
      fx.burst({ x: x, y: y, count: R.star_burst.count, speed: R.star_burst.speed_px_s, life: R.star_burst.life_ms, size: R.star_burst.size_px, colors: R.star_burst.colors, shapes: ['star'], add: false });
      fx.tw.add({ dur: R.item_pop.duration_ms, ease: R.item_pop.ease, update: function (e) { item.s = R.item_pop.scale[1] * e - (R.item_pop.scale[1] - 1) * Math.max(0, (e - 0.7) / 0.3) * 0; }, done: function () { item.s = 1; } });
      fx.popup(label || '+1', x, y - 20, 28, cfg.palette.gold, { dur: R.plus_popup.duration_ms, rise: R.plus_popup.rise_px, ease: R.plus_popup.ease });
      fx.shake.kick(2, 120, 30); return item;
    };
    fx.revive = function (jellies, lineY) {
      var V = E.reward.revive; fx.emit('continue_revive'); fx.flash(180, lineY, 200, 0.5, V.line_flash.duration_ms); fx.revivedLine = { age: 0, dur: V.line_flash.duration_ms };
      jellies.forEach(function (j, i) { fx.tw.add({ delay: i * V.pop_stagger_ms, dur: V.pop_ms, ease: 'easeInBack', update: function (e) { j.scale = 1 - e; }, done: function () { fx.burst({ x: j.x, y: j.y, count: V.particles_each, speed: [100, 220], life: 400, size: [6, 0], colors: [cfg.tierList[j.tier - 1].colors.light, '#ffffff'], shapes: ['blob', 'star'] }); } }); });
    };
    fx.swapNext = function (j) { var S = E.reward.swap; fx.emit('next_swap'); var a = 0; fx.tw.add({ dur: S.duration_ms, ease: S.ease, update: function (e) { j.ex = Math.cos(e * Math.PI * 2) * 0.5 + 0.5 + 0.5; }, done: function () { j.ex = 1; } }); };
    /** 광고 시작(요청 직전/표시 시): 게임 시계 정지 + 화면 어둡게. 볼륨은 건드리지 않음 — 게임이 ad_pause 이벤트에서 sound/audio.js 의 duckBgm/pauseAll 호출 */
    fx._adTw = [];
    function adCancel() { fx._adTw.forEach(function (t) { fx.tw.cancel(t); }); fx._adTw.length = 0; }
    fx.adPause = function () {
      if (fx.adActive) return; var A = E.ad.pause; fx.adActive = true; adCancel(); fx.clock.pauseScale = 0; fx.emit('ad_pause');
      var d0 = fx.adDim || 0; fx._adTw.push(fx.tw.add({ dur: A.dim.duration_ms, ease: A.dim.ease, real: true, update: function (e) { fx.adDim = lerp(d0, A.dim.alpha, e); } }));
    };
    /** 광고 종료. adFinished 든 adError(미노출/adblock/쿨다운 포함)든 반드시 호출. 멱등: adPause 없이 불러도 안전, 300ms 안의 중복 호출은 무시.
     *  항상 ad_resume(adFinished) 또는 ad_error(adError) 이벤트를 1회 내보내고, 어두운 화면/시계 정지를 풀어줌. 게임은 이 이벤트에서 unduckBgm/resumeAll 호출 */
    fx.adResume = function (reason) {
      var A = E.ad.resume, now = fx.clock.real; if (fx._lastResume !== undefined && now - fx._lastResume < 300) return; fx._lastResume = now;
      var had = fx.adActive; fx.adActive = false; adCancel(); fx.emit(reason === 'adError' ? 'ad_error' : 'ad_resume', { reason: reason || 'adFinished', hadAd: had });
      var d0 = fx.adDim || 0, p0 = fx.clock.pauseScale;
      if (d0 > 0.003) fx._adTw.push(fx.tw.add({ dur: A.dim_out_ms, ease: A.ease, real: true, update: function (e) { fx.adDim = d0 * (1 - e); }, done: function () { fx.adDim = 0; } })); else fx.adDim = 0;
      if (p0 < 1) fx._adTw.push(fx.tw.add({ delay: had ? A.physics_wait_ms : 0, dur: A.time_scale_ramp.duration_ms, ease: A.time_scale_ramp.ease, real: true, update: function (e) { fx.clock.pauseScale = lerp(p0, 1, e); }, done: function () { fx.clock.pauseScale = 1; } }));
    };
    fx.adDim = 0;

    // ---- 프레임 업데이트
    fx.update = function (realDt) {
      var g = fx.clock.step(realDt), rd = Math.min(realDt, 50), i;
      fx.tw.update(g, rd); fx.pool.update(g); fx.shake.update(g); fx.updateHero(g, rd);
      for (i = fx.rings.length - 1; i >= 0; i--) { var r = fx.rings[i]; r.age += g; if (r.age - (r.delay || 0) >= r.dur) fx.rings.splice(i, 1); }
      for (i = fx.flashes.length - 1; i >= 0; i--) { var f = fx.flashes[i]; f.age += g; if (f.age >= f.dur) fx.flashes.splice(i, 1); }
      for (i = fx.popups.length - 1; i >= 0; i--) { var p = fx.popups[i]; p.age += g; if (p.punch !== undefined && p.punch < 150) p.punch += g; if (p.age >= p.dur) fx.popups.splice(i, 1); }
      for (i = fx.speedLines.length - 1; i >= 0; i--) { var s = fx.speedLines[i]; s.age += g; if (s.age >= s.dur) fx.speedLines.splice(i, 1); }
      if (fx.screenFlash.dur) { fx.screenFlash.age += rd; var k = fx.screenFlash.age / fx.screenFlash.dur; fx.screenFlash.a = k >= 1 ? 0 : fx.screenFlash.a0 * (1 - Easing.easeOutQuad(k)); }
      if (fx.bigText) { fx.bigText.age += g; if (fx.bigText.age >= fx.bigText.dur) fx.bigText = null; }
      if (fx.revivedLine) { fx.revivedLine.age += g; if (fx.revivedLine.age > fx.revivedLine.dur) fx.revivedLine = null; }
      if (fx.banner) fx.bannerAt.t += g;
      for (i = 0; i < fx.telegraphs.length; i++) { fx.telegraphs[i].x = fx.telegraphs[i].j.x; fx.telegraphs[i].y = fx.telegraphs[i].j.y; }
      return g;
    };

    // ---- 그리기 (월드 좌표 레이어: 링/파티클/팝업/위험선)
    function setV(ctx, v) { ctx.setTransform(v.k, 0, 0, v.k, v.ox, v.oy); }
    /** UI 아트(청1 ui_danger_line 타일 48x12)를 [x0,x1] 구간에 반복. 이미지 없으면 false */
    function drawTiled(ctx, v, key, x0, x1, y, alpha) {
      var u = fx.ui, f = u && u.P.frames[key], img = f && u.pages[f.page]; if (!img) return false;
      var tw = f.w / 2, th = f.h / 2; setV(ctx, v); ctx.globalAlpha = alpha; ctx.save(); ctx.beginPath(); ctx.rect(x0, y - th / 2 - 1, x1 - x0, th + 2); ctx.clip();
      for (var x = x0; x < x1; x += tw) ctx.drawImage(img, f.x, f.y, f.w, f.h, x, y - th / 2, tw, th);
      ctx.restore(); ctx.globalAlpha = 1; return true;
    }
    fx.setUI = function (P, pages) { fx.ui = P && pages ? { P: P, pages: pages } : null; };
    fx.drawDangerLine = function (ctx, v) {
      var D = fx.danger, L = E.danger.line, x0 = fx.dangerX[0], x1 = fx.dangerX[1], A = L.art, ok = false;
      if (fx.ui && A) { ok = drawTiled(ctx, v, A.tile, x0, x1, fx.dangerLineY, L.calm_alpha); if (ok && D.state !== 'calm') drawTiled(ctx, v, A.warn_tile, x0, x1, fx.dangerLineY, D.alpha); }
      if (!ok) { setV(ctx, v); ctx.globalAlpha = D.alpha; ctx.strokeStyle = D.state === 'calm' ? L.calm_color : L.color; ctx.lineWidth = L.width_px; ctx.setLineDash(L.dash_px);
        ctx.beginPath(); ctx.moveTo(x0, fx.dangerLineY); ctx.lineTo(x1, fx.dangerLineY); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; }
      if (fx.revivedLine) { setV(ctx, v); ctx.globalAlpha = 1 - fx.revivedLine.age / fx.revivedLine.dur; ctx.strokeStyle = '#8be36a'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x0, fx.dangerLineY); ctx.lineTo(x1, fx.dangerLineY); ctx.stroke(); ctx.globalAlpha = 1; }
    };
    fx.drawWorld = function (ctx, v) {
      var i, r, T = E.explosion.charge.telegraph_ring, SLc = E.explosion.burst.speed_lines;
      for (i = 0; i < fx.telegraphs.length; i++) { var t = fx.telegraphs[i], e = Easing.easeInCubic(t.k); setV(ctx, v); ctx.strokeStyle = T.color; ctx.globalAlpha = lerp(T.alpha[0], T.alpha[1], t.k); ctx.lineWidth = lerp(T.line_width_px[0], T.line_width_px[1], t.k); ctx.setLineDash(T.dash_px); ctx.lineDashOffset = -t.k * 80;
        ctx.beginPath(); ctx.arc(t.x, t.y, lerp(t.j.blastRadius || E.explosion.burst._base || E.explosion.burst.blast_radius_px, t.j.r, e), 0, TAU); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; }
      for (i = 0; i < fx.speedLines.length; i++) { var sl = fx.speedLines[i], k = sl.age / sl.dur, d = sl.d0 + k * 120; setV(ctx, v); ctx.globalAlpha = SLc.alpha[0] * (1 - k); ctx.strokeStyle = SLc.color; ctx.lineWidth = sl.w * (1 - k * 0.5); ctx.beginPath(); ctx.moveTo(sl.x + Math.cos(sl.a) * d, sl.y + Math.sin(sl.a) * d); ctx.lineTo(sl.x + Math.cos(sl.a) * (d + sl.len * (1 - k * 0.4)), sl.y + Math.sin(sl.a) * (d + sl.len * (1 - k * 0.4))); ctx.stroke(); }
      for (i = 0; i < fx.rings.length; i++) {
        r = fx.rings[i]; var a = r.age - (r.delay || 0); if (a < 0) continue; var kk = a / r.dur, ee = ease(r.ease, kk); setV(ctx, v);
        ctx.globalAlpha = lerp(r.a0, r.a1, kk); ctx.lineCap = 'round';
        var rad = lerp(r.r0, r.r1, ee), w = lerp(r.w0, r.w1, ee);
        if (w > 0.8) { var ga = ctx.globalAlpha; ctx.globalAlpha = ga * 0.55; ctx.strokeStyle = fx.ringUnder; ctx.lineWidth = w + 3.5; ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, TAU); ctx.stroke(); ctx.globalAlpha = ga; }
        if (r.colors) { ctx.strokeStyle = r.colors[1]; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, TAU); ctx.stroke(); ctx.strokeStyle = r.colors[0]; ctx.lineWidth = w * 0.5; ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, TAU); ctx.stroke(); }
        else { ctx.strokeStyle = r.color; ctx.lineWidth = Math.max(0.1, w); ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, TAU); ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
      if (fx.flashes.length) { for (i = 0; i < fx.flashes.length; i++) { var f = fx.flashes[i], fk = Easing.easeOutQuad(f.age / f.dur); setV(ctx, v); ctx.globalAlpha = f.a * (1 - fk); ctx.fillStyle = fx.flashColor; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.7 + 0.3 * fk), 0, TAU); ctx.fill(); } ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; }
      drawSprites(ctx, v, false); drawCrownPop(ctx, v); drawAim(ctx, v);
      fx.pool.draw(ctx, fx.atlas, v);
      for (i = 0; i < fx.popups.length; i++) {
        var p = fx.popups[i], pk = p.age / p.dur, sk = Math.min(1, p.age / p.scaleMs), sc = sk < 1 ? lerp(0.5, p.peak, ease('easeOutBack', sk)) : lerp(p.peak, 1, Math.min(1, (p.age - p.scaleMs) / 150));
        setV(ctx, v); ctx.globalAlpha = pk < 0.6 ? 1 : 1 - (pk - 0.6) / 0.4; ctx.translate(p.x, p.y - p.rise * ease(p.ease, pk)); if (p.punch !== undefined) { var pu = Math.min(1, p.punch / 150); sc *= pu < 0.5 ? lerp(1, 1.25, ease('easeOutBack', pu / 0.5)) : lerp(1.25, 1, ease('easeOutCubic', (pu - 0.5) / 0.5)); }
        ctx.scale(sc, sc);
        ctx.font = '800 ' + p.size + 'px ' + uiFont(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = NAVY; ctx.strokeText(p.text, 0, 0); ctx.fillStyle = p.color; ctx.fillText(p.text, 0, 0);
      }
      ctx.globalAlpha = 1; ctx.setTransform(1, 0, 0, 1, 0, 0);
    };
    // ---- 화면 레이어: 화면 플래시, 비네트, 카운트다운, BOOM, 광고 딤, 게임오버 패널
    function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
    function text(ctx, s, x, y, px, fill, stroke, weight) { ctx.font = (weight || 800) + ' ' + px + 'px ' + uiFont(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; if (stroke) { ctx.lineWidth = Math.max(3, px / 8); ctx.lineJoin = 'round'; ctx.strokeStyle = stroke; ctx.strokeText(s, x, y); } ctx.fillStyle = fill; ctx.fillText(s, x, y); }
    // BOOM! 텍스트: 왕관 젤리 얼굴을 가리지 않게 40px 위로. 위로 올리면 보드 위쪽(항아리 윗변)을 벗어나면 대신 0.85 배. 항상 보드 안쪽으로 클램프.
    fx.boomTextPlacement = function (bt) {
      var BD = cfg.meta.board, top = (BD.jar && BD.jar.y) || 0, bot = (BD.jar && BD.jar.y + BD.jar.h) || BD.logical_height || 640, left = (BD.jar && BD.jar.x) || 0, right = BD.jar ? BD.jar.x + BD.jar.w : (BD.logical_width || 360);
      var size = bt.font_px, mul = 1, y = 250 - 40, half = size * 1.3 * 0.62 + 4; // 최대 배율 1.3 + 외곽선, 회전 여유
      if (y - half < top) { y = 250; mul = 0.85; half = size * mul * 1.3 * 0.62 + 4; }
      y = clamp(y, top + half, bot - half);
      var hw = size * mul * 1.3 * (String(bt.text).length * 0.36) + 6, x = clamp(180, left + hw, right - hw);
      return { text: bt.text, x: x, y: y, age: 0, dur: bt.duration_ms, size: size, rise: bt.rise_px, mul: mul, top: top, half: half };
    };
    fx.drawScreen = function (ctx, v) {
      var D = fx.danger, W = v.W, H = v.H, C = E.danger.over_line.countdown;
      if (D.vig > 0.005) { setV(ctx, v); var g = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75); g.addColorStop(0, 'rgba(255,0,0,0)'); g.addColorStop(1, 'rgba(255,0,0,' + D.vig.toFixed(3) + ')'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
      if (D.state === 'over' && D.count > 0) { var pk = clamp((D.countPopAge || 0) / C.pop_ms, 0, 1), sc = lerp(C.pop_scale[0], C.pop_scale[1], ease(C.ease, pk)); setV(ctx, v); ctx.globalAlpha = C.alpha; ctx.translate(W / 2, fx.dangerLineY + 70); ctx.scale(sc, sc); text(ctx, String(D.count), 0, 0, C.font_px, '#ff4d4d', '#fff'); ctx.globalAlpha = 1; }
      if (fx.bigText) { var b = fx.bigText, bk = b.age / b.dur, bs = lerp(0.3, 1.3, ease('easeOutElastic', Math.min(1, bk * 1.2))); setV(ctx, v); ctx.globalAlpha = bk < 0.7 ? 1 : 1 - (bk - 0.7) / 0.3; var bm = b.mul || 1, by = b.y - b.rise * Easing.easeOutCubic(bk); if (b.top !== undefined) by = Math.max(by, b.top + b.half * bm); ctx.translate(b.x, by); ctx.rotate(-0.08); ctx.scale(bs * bm, bs * bm); text(ctx, b.text, 0, 0, b.size, '#ffd34e', NAVY); ctx.globalAlpha = 1; }
      if (fx.dim.a > 0.003) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = 'rgba(30,42,74,' + fx.dim.a.toFixed(3) + ')'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); }
      if (fx.pre) fx.drawPrerun(ctx, v);
      if (fx.go && fx.go.A) { fx.drawGameOverArt(ctx, v); }
      else if (fx.go && fx.go.panelA > 0.01) {
        var go = fx.go, px = 40, py = 150 + go.panelY, pw = W - 80, ph = 330; setV(ctx, v); ctx.globalAlpha = go.panelA;
        ctx.fillStyle = '#fff'; rr(ctx, px, py, pw, ph, 24); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = cfg.palette.ui_blue; ctx.stroke();
        text(ctx, 'GAME OVER', W / 2, py + 40, 30, cfg.palette.ui_blue, null);
        ctx.save(); ctx.translate(W / 2, py + 105); ctx.scale(go.scorePulse, go.scorePulse); text(ctx, String(go.score), 0, 0, 56, NAVY, null); ctx.restore();
        text(ctx, '최고 기록 ' + Math.max(go.best, go.score === go.target && go.isBest ? go.target : go.best), W / 2, py + 150, 16, '#7a6f8a', null, 600);
        if (fx.banner) { var bn = fx.banner, wig = Math.sin(fx.bannerAt.t / 1000 * E.highscore.banner.idle_wiggle.hz * TAU) * E.highscore.banner.idle_wiggle.deg * Math.PI / 180, rot = lerp(E.highscore.banner.rotation_deg[0], E.highscore.banner.rotation_deg[1], 0) * Math.PI / 180 + wig;
          ctx.save(); ctx.translate(W / 2, py + 195 + Math.sin(fx.bannerAt.t / 400) * E.highscore.banner.bob_px); ctx.rotate(rot - 0.07); ctx.scale(bn.s, bn.s); ctx.fillStyle = '#ffd34e'; rr(ctx, -110, -22, 220, 44, 22); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = NAVY; ctx.stroke(); text(ctx, '최고 기록!', 0, 1, 26, NAVY, null); ctx.restore(); }
        [['다시하기', cfg.palette.ui_blue], ['이어하기(광고)', '#8be36a']].forEach(function (b, i) { var s = go.btn[i], bx = W / 2 + (i ? 70 : -70), by = py + 270; ctx.save(); ctx.translate(bx, by); ctx.scale(s, s); ctx.fillStyle = b[1]; rr(ctx, -64, -24, 128, 48, 24); ctx.fill(); text(ctx, b[0], 0, 1, i ? 14 : 18, '#fff', NAVY); ctx.restore(); });
        ctx.globalAlpha = 1;
      }
      drawSprites(ctx, v, true); drawCarry(ctx, v);
      if (fx.screenFlash.a > 0.003) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = fx.screenFlash.a; ctx.fillStyle = fx.screenFlash.c; ctx.fillRect(0, 0, W * v.k + 2 * Math.abs(v.ox) + 4, H * v.k + 2 * Math.abs(v.oy) + 4); ctx.globalAlpha = 1; }
      if (fx.adDim > 0.003) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = 'rgba(0,0,0,' + (fx.adDim).toFixed(3) + ')'; ctx.fillRect(-10, -10, W * v.k + 40, H * v.k + 40); }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
    };
    fx.drawCoin = function (ctx, v, x, y, r, rot, s) { setV(ctx, v); ctx.translate(x, y); ctx.scale(s * Math.abs(Math.cos(rot * 0.5)) * 0.6 + s * 0.4, s); ctx.fillStyle = '#ffd34e'; ctx.strokeStyle = '#c98a00'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.3, r * 0.25, 0, TAU); ctx.fill(); ctx.setTransform(1, 0, 0, 1, 0, 0); };
    fx.reset = function () { fx.tw.list.length = 0; fx.pool.n = 0; fx.rings.length = fx.flashes.length = fx.popups.length = fx.coinsFly.length = fx.telegraphs.length = fx.speedLines.length = 0; fx.go = null; fx.clearing.length = 0; fx.pre = null; fx.banner = null; fx.aim = null; fx.carry = null; fx.crownPop = null; for (var ri = 0; ri < fx.spr.length; ri++) fx.spr[ri].on = false; fx.dim.a = 0; fx.adDim = 0; fx.clock.pauseScale = 1; fx.clock.hitLeft = 0; fx.clock.slowLeft = 0; fx.clock.skip = 1; fx.screenFlash.a = 0; fx.zoom.s = 1; fx.bigText = null; fx.dangerReset(); fx.adActive = false; fx._lastResume = undefined; };
    return fx;
  }

  /** anim-config.json 로드 후 tiers 배열 보정 */
  function prepConfig(cfg) { cfg.tierList = cfg.tiers; return cfg; }
  function loadConfig(url) { return fetch(url).then(function (r) { return r.json(); }).then(prepConfig); }
  root.Juice = { Easing: Easing, ease: ease, spring: spring, Clock: Clock, Tweens: Tweens, ParticlePool: ParticlePool, buildAtlas: buildAtlas, Shake: Shake, SquashSpring: SquashSpring, Wobble: Wobble, Face: Face, drawFace: drawFace, buildJellySprites: buildJellySprites, buildBombSprite: buildBombSprite, nineSliceFn: nineSlice, loadArt: loadArt, PART_STATES: PART_STATES, makeParts: makeParts, nineSlice: nineSlice, buildArtSprites: buildArtSprites, drawBakedExpr: drawBakedExpr, drawJelly: drawJelly, createFX: createFX, prepConfig: prepConfig, loadConfig: loadConfig, clamp: clamp, lerp: lerp };
  if (typeof module !== 'undefined') module.exports = root.Juice;
})(typeof window !== 'undefined' ? window : globalThis);
