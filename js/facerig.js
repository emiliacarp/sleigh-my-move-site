// facerig.js — the photo face comes alive: a triangle mesh over the face's landmarks, warped on the GPU (WebGL).
// The jaw drops with the vocals (lower lip, chin and jaw move together; the lips part over a dark mouth with a hint of
// teeth), the upper lids come down to blink, the brows lift. Everything outside the face oval stays put, and the oval
// has a soft edge. All faces render into one atlas canvas per frame; the stage then draws its pieces as heads.
import { OVAL, LIPS_OUT_UP, LIPS_OUT_LO, LIPS_IN_UP, LIPS_IN_LO, EYE_PAIRS, CREASE, BROWS, FOREHEAD } from './faces.js';

const SLOT_W = 512, SLOT_H = 704;

// ---- Delaunay (Bowyer–Watson): fine for the ~220 points of one face ----
export function delaunay(pts) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
  const d = Math.max(maxX - minX, maxY - minY) * 20, mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
  const P = [...pts, { x: mx - d, y: my - d }, { x: mx + d, y: my - d }, { x: mx, y: my + d }];
  const n = pts.length;
  const circ = (a, b, c) => {
    const A = P[a], B = P[b], C = P[c];
    const D = 2 * (A.x * (B.y - C.y) + B.x * (C.y - A.y) + C.x * (A.y - B.y));
    if (Math.abs(D) < 1e-12) return { x: 0, y: 0, r2: Infinity };
    const a2 = A.x * A.x + A.y * A.y, b2 = B.x * B.x + B.y * B.y, c2 = C.x * C.x + C.y * C.y;
    const x = (a2 * (B.y - C.y) + b2 * (C.y - A.y) + c2 * (A.y - B.y)) / D, y = (a2 * (C.x - B.x) + b2 * (A.x - C.x) + c2 * (B.x - A.x)) / D;
    return { x, y, r2: (A.x - x) ** 2 + (A.y - y) ** 2 };
  };
  let tris = [{ v: [n, n + 1, n + 2], c: circ(n, n + 1, n + 2) }];
  for (let i = 0; i < n; i++) {
    const p = P[i], bad = [], keep = [];
    for (const t of tris) ((p.x - t.c.x) ** 2 + (p.y - t.c.y) ** 2 < t.c.r2 ? bad : keep).push(t);
    const edges = new Map();
    for (const t of bad) for (let e = 0; e < 3; e++) {
      const a = t.v[e], b = t.v[(e + 1) % 3], key = a < b ? `${a},${b}` : `${b},${a}`;
      edges.set(key, edges.has(key) ? null : [a, b]);
    }
    for (const e of edges.values()) if (e) keep.push({ v: [e[0], e[1], i], c: circ(e[0], e[1], i) });
    tris = keep;
  }
  return tris.filter((t) => t.v.every((v) => v < n)).map((t) => t.v);
}

