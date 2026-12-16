import { collisionScaleAt } from "./tuning.js";
/** Fixed-step circle physics. Mass is radius². Same-tier contact merges after mergeDelayMs. */

export function createSim(balance, walls) {
  return {
    balance,
    walls: walls || { left: 22, right: 338, floor: 608 },
    bodies: [],
    contacts: new Map(),
    seq: 1,
  };
}

export function addBody(sim, o) {
  const r = o.r;
  const b = {
    id: sim.seq++,
    x: o.x,
    y: o.y,
    vx: o.vx || 0,
    vy: o.vy || 0,
    r,
    mass: o.mass > 0 ? o.mass : r * r,
    tier: o.tier | 0,
    explosive: !!o.explosive,
    busy: !!o.busy,
    frozen: !!o.frozen,
    playerBomb: !!o.playerBomb,
    armed: false,
    born: o.born || 0,
    falling: !!o.falling,
    scale: o.scale == null ? 1 : o.scale,
  };
  sim.bodies.push(b);
  return b;
}

export function removeBody(sim, b) {
  const i = sim.bodies.indexOf(b);
  if (i >= 0) sim.bodies.splice(i, 1);
  const id = String(b.id);
  for (const k of sim.contacts.keys()) {
    if (k.startsWith(id + ":") || k.endsWith(":" + id)) sim.contacts.delete(k);
  }
}

function pairKey(a, b) {
  return a.id < b.id ? a.id + ":" + b.id : b.id + ":" + a.id;
}

export function stepSim(sim, dtSec, nowMs) {
  const P = sim.balance.physics;
  const sub = P.substeps || 1;
  const h = dtSec / sub;
  const impacts = [];
  for (let s = 0; s < sub; s++) substep(sim, h, P, impacts);
  const merges = collectMerges(sim, nowMs, P.mergeDelayMs, P);
  return { merges, impacts };
}

function frictionOf(sim, P) {
  if (typeof P.frictionAt === "function") return P.frictionAt(sim.playSec || 0);
  return P.friction;
}

function substep(sim, h, P, impacts) {
  const g = P.gravityPxPerS2;
  const damp = Math.exp(-P.frictionAir * 60 * h);
  const bodies = sim.bodies;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.busy || b.frozen) continue;
    b.grounded = false;
    b.vy += g * h;
    b.vx *= damp;
    b.vy *= damp;
    if (b.vr) {
      b.rot = (b.rot || 0) + b.vr * h;
      b.vr *= damp;
      if (b.vr > -0.02 && b.vr < 0.02) b.vr = 0;
    }
    if (b.vx > 2200) b.vx = 2200;
    else if (b.vx < -2200) b.vx = -2200;
    if (b.vy > 2200) b.vy = 2200;
    else if (b.vy < -2200) b.vy = -2200;
    b.x += b.vx * h;
    b.y += b.vy * h;
  }
  for (let iter = 0; iter < 4; iter++) {
    solveWalls(sim, P, impacts);
    solvePairs(sim, P, impacts);
  }
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.busy || b.frozen) continue;
    const sp = Math.hypot(b.vx, b.vy);
    if (b.grounded && sp < 80 && sp > 0) {
      const k = sp < 18 ? 0.2 : 0.85;
      b.vx *= k;
      b.vy *= k;
      if (sp < 8) {
        b.vx = 0;
        b.vy = 0;
      }
    }
  }
}

