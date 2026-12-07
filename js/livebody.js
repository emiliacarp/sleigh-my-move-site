// livebody.js — a line-for-line JS port of Steal My Move's LiveBody (CopycatParty/Motion/LiveBody.swift, 2026-12-07):
// one person's camera joints → the body the cartoon is drawn from. Every Tuning value is the Swift one, unchanged.
// Held to the Swift original within 1e-4 on the real dance recording by test/livebody.test.mjs (golden made by
// tools/golden/make-golden.sh, which compiles the unchanged Swift file).
//
//   const body = new LiveBody(BODY_REST)
//   body.feed(pose, aspect, wall)      // every camera frame; pose null = nobody found
//   const drawn = body.poseAt(wall)    // every screen frame; null = nobody there
//
// Poses: { t, joints: { head: {x, y, c}, neck: ..., ... } } in frame units (0...1, x right as in a mirror, y down);
// a missing joint is absent. Bodies come out in body units (origin = hips, 1.0 = neck to hip, y down).

export const JOINTS = ['head', 'neck', 'lShoulder', 'rShoulder', 'lElbow', 'rElbow', 'lWrist', 'rWrist',
  'lHip', 'rHip', 'lKnee', 'rKnee', 'lAnkle', 'rAnkle'];

/** BodyRig.rest (CopycatParty/Party/BodyRig.swift). */
export const BODY_REST = {
  head: { x: 0, y: -1.42 }, neck: { x: 0, y: -1.0 },
  lShoulder: { x: -0.34, y: -0.95 }, rShoulder: { x: 0.34, y: -0.95 },
  lElbow: { x: -0.52, y: -0.50 }, rElbow: { x: 0.52, y: -0.50 },
  lWrist: { x: -0.56, y: -0.05 }, rWrist: { x: 0.56, y: -0.05 },
  lHip: { x: -0.20, y: 0 }, rHip: { x: 0.20, y: 0 },
  lKnee: { x: -0.23, y: 0.58 }, rKnee: { x: 0.23, y: 0.58 },
  lAnkle: { x: -0.24, y: 1.15 }, rAnkle: { x: 0.24, y: 1.15 },
};

export const TUNING = Object.freeze({
  weakest: 0.12, hold: 0.45, bridge: 0.35,
  swapSeparation: 0.30, swapMargin: 0.5, swapInsist: 0.20, turnWidth: 0.5, sideStretch: 1.3, boneStretch: 2.0,
  coreSpeed: 13.0, midSpeed: 22.0, endSpeed: 36.0, gateSlack: 0.22,
  minCutoff: 1.0, beta: 3.0, speedCutoff: 4.0, shakeGuard: 2.5,
  easeIn: 0.07, easeOut: 0.28, lead: 0.034, leadGain: 0.85, leadReach: 0.22, settle: 1.0,
});

const PAIRS = [['lShoulder', 'rShoulder'], ['lElbow', 'rElbow'], ['lWrist', 'rWrist'], ['lHip', 'rHip'], ['lKnee', 'rKnee'], ['lAnkle', 'rAnkle']];
const OTHER = {};
for (const [a, b] of PAIRS) { OTHER[a] = b; OTHER[b] = a; }
const ORDER = ['neck', 'head', 'lShoulder', 'rShoulder', 'lHip', 'rHip', 'lElbow', 'rElbow', 'lKnee', 'rKnee', 'lWrist', 'rWrist', 'lAnkle', 'rAnkle'];
const PARENT = { head: 'neck', lShoulder: 'neck', rShoulder: 'neck', lElbow: 'lShoulder', rElbow: 'rShoulder', lWrist: 'lElbow', rWrist: 'rElbow',
  lKnee: 'lHip', rKnee: 'rHip', lAnkle: 'lKnee', rAnkle: 'rKnee' };
const CORE = ['neck', 'lShoulder', 'rShoulder', 'lHip', 'rHip'];
const BONE_DEFAULT = { lElbow: 0.75, rElbow: 0.75, lWrist: 0.68, rWrist: 0.68, lKnee: 1.05, rKnee: 1.05, lAnkle: 1.0, rAnkle: 1.0 };