function inside(poly, p) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Build the mesh of one face crop (from faces.js). */
export function buildRig(face) {
  const { lm, w, h, F } = face;
  const ids = Object.keys(lm).map(Number);
  const pts = [], index = {};
  for (const i of ids) { index[i] = pts.length; pts.push({ x: lm[i].x, y: lm[i].y }); }
  // fixed rings: on the crop's own oval (the soft edge) and just inside it
  const ringStart = pts.length;
  for (const [k, n] of [[1.0, 40], [0.9, 32]]) for (let a = 0; a < n; a++) {
    const t = a / n * Math.PI * 2 + (k < 1 ? 0.05 : 0);
    pts.push({ x: w / 2 + Math.cos(t) * w / 2 * k, y: h / 2 + Math.sin(t) * h / 2 * k });
  }
  // drop ring points that land on the face itself (a big face in a small oval)
  const ovalPoly = OVAL.map((i) => lm[i]);
  const fixed = new Set();
  const keepPts = [], remap = [];
  pts.forEach((p, i) => {
    if (i >= ringStart && inside(ovalPoly, p)) { remap.push(-1); return; }
    remap.push(keepPts.length); keepPts.push(p); if (i >= ringStart) fixed.add(keepPts.length - 1);
  });
  for (const k of Object.keys(index)) index[k] = remap[index[k]];
  // the mouth: a closed-mouth photo gets a hole between the lips that opens; an open-mouth photo keeps its teeth
  const gap = Math.hypot(lm[13].x - lm[14].x, lm[13].y - lm[14].y) / F;
  const openPhoto = gap > 0.03;
  // per-vertex weights for each expression, in crop px per unit of the control
  const n = keepPts.length;
  const jaw = new Float32Array(n), browW = new Float32Array(n), upperLip = new Float32Array(n);
  const blinkTo = new Int32Array(n).fill(-1), blinkW = new Float32Array(n);
  const mouthY = (lm[61].y + lm[291].y) / 2, mouthX = (lm[61].x + lm[291].x) / 2, mouthHalf = Math.abs(lm[291].x - lm[61].x) / 2;
  const faceHalf = face.faceW / 2;
  const lower = new Set([...LIPS_OUT_LO, ...LIPS_IN_LO, 152, 199, 175, 18, 200, 428, 208, 32, 262, 418, 194, 148, 176, 149, 377, 400, 378]);
  for (let v = 0; v < n; v++) {
    if (fixed.has(v)) continue;
    const p = keepPts[v];
    const vert = ss(mouthY - 0.01 * F, mouthY + 0.07 * F, p.y);
    const horiz = 1 - ss(0.5 * faceHalf, 1.05 * faceHalf, Math.abs(p.x - mouthX));
    jaw[v] = vert * horiz;
  }
  const set = (i, arr, val) => { const v = index[i]; if (v != null && v >= 0) arr[v] = val; };
  for (const i of lower) set(i, jaw, 1);
  // the upper lip stays with the face (a smile's corners sit higher than its middle, so the soft weight above would
  // otherwise drag the upper lip down with the jaw and the teeth with it)
  for (const i of [...LIPS_IN_UP, ...LIPS_OUT_UP]) set(i, jaw, 0);
  for (const i of [61, 291, 78, 308]) set(i, jaw, 0.4);
  for (const i of LIPS_IN_UP.slice(2, -2)) set(i, upperLip, 1);
  for (const i of BROWS) set(i, browW, 1);
  for (const i of FOREHEAD) set(i, browW, 0.45);
  for (const i of CREASE) set(i, browW, 0.25);
  for (const [up, lo] of EYE_PAIRS) { const a = index[up], b = index[lo]; if (a >= 0 && b >= 0) { blinkTo[a] = b; blinkW[a] = 0.92; } }
  for (const i of CREASE) { const v = index[i]; if (v >= 0) blinkW[v] = 0.0; }
  const innerIdx = { up: LIPS_IN_UP.map((i) => index[i]), lo: LIPS_IN_LO.map((i) => index[i]) };
  // Triangulate the face WITH THE MOUTH OPEN (the jaw dropped all the way): then no triangle bridges the lips, and
  // every triangle inside the open inner lip is the hole. (Triangulated closed, a thin closed mouth gets triangles that
  // join the upper lip to the lower one and stretch lip skin over the opening.)
  const jawAmount = (openPhoto ? 0.055 : 0.1) * F;
  const triPts = openPhoto ? keepPts : keepPts.map((p, v) => ({ x: p.x, y: p.y + jaw[v] * jawAmount }));
  const tris = delaunay(triPts);
  const innerOpen = [...LIPS_IN_UP, ...[...LIPS_IN_LO].reverse()].map((i) => triPts[index[i]]).filter(Boolean);
  const innerSet = new Set([...LIPS_IN_UP, ...LIPS_IN_LO].map((i) => index[i]).filter((v) => v != null && v >= 0));
  const kept = tris.filter((t) => {
    if (openPhoto) return true;
    if (t.every((v) => innerSet.has(v))) return false;
    const c = { x: (triPts[t[0]].x + triPts[t[1]].x + triPts[t[2]].x) / 3, y: (triPts[t[0]].y + triPts[t[1]].y + triPts[t[2]].y) / 3 };
    return !inside(innerOpen, c);
  });
  return {
    face, pts: keepPts, tris: kept, jaw, browW, upperLip, blinkTo, blinkW, F, openPhoto, innerIdx, mouthHalf,
    jawAmount, n,
    eyeIdx: EYE_PAIRS.map(([up, lo]) => [index[up], index[lo]]),
    crease: CREASE.map((i) => [index[i], i]),
  };
}