function solveWalls(sim, P, impacts) {
  const { left, right, floor } = sim.walls;
  const e = P.restitution;
  const bodies = sim.bodies;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.busy || b.frozen) continue;
    if (b.x - b.r < left) {
      const hit = -b.vx;
      b.x = left + b.r;
      if (b.vx < 0) {
        if (hit > 120) impacts.push({ b, speed: hit, nx: 1, ny: 0 });
        b.vx = -b.vx * e;
      }
    } else if (b.x + b.r > right) {
      const hit = b.vx;
      b.x = right - b.r;
      if (b.vx > 0) {
        if (hit > 120) impacts.push({ b, speed: hit, nx: -1, ny: 0 });
        b.vx = -b.vx * e;
      }
    }
    if (b.y + b.r > floor) {
      const hit = b.vy;
      b.y = floor - b.r;
      b.grounded = true;
      if (b.vy > 0) {
        if (hit > 120) impacts.push({ b, speed: hit, nx: 0, ny: -1 });
        b.vy = -b.vy * e;
        b.vx *= 1 - frictionOf(sim, P) * 0.5;
      }
    }
  }
}

function solvePairs(sim, P, impacts) {
  const bodies = sim.bodies;
  const e = P.restitution;
  const mu = frictionOf(sim, P);
  const CS = collisionScaleAt(sim.playSec || 0);
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    if (a.busy) continue;
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      if (b.busy) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const min = (a.r + b.r) * CS;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min || d2 < 1e-8) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const pen = min - d;
      if (ny > 0.45) a.grounded = true;
      else if (ny < -0.45) b.grounded = true;
      const invA = a.frozen ? 0 : 1 / a.mass;
      const invB = b.frozen ? 0 : 1 / b.mass;
      const inv = invA + invB;
      if (inv <= 0) continue;
      const corr = pen / inv;
      a.x -= nx * corr * invA;
      a.y -= ny * corr * invA;
      b.x += nx * corr * invB;
      b.y += ny * corr * invB;
      let rvx = b.vx - a.vx;
      let rvy = b.vy - a.vy;
      const rvn = rvx * nx + rvy * ny;
      if (rvn < 0) {
        const jn = -(1 + e) * rvn / inv;
        a.vx -= jn * nx * invA;
        a.vy -= jn * ny * invA;
        b.vx += jn * nx * invB;
        b.vy += jn * ny * invB;
        const tx = -ny;
        const ty = nx;
        rvx = b.vx - a.vx;
        rvy = b.vy - a.vy;
        let jt = -(rvx * tx + rvy * ty) / inv;
        const cap = mu * jn;
        if (jt > cap) jt = cap;
        else if (jt < -cap) jt = -cap;
        a.vx -= jt * tx * invA;
        a.vy -= jt * ty * invA;
        b.vx += jt * tx * invB;
        b.vy += jt * ty * invB;
        const speed = -rvn;
        if (speed > 150) {
          impacts.push({ b: a, speed, nx, ny });
          impacts.push({ b, speed, nx: -nx, ny: -ny });
        }
      }
    }
  }
}

function collectMerges(sim, nowMs, delay, P) {
  const merges = [];
  const bodies = sim.bodies;
  const seen = new Set();
  const alive = new Set();
  const CS = collisionScaleAt(sim.playSec || 0);
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    if (a.busy || a.frozen || a.explosive) continue;
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      if (b.busy || b.frozen || b.explosive) continue;
      if (a.tier !== b.tier) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const baseSlop = P.mergeSlopPx == null ? 1.5 : P.mergeSlopPx;
      const slop = a.tier >= 8 && b.tier >= 8 && P.tier8MergeSlopPx != null ? P.tier8MergeSlopPx : baseSlop;
      const reach = (a.r + b.r) * CS + slop;
      if (dx * dx + dy * dy > reach * reach) continue;
      const key = pairKey(a, b);
      alive.add(key);
      if (!sim.contacts.has(key)) sim.contacts.set(key, nowMs);
      if (seen.has(a.id) || seen.has(b.id)) continue;
      if (nowMs - sim.contacts.get(key) >= delay) {
        seen.add(a.id);
        seen.add(b.id);
        a.busy = true;
        b.busy = true;
        merges.push([a, b]);
      }
    }
  }
  for (const k of sim.contacts.keys()) {
    if (!alive.has(k)) sim.contacts.delete(k);
  }
  return merges;
}