const V = (x, y) => ({ x, y });
const add = (a, b) => V(a.x + b.x, a.y + b.y);
const sub = (a, b) => V(a.x - b.x, a.y - b.y);
const mul = (a, k) => V(a.x * k, a.y * k);
const len = (v) => Math.sqrt(v.x * v.x + v.y * v.y);
const alpha = (cutoff, dt) => { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); };
const mid = (a, b) => (a && b ? mul(add(a, b), 0.5) : null);
function median(v) {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  return s.length % 2 === 1 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}
function sizeOf(m) {
  const n = m.neck ?? mid(m.lShoulder, m.rShoulder), h = mid(m.lHip, m.rHip);
  if (n && h) { const r = len(sub(n, h)); if (r > 0.005) return r; }
  if (m.lShoulder && m.rShoulder) { const w = len(sub(m.lShoulder, m.rShoulder)) * 1.4; if (w > 0.005) return w; }
  return null;
}

export class LiveBody {
  constructor(rest = BODY_REST, tuning = TUNING) {
    this.rest = rest; this.tuning = { ...tuning };
    this.lastSeenFrame = null; this.carryFor = 0;
    this.reset();
  }

  reset() {
    this.tracks = {}; this.lastT = null; this.lastWall = null; this.bodySize = null; this.hips = null; this.measured = new Set(); this.repaired = null;
    this.swapSince = {}; this.shake = 0; this.zigs = []; this.weight = {}; this.weightCount = 0; this.shown = {}; this.hipWeight = 0; this.hipOffset = V(0, 0);
    this.cur = null; this.prev = null; this.carry = {}; this.facing = 1; this.turn = 1;
    this.boneMax = { ...BONE_DEFAULT }; this.repairs = { swaps: 0, teleports: 0, held: 0, bridged: 0 };
  }

  get hipsSeen() { return this.hipWeight > 0.5; }
  get present() { return this.cur != null; }
  get body() { return this.cur ? this.cur.pose : null; }
  get shakeInTorsos() { return this.shake / Math.max(0.02, this.bodySize ?? 0.2); }

  speed(n) {
    const T = this.tuning;
    if (n === 'lWrist' || n === 'rWrist' || n === 'lAnkle' || n === 'rAnkle') return T.endSpeed;
    if (n === 'lElbow' || n === 'rElbow' || n === 'lKnee' || n === 'rKnee') return T.midSpeed;
    return T.coreSpeed;
  }