/** The vertex positions for one expression: open 0..1 (jaw), blink 0..1, brow 0..1, smile 0..1. */
export function deform(rig, ex, out) {
  const { pts, jaw, browW, upperLip, blinkTo, blinkW, n, F } = rig;
  const J = (ex.open || 0) * rig.jawAmount, B = (ex.brow || 0) * 0.045 * F, bl = Math.min(1, ex.blink || 0), sm = ex.smile || 0;
  for (let v = 0; v < n; v++) {
    const p = pts[v];
    let x = p.x, y = p.y + J * jaw[v] - B * browW[v] - J * 0.12 * upperLip[v];
    out[v * 2] = x; out[v * 2 + 1] = y;
  }
  if (bl > 0) {
    for (let v = 0; v < n; v++) {
      const t = blinkTo[v];
      if (t < 0) continue;
      const a = pts[v], b = pts[t];
      out[v * 2] += (b.x - a.x) * blinkW[v] * bl;
      out[v * 2 + 1] += (b.y - a.y) * blinkW[v] * bl;
    }
    // the crease above the lid follows halfway, so the lid's skin is not stretched thin
    for (const [v] of rig.crease) {
      if (v == null || v < 0) continue;
      // find the nearest upper lid point and move with half its motion
      let best = -1, bd = Infinity;
      for (const [up] of rig.eyeIdx) { if (up < 0) continue; const d = (pts[up].x - pts[v].x) ** 2 + (pts[up].y - pts[v].y) ** 2; if (d < bd) { bd = d; best = up; } }
      if (best >= 0) { const t = blinkTo[best]; out[v * 2 + 1] += (pts[t].y - pts[best].y) * 0.92 * bl * 0.35; }
    }
  }
  if (sm > 0) {
    const L = rig.face.lm;
    for (const [i, dir] of [[61, -1], [291, 1], [78, -1], [308, 1]]) {
      const v = rig.pts.findIndex((p) => p.x === L[i].x && p.y === L[i].y);
      if (v >= 0) { out[v * 2] += dir * sm * 0.025 * F; out[v * 2 + 1] -= sm * 0.02 * F; }
    }
  }
  return out;
}

// ---- WebGL: all faces into one atlas ----
const VS = `attribute vec2 p; attribute vec2 uv; uniform vec2 slot; varying vec2 v;
void main(){ v = uv; vec2 q = (p / slot) * 2.0 - 1.0; gl_Position = vec4(q.x, -q.y, 0.0, 1.0); }`;
const FS = `precision mediump float; varying vec2 v; uniform sampler2D tex; uniform vec2 texSize;
void main(){ vec2 c = (v * texSize - texSize * 0.5) / (texSize * 0.5); float d = length(c);
  float a = 1.0 - smoothstep(0.84, 1.0, d); vec4 t = texture2D(tex, v); gl_FragColor = vec4(t.rgb * a, a); }`;
const VS2 = `attribute vec2 p; attribute vec4 col; uniform vec2 slot; varying vec4 c;
void main(){ c = col; vec2 q = (p / slot) * 2.0 - 1.0; gl_Position = vec4(q.x, -q.y, 0.0, 1.0); }`;
const FS2 = `precision mediump float; varying vec4 c; void main(){ gl_FragColor = vec4(c.rgb * c.a, c.a); }`;

