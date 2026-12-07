// moverecorder.js — a JS port of Steal My Move's MoveRecorder (CopycatParty/Motion/MoveRecorder.swift, 2026-12-07):
// a few seconds of someone dancing → a looping MoveClip in body units (origin = the usual hip spot, 1.0 = neck to hip,
// y down). Same parameters, same steps: visibility check, scale, fixed origin, even resampling, one-frame spike
// removal, light smoothing, "did they really move?", loop closing.
import { JOINTS } from './livebody.js';

const TORSO_PER_SHOULDER_WIDTH = 1.4;
/** Pose[n] in Swift: a joint counts only when it is "seen" (c >= 0.3, Contracts.swift). */
const J = (p, n) => { const j = p.joints[n]; return j && j.c >= 0.3 ? j : null; };
const mid = (a, b) => (a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, c: Math.min(a.c, b.c) } : null);
const neckOf = (p) => J(p, 'neck') ?? mid(J(p, 'lShoulder'), J(p, 'rShoulder'));
const hipOf = (p) => mid(J(p, 'lHip'), J(p, 'rHip'));
const len = (x, y) => Math.sqrt(x * x + y * y);
const pct = (v, q) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * q)))]; };

export class MoveRecorder {
  constructor(aspect = 0.75) {
    this.aspect = aspect;
    this.fps = 30; this.maxSeconds = 12; this.minSeconds = 0.6; this.minVisible = 0.6; this.minMovement = 0.12;
    this.loopBlend = 0.15; this.spike = 0.3;
    this.isRecording = false; this.lastMovement = 0; this.lastSpikes = 0;
    this.poses = []; this.fed = 0;
  }
  start() { this.poses = []; this.fed = 0; this.lastMovement = 0; this.isRecording = true; }
  feed(pose) {
    if (!this.isRecording) return;
    const first = this.poses[0];
    if (first && pose && pose.t - first.t > this.maxSeconds) return;
    this.fed += 1;
    if (!pose || !neckOf(pose)) return;
    const last = this.poses[this.poses.length - 1];
    if (last && pose.t <= last.t) return;
    this.poses.push(pose);
  }
  /** → { duration, frames: [{ t, joints }] } or null (barely moved / mostly not visible). */
  finish() {
    this.isRecording = false; this.lastSpikes = 0;
    const poses = this.poses; this.poses = [];
    if (!(poses.length >= 8 && this.fed > 0 && poses.length / this.fed >= this.minVisible)) return null;
    const a = this.aspect, t0 = poses[0].t, duration = poses[poses.length - 1].t - t0;
    if (duration < this.minSeconds) return null;
    const torsos = [], widths = [];
    for (const p of poses) {
      const n = neckOf(p), h = hipOf(p);
      if (n && h) torsos.push(len((n.x - h.x) * a, n.y - h.y));
      const l = J(p, 'lShoulder'), r = J(p, 'rShoulder');
      if (l && r) widths.push(len((r.x - l.x) * a, r.y - l.y));
    }
    const hipsSeen = torsos.length >= 0.3 * poses.length;
    let scale = 0;
    if (hipsSeen) scale = pct(torsos, 0.5);
    else if (widths.length) scale = pct(widths, 0.9) * TORSO_PER_SHOULDER_WIDTH;
    if (!(scale > 1e-4)) return null;
    const ox = [], oy = [];
    for (const p of poses) {
      if (hipsSeen) { const h = hipOf(p); if (h) { ox.push(h.x); oy.push(h.y); } }
      else { const n = neckOf(p); if (n) { ox.push(n.x); oy.push(n.y + scale); } }
    }
    if (!ox.length) return null;
    const originX = pct(ox, 0.5), originY = pct(oy, 0.5);

    const count = Math.max(8, Math.round(duration * this.fps));
    const series = {};
    for (const n of JOINTS) {
      const ts = [], ps = [];
      for (const p of poses) { const j = J(p, n); if (!j) continue; ts.push(p.t - t0); ps.push({ x: (j.x - originX) * a / scale, y: (j.y - originY) / scale }); }
      if (!(ts.length >= 0.35 * poses.length)) continue;
      if (this.spike > 0 && ps.length >= 3) {
        for (let i = 1; i < ps.length - 1; i++) {
          if (!(ts[i + 1] - ts[i - 1] < 0.25)) continue;
          const m = { x: (ps[i - 1].x + ps[i + 1].x) * 0.5, y: (ps[i - 1].y + ps[i + 1].y) * 0.5 };
          const out = len(ps[i].x - m.x, ps[i].y - m.y);
          if (out > this.spike && len(ps[i + 1].x - ps[i - 1].x, ps[i + 1].y - ps[i - 1].y) < out / 2) { ps[i] = m; this.lastSpikes += 1; }
        }
      }
      const out = new Array(count); let k = 0;
      for (let i = 0; i < count; i++) {
        const t = duration * i / count;
        while (k + 1 < ts.length && ts[k + 1] <= t) k += 1;
        if (t <= ts[0]) out[i] = ps[0];
        else if (k + 1 >= ts.length) out[i] = ps[ts.length - 1];
        else { const f = (t - ts[k]) / Math.max(1e-9, ts[k + 1] - ts[k]); out[i] = { x: ps[k].x + (ps[k + 1].x - ps[k].x) * f, y: ps[k].y + (ps[k + 1].y - ps[k].y) * f }; }
      }
      out.push(ps[ts.length - 1]);
      series[n] = out;
    }
    if (!(series.neck || (series.lShoulder && series.rShoulder))) return null;
    for (const n of Object.keys(series)) {
      const raw = series[n], s = raw.slice();
      for (let i = 1; i < raw.length - 1; i++) s[i] = { x: raw[i - 1].x * 0.25 + raw[i].x * 0.5 + raw[i + 1].x * 0.25, y: raw[i - 1].y * 0.25 + raw[i].y * 0.5 + raw[i + 1].y * 0.25 };
      series[n] = s;
    }
    const wander = [];
    for (const n of JOINTS) {
      const s = series[n]; if (!s) continue;
      let mx = 0, my = 0; for (const p of s) { mx += p.x; my += p.y; } mx /= s.length; my /= s.length;
      let v = 0; for (const p of s) { const dx = p.x - mx, dy = p.y - my; v += dx * dx + dy * dy; }
      wander.push(Math.sqrt(v / s.length));
    }
    wander.sort((x, y) => y - x);
    this.lastMovement = wander.length >= 2 ? wander[1] : (wander[0] ?? 0);
    if (!(this.lastMovement >= this.minMovement)) return null;
    const blendFrom = Math.floor(count * (1 - this.loopBlend));
    for (const n of Object.keys(series)) {
      const s = series[n].map((p) => ({ ...p }));
      const gx = s[0].x - s[count].x, gy = s[0].y - s[count].y;
      for (let i = blendFrom; i <= count; i++) { const x = (i - blendFrom) / Math.max(1, count - blendFrom), w = x * x * (3 - 2 * x); s[i].x += gx * w; s[i].y += gy * w; }
      const ring = s.slice(0, count).map((p) => ({ ...p }));
      for (let i = 0; i < count; i++) {
        if (Math.min(i, count - i) > 3) continue;
        const p0 = ring[(i - 1 + count) % count], p1 = ring[i], p2 = ring[(i + 1) % count];
        s[i] = { x: p0.x * 0.25 + p1.x * 0.5 + p2.x * 0.25, y: p0.y * 0.25 + p1.y * 0.5 + p2.y * 0.25 };
      }
      s[count] = { ...s[0] };
      series[n] = s;
    }
    const frames = [];
    for (let i = 0; i <= count; i++) {
      const joints = {};
      for (const n of Object.keys(series)) joints[n] = { x: series[n][i].x, y: series[n][i].y, c: 1 };
      frames.push({ t: i === count ? duration : duration * i / count, joints });
    }
    return { duration, frames, movement: this.lastMovement, spikes: this.lastSpikes };
  }
}

/** How many beats the recorded move should last: the nearest multiple of 4 (at least 4) at `bpm`. */
export function beatsFor(clip, bpm) {
  return Math.max(4, Math.round(clip.duration * bpm / 60 / 4) * 4);
}