  feed(pose, aspect, wall) {
    const T = this.tuning;
    if (!pose) {
      this.repaired = null;
      const w = this.lastWall;
      if (w != null && wall >= w && wall - w <= T.bridge && this.cur != null) { this.repairs.bridged += 1; return; }
      const size = this.bodySize;
      this.reset(); this.bodySize = size;
      return;
    }
    const p = pose, t = p.t;
    let dt = 1 / 30;
    if (this.lastT != null && t > this.lastT && t - this.lastT < 0.5) dt = t - this.lastT; else { this.tracks = {}; this.swapSince = {}; }
    this.lastSeenFrame = this.lastT == null ? null : this.lastT - 1e-9;
    this.lastT = t; this.lastWall = wall;

    // 1. what the camera gave, in frame-height units on both axes
    const m = {};
    for (const n of JOINTS) { const j = p.joints[n]; if (j && j.c >= T.weakest) m[n] = V(j.x * aspect, j.y); }
    const torso = Math.max(0.02, this.bodySize ?? sizeOf(m) ?? 0.2);

    // 2. left and right
    this.repairSides(m, torso, t);

    // 3. the body's size
    const nk = m.neck ?? mid(m.lShoulder, m.rShoulder);
    if (nk && m.lHip && m.rHip) {
      const r = len(sub(nk, mul(add(m.lHip, m.rHip), 0.5)));
      if (r > 0.005) this.bodySize = this.bodySize != null ? this.bodySize + (r - this.bodySize) * alpha(0.6, dt) : r;
    } else if (m.lShoulder && m.rShoulder) {
      const w = len(sub(m.lShoulder, m.rShoulder)) * 1.4;
      if (this.bodySize != null) { if (w > this.bodySize) this.bodySize = this.bodySize + (w - this.bodySize) * alpha(0.3, dt); } else if (w > 0.005) this.bodySize = w;
    }

    // 4. how the body as a whole moved since the last frame
    const dxs = [], dys = [];
    for (const n of CORE) { const v = m[n], tr = this.tracks[n]; if (v && tr && t - tr.seenAt <= dt * 1.5) { dxs.push(v.x - tr.pos.x); dys.push(v.y - tr.pos.y); } }
    const bodyMove = V(median(dxs), median(dys));

    // 5. every joint, after the joint it hangs on
    const move = {}, out = {};
    this.measured = new Set();
    const calm = T.shakeGuard * this.shake / dt;
    for (const n of ORDER) {
      const par = PARENT[n];
      const ride = (par && move[par]) ? move[par] : bodyMove;
      let tr = this.tracks[n] ?? null;
      let taken = null;
      const v = m[n];
      if (v) {
        if (tr && t - tr.seenAt <= T.hold) {
          const reach = (this.speed(n) * (t - tr.seenAt) + T.gateSlack) * torso;
          const c = tr.candidate;
          if (len(sub(v, add(tr.pos, ride))) <= reach) taken = v;
          else if (c && t - c.t <= dt * 2.5 && len(sub(v, add(c.pos, ride))) <= (this.speed(n) * dt + T.gateSlack) * torso) taken = v;
          else { tr.candidate = { pos: v, t }; this.repairs.teleports += 1; }
        } else taken = v;
      }
      const was = tr ? tr.pos : null;
      if (taken) {
        if (!tr) tr = { pos: taken, seenAt: t, fx: { x: taken.x, dx: 0, raw: taken.x, raw2: taken.x }, fy: { x: taken.y, dx: 0, raw: taken.y, raw2: taken.y }, candidate: null };
        tr.pos = taken; tr.seenAt = t; tr.candidate = null;
        this.measured.add(n);
      } else if (tr && t - tr.seenAt <= T.hold) {
        tr.pos = add(tr.pos, ride); this.repairs.held += 1;
      } else { delete this.tracks[n]; continue; }
      // a limb cannot be longer than it is
      const b = this.boneMax[n], pp = par ? this.tracks[par]?.pos : undefined;
      if (par && b != null && pp) {
        const d = sub(tr.pos, pp), l = len(d), most = b * T.boneStretch * torso;
        if (l > most && l > 1e-9) tr.pos = add(pp, mul(d, most / l));
        else if (this.measured.has(n) && this.measured.has(par) && p.joints[n] && p.joints[n].c >= 0.5) {
          this.boneMax[n] = Math.min(1.3, Math.max(b, l / torso));
        }
      }
      move[n] = was ? sub(tr.pos, was) : ride;
      const seen = this.measured.has(n), zigs = this.zigs;
      const step = (a, val) => {
        const zig = Math.abs(val - 2 * a.raw + a.raw2);
        a.raw2 = a.raw; a.raw = val;
        if (seen) zigs.push(zig);
        const d = (val - a.x) / dt;
        a.dx += (d - a.dx) * alpha(T.speedCutoff, dt);
        a.x += (val - a.x) * alpha(T.minCutoff + T.beta * Math.max(0, Math.abs(a.dx) - calm) / torso, dt);
        return a.x;
      };
      const ox = step(tr.fx, tr.pos.x), oy = step(tr.fy, tr.pos.y);
      out[n] = V(ox, oy);
      this.tracks[n] = tr;
    }

    // the shake
    if (this.zigs.length >= 6) {
      const z = median(this.zigs) / 1.3;
      this.shake += (z - this.shake) * (z < this.shake ? 0.10 : 0.02);
    }
    this.zigs = [];

    const clean = {};
    for (const n of this.measured) {
      const v = this.tracks[n]?.pos;
      if (!v) continue;
      const c = p.joints[n]?.c ?? (OTHER[n] ? p.joints[OTHER[n]]?.c : undefined) ?? 0.3;
      clean[n] = { x: v.x / Math.max(1e-9, aspect), y: v.y, c };
    }
    this.repaired = { t, joints: clean };

    this.draw(out, t, dt, wall);
  }