export class FaceAtlas {
  constructor(slots = 4) {
    this.slots = slots;
    this.canvas = document.createElement('canvas');
    this.canvas.width = SLOT_W * 2; this.canvas.height = SLOT_H * Math.ceil(slots / 2);
    const gl = this.canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true, preserveDrawingBuffer: true });
    this.gl = gl;
    this.entries = new Map();
    if (!gl) return;
    const prog = (vs, fs) => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
      gl.linkProgram(p); return p;
    };
    this.tex = prog(VS, FS); this.flat = prog(VS2, FS2);
    this.buf = gl.createBuffer(); this.uvBuf = gl.createBuffer(); this.idx = gl.createBuffer(); this.fbuf = gl.createBuffer(); this.cbuf = gl.createBuffer();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Register a face in a slot (0..3). */
  set(slot, rig) {
    const gl = this.gl;
    const e = { rig, pos: new Float32Array(rig.n * 2) };
    if (gl) {
      e.texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, e.texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, rig.face.canvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const uv = new Float32Array(rig.n * 2);
      rig.pts.forEach((p, i) => { uv[i * 2] = p.x / rig.face.w; uv[i * 2 + 1] = p.y / rig.face.h; });
      e.uv = uv;
      e.indices = new Uint16Array(rig.tris.flat());
    }
    this.entries.set(slot, e);
  }
  clear(slot) { this.entries.delete(slot); }

  /** Where slot `s` sits in the atlas canvas (px). */
  rect(slot) { return { x: (slot % 2) * SLOT_W, y: Math.floor(slot / 2) * SLOT_H, w: SLOT_W, h: SLOT_H }; }

  /** Render every face with its expression: exprs = { slot: {open, blink, brow, smile} } */
  render(exprs) {
    const gl = this.gl;
    if (!gl) return false;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    for (const [slot, e] of this.entries) {
      const ex = exprs[slot] || {};
      const r = e.rig, R = this.rect(slot);
      deform(r, ex, e.pos);
      gl.viewport(R.x, this.canvas.height - R.y - SLOT_H, SLOT_W, SLOT_H);
      // the inside of the mouth (only when the photo's mouth is closed: then the lips part over it)
      if (!r.openPhoto && (ex.open || 0) > 0.01) this.mouth(e, r);
      gl.useProgram(this.tex);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, e.pos, gl.DYNAMIC_DRAW);
      let loc = gl.getAttribLocation(this.tex, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf); gl.bufferData(gl.ARRAY_BUFFER, e.uv, gl.STATIC_DRAW);
      loc = gl.getAttribLocation(this.tex, 'uv'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(gl.getUniformLocation(this.tex, 'slot'), SLOT_W, SLOT_H);
      gl.uniform2f(gl.getUniformLocation(this.tex, 'texSize'), r.face.w, r.face.h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, e.texture);
      gl.uniform1i(gl.getUniformLocation(this.tex, 'tex'), 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, e.indices, gl.DYNAMIC_DRAW);
      gl.drawElements(gl.TRIANGLES, e.indices.length, gl.UNSIGNED_SHORT, 0);
      gl.disableVertexAttribArray(gl.getAttribLocation(this.tex, 'uv'));
    }
    return true;
  }

  mouth(e, r) {
    const gl = this.gl, P = e.pos;
    const up = r.innerIdx.up.filter((v) => v >= 0), lo = r.innerIdx.lo.filter((v) => v >= 0);
    const ring = [...up, ...[...lo].reverse()];
    let cx = 0, cy = 0;
    for (const v of ring) { cx += P[v * 2]; cy += P[v * 2 + 1]; }
    cx /= ring.length; cy /= ring.length;
    const verts = [], cols = [];
    const dark = [0.16, 0.03, 0.06, 1], deep = [0.32, 0.07, 0.10, 1];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      verts.push(cx, cy, P[a * 2], P[a * 2 + 1], P[b * 2], P[b * 2 + 1]);
      cols.push(...dark, ...(i < up.length ? dark : deep), ...(i + 1 < up.length ? dark : deep));
    }
    // a hint of upper teeth: a band under the upper lip, never more than a third of the opening
    const gapPx = Math.hypot(P[up[5] * 2] - P[lo[4] * 2], P[up[5] * 2 + 1] - P[lo[4] * 2 + 1]);
    // a hint of upper teeth: a band under the upper lip, never more than a third of the opening, lit at the top and
    // falling into shade at its edge and its ends (so it reads as a row of teeth in a mouth, not a white sticker)
    const tH = Math.min(0.028 * r.F, gapPx * 0.3);
    const lit = (w) => [0.9 * w + 0.3 * (1 - w), 0.87 * w + 0.12 * (1 - w), 0.83 * w + 0.14 * (1 - w), 1];
    const n = up.length;
    for (let i = 1; i < n - 2; i++) {
      const a = up[i], b = up[i + 1];
      const ax = P[a * 2], ay = P[a * 2 + 1] - 0.004 * r.F, bx = P[b * 2], by = P[b * 2 + 1] - 0.004 * r.F;
      const wa = Math.min(1, 2.2 * Math.sin(Math.PI * i / (n - 1))), wb = Math.min(1, 2.2 * Math.sin(Math.PI * (i + 1) / (n - 1)));
      const ha = tH * wa, hb = tH * wb;
      verts.push(ax, ay, bx, by, ax, ay + ha, bx, by, bx, by + hb, ax, ay + ha);
      cols.push(...lit(wa), ...lit(wb), ...lit(wa * 0.8), ...lit(wb), ...lit(wb * 0.8), ...lit(wa * 0.8));
    }
    gl.useProgram(this.flat);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fbuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW);
    let loc = gl.getAttribLocation(this.flat, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cbuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cols), gl.DYNAMIC_DRAW);
    loc = gl.getAttribLocation(this.flat, 'col'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0);
    gl.uniform2f(gl.getUniformLocation(this.flat, 'slot'), SLOT_W, SLOT_H);
    gl.drawArrays(gl.TRIANGLES, 0, verts.length / 2);
    gl.disableVertexAttribArray(loc);
  }
}
export { SLOT_W, SLOT_H };