  repairSides(m, torso, t) {
    const T = this.tuning;
    const sideOn = (l, r, k) => (l && r ? Math.abs(l.x - r.x) < T.turnWidth * k * torso : null);
    const last = this.lastSeenFrame ?? Infinity;
    const before = (n) => { const tr = this.tracks[n]; return tr && tr.seenAt >= last ? tr.pos : null; };
    const turning = (sideOn(m.lShoulder, m.rShoulder, 1) ?? sideOn(m.lHip, m.rHip, 0.6) ?? false)
      || (sideOn(before('lShoulder'), before('rShoulder'), 1) ?? sideOn(before('lHip'), before('rHip'), 0.6) ?? false);
    // a. two joints that were clearly apart cannot trade places from one frame to the next
    for (const [l, r] of PAIRS) {
      if (turning) { delete this.swapSince[l]; continue; }
      const kl = this.tracks[l], kr = this.tracks[r], lsf = this.lastSeenFrame;
      if (!(kl && kr && lsf != null && kl.seenAt >= lsf && kr.seenAt >= lsf)) {
        const s = this.swapSince[l];
        if (s != null && t - s > T.swapInsist) delete this.swapSince[l];
        continue;
      }
      const klPos = kl.pos, krPos = kr.pos;
      const apart = len(sub(klPos, krPos));
      let swap = false;
      if (apart >= T.swapSeparation * torso) {
        const ml = m[l], mr = m[r];
        if (ml && mr) swap = len(sub(ml, krPos)) + len(sub(mr, klPos)) + T.swapMargin * apart < len(sub(ml, klPos)) + len(sub(mr, krPos));
        else if (ml) swap = len(sub(ml, krPos)) + T.swapMargin * apart < len(sub(ml, klPos));
        else if (mr) swap = len(sub(mr, klPos)) + T.swapMargin * apart < len(sub(mr, krPos));
      }
      if (swap) {
        const since = this.swapSince[l] ?? t;
        if (t - since >= T.swapInsist) {
          delete this.swapSince[l];
          kl.pos = krPos; kr.pos = klPos;
          const fx = kl.fx, fy = kl.fy; kl.fx = kr.fx; kl.fy = kr.fy; kr.fx = fx; kr.fy = fy;
        } else {
          this.swapSince[l] = since;
          const a = m[l]; if (m[r]) m[l] = m[r]; else delete m[l]; if (a) m[r] = a; else delete m[r];
          this.repairs.swaps += 1;
        }
      } else delete this.swapSince[l];
    }
    // b. a limb that only fits on the other side's joint is on the wrong side
    for (const [l, r] of PAIRS) {
      const pl = PARENT[l], pr = PARENT[r];
      if (!pl || !pr || pl === pr) continue;
      const a = m[pl] ?? this.tracks[pl]?.pos, b = m[pr] ?? this.tracks[pr]?.pos, most = this.boneMax[l];
      if (!a || !b || most == null) continue;
      const far = most * T.sideStretch * torso, near = most * 1.05 * torso;
      const cl = m[l], cr = m[r];
      if (cl && cr) {
        const own = Math.max(len(sub(cl, a)), len(sub(cr, b))), cross = Math.max(len(sub(cl, b)), len(sub(cr, a)));
        if (own > far && cross < near) { m[l] = cr; m[r] = cl; this.repairs.swaps += 1; }
      } else if (cl) {
        if (len(sub(cl, a)) > far && len(sub(cl, b)) < near) { m[r] = cl; delete m[l]; this.repairs.swaps += 1; }
      } else if (cr) {
        if (len(sub(cr, b)) > far && len(sub(cr, a)) < near) { m[l] = cr; delete m[r]; this.repairs.swaps += 1; }
      }
    }
  }

  draw(out, t, dt, wall) {
    const T = this.tuning;
    const ls = out.lShoulder, rs = out.rShoulder, size = this.bodySize;
    if (!(ls && rs && size != null && size > 0.0285)) {
      const c = this.cur;
      if (c && wall >= c.wall && wall - c.wall <= T.bridge) return;
      this.cur = null; this.prev = null; this.carry = {}; this.hips = null; return;
    }
    const unit = size / 0.95;
    const sm = mul(add(ls, rs), 0.5);
    const guess = V(sm.x, sm.y + 0.95 * unit);
    if (out.lHip && out.rHip) {
      this.hipWeight = Math.min(1, this.hipWeight + dt / T.easeIn); this.hipOffset = sub(mul(add(out.lHip, out.rHip), 0.5), guess);
    } else this.hipWeight = Math.max(0, this.hipWeight - dt / T.easeOut);
    const empty = this.weightCount === 0;
    if (empty) this.hipWeight = out.lHip && out.rHip ? 1 : 0;
    const c = add(guess, mul(this.hipOffset, this.hipWeight));
    this.hips = { x: c.x, y: c.y };
    const across = (rs.x - ls.x) / unit, narrow = 0.17;
    if (across > narrow) this.facing = 1; else if (across < -narrow) this.facing = -1; else if (empty) this.facing = across < 0 ? -1 : 1;
    if (empty) this.turn = this.facing; else this.turn += Math.min(dt / 0.12, Math.max(-dt / 0.12, this.facing - this.turn));
    const half = Math.max(Math.abs(across) / 2, narrow), middle = (sm.x - c.x) / unit;
    const joints = {};
    const first = empty;
    for (const n of JOINTS) {
      const r = this.rest[n] ?? { x: 0, y: 0 };
      let w = this.weight[n] ?? 0;
      const v = out[n];
      if (v) {
        const bb = V((v.x - c.x) / unit, (v.y - c.y) / unit);
        if (n === 'lShoulder') bb.x = middle - half * this.turn; else if (n === 'rShoulder') bb.x = middle + half * this.turn;
        this.shown[n] = bb;
        w = first ? 1 : Math.min(1, w + dt / T.easeIn);
      } else w = Math.max(0, w - dt / T.easeOut);
      if (this.weight[n] == null) this.weightCount += 1;
      this.weight[n] = w;
      const s = this.shown[n] ?? V(r.x, r.y);
      const k = w * w * (3 - 2 * w);
      joints[n] = { x: r.x + (s.x - r.x) * k, y: r.y + (s.y - r.y) * k };
    }
    const onScreen = this.poseAt(wall);
    this.prev = this.cur;
    this.cur = { pose: { t, joints }, wall };
    this.carry = {};
    if (onScreen && this.prev) {
      for (const n of JOINTS) {
        const j = joints[n], o = onScreen.joints[n];
        if (!o) continue;
        const d = V(o.x - j.x, o.y - j.y);
        if (len(d) <= T.leadReach * 1.5) this.carry[n] = d;
      }
    }
    this.carryFor = Math.min(0.05, Math.max(1 / 120, dt)) * T.settle;
  }

  /** The body to draw at screen time `wall` (moved on by each joint's speed since the newest camera frame). */
  poseAt(wall) {
    const c = this.cur;
    if (!c) return null;
    const T = this.tuning;
    const age = Math.max(0, wall - c.wall);
    const left = this.carryFor > 0 ? Math.max(0, 1 - age / this.carryFor) : 0;
    let ahead = 0;
    const p = this.prev;
    if (p && c.pose.t > p.pose.t && c.pose.t - p.pose.t < 0.12) ahead = Math.min(age, T.lead) * T.leadGain / (c.pose.t - p.pose.t);
    const hasCarry = Object.keys(this.carry).length > 0;
    if (!(ahead > 0 || (left > 0 && hasCarry))) return c.pose;
    const joints = {};
    for (const n of Object.keys(c.pose.joints)) {
      const j = c.pose.joints[n];
      let d = V(0, 0);
      const o = p ? p.pose.joints[n] : null;
      if (ahead > 0 && o) {
        d = mul(V(j.x - o.x, j.y - o.y), ahead);
        const l = len(d);
        if (l > T.leadReach) d = mul(d, T.leadReach / l);
      }
      const e = this.carry[n];
      if (left > 0 && e) d = add(d, mul(e, left));
      joints[n] = { x: j.x + d.x, y: j.y + d.y };
    }
    return { t: c.pose.t, joints };
  }
}
