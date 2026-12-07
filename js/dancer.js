// dancer.js — the neon dancers, ported to Canvas 2D from Steal My Move's DancerPainter.swift (the 12-07 look):
// volumes with a lit side and a shadow side, a rim light in the player's color, a soft aura, the three-stroke neon line
// (neonFar 0.10 / neonWide 0.20 / neonTight 0.42 at widths 0.52 / 0.30 / 0.13 body units), trousers in a mid-tone of
// the player's color, shoes with soles, mitten hands with a thumb. The drawn head is replaced by the friend's photo
// face (heads.js), passed in as `drawHead`. Joints: body units, origin = hips, 1.0 = neck to hip, x right, y down.
import { BODY_REST } from './livebody.js';

export const PALETTE = [
  [1.00, 0.25, 0.55],   // hot pink
  [0.20, 0.90, 1.00],   // cyan
  [1.00, 0.85, 0.15],   // yellow
  [0.55, 1.00, 0.35],   // lime
  [1.00, 0.55, 0.12],   // orange
  [0.72, 0.45, 1.00],   // violet
];
export const GOLD = [1.0, 0.84, 0.2];
export const STYLES = ['sweater', 'hoodie', 'tracksuit', 'bomber'];

const lightX = -0.55, lightY = -0.83;
export const neonFar = 0.10, neonWide = 0.20, neonTight = 0.42;

const css = (c, a = 1) => `rgba(${Math.round(Math.min(1, c[0]) * 255)},${Math.round(Math.min(1, c[1]) * 255)},${Math.round(Math.min(1, c[2]) * 255)},${a})`;
const mixc = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const scale = (a, k) => [Math.min(1, a[0] * k), Math.min(1, a[1] * k), Math.min(1, a[2] * k)];
const tint = (a, k) => mixc(a, [1, 1, 1], k);
const shadowOf = (a) => scale(mixc(a, [0.20, 0.07, 0.42], 0.42), 0.92);

const toneCache = new Map();
export function tones(rgb) {
  const key = rgb.join(',');
  if (toneCache.has(key)) return toneCache.get(key);
  const jacket = scale(mixc(rgb, [0.16, 0.10, 0.34], 0.55), 0.78);
  const trousers = scale(mixc(rgb, [0.30, 0.26, 0.78], 0.22), 0.76);
  const face = tint(rgb, 0.80);
  const T = {
    rgb, main: css(rgb), lit: css(tint(rgb, 0.16)), shade: css(shadowOf(rgb)), rim: css(tint(rgb, 0.62)), pale: css(tint(rgb, 0.72)),
    bright: css(tint(rgb, 0.35)), dark: css(jacket), darkShade: css(scale(shadowOf(jacket), 0.8)),
    leg: css(trousers), legShade: css(scale(shadowOf(trousers), 0.86)),
    skin: css(face), skinShade: css(mixc(mixc(face, rgb, 0.30), [0.45, 0.25, 0.6], 0.18)),
    white: '#fff', whiteShade: css(tint(rgb, 0.55)),
    aura: (g) => { g.addColorStop(0, css(rgb, 0.52)); g.addColorStop(0.55, css(rgb, 0.24)); g.addColorStop(1, css(rgb, 0)); return g; },
  };
  toneCache.set(key, T);
  return T;
}

/** A tapering limb from radius ra at a to rb at b, into `base`; the same smaller and pushed to the light, into `lit`. */
function capsule(base, lit, a, ra, b, rb) {
  const th = Math.atan2(b.y - a.y, b.x - a.x), q = Math.PI / 2;
  base.moveTo(a.x - Math.sin(th) * ra, a.y + Math.cos(th) * ra);
  base.arc(a.x, a.y, ra, th + q, th + 3 * q, false);
  base.arc(b.x, b.y, rb, th - q, th + q, false);
  base.closePath();
  if (!lit) return;
  const k = 0.70, push = 0.27, la = ra * k, lb = rb * k;
  const a2 = { x: a.x + lightX * ra * push, y: a.y + lightY * ra * push }, b2 = { x: b.x + lightX * rb * push, y: b.y + lightY * rb * push };
  lit.moveTo(a2.x - Math.sin(th) * la, a2.y + Math.cos(th) * la);
  lit.arc(a2.x, a2.y, la, th + q, th + 3 * q, false);
  lit.arc(b2.x, b2.y, lb, th - q, th + q, false);
  lit.closePath();
}
const mix = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

/**
 * Draw one dancer.
 * opts: { joints, at: {x,y} (screen hips), u (px per body unit), rgb, style, floorY (screen), glow (0..1), winner,
 *         drawHead(ctx, head) with head = { neck, top (head joint), u, tilt }, behindHead(ctx, head) optional,
 *         lean, squash, hold (an item in the right hand: 'mug'), alpha }
 */
export function drawDancer(ctx, o) {
  const u = o.u, c = o.at, j = o.joints, style = o.style || 'hoodie';
  const T = tones(o.winner ? mixc(o.rgb, GOLD, 0.0) : o.rgb);
  const lean = o.lean || 0, squash = o.squash || 0;
  const sy = 1 + squash, sx = 1 - 0.55 * squash, footLine = 1.2;
  const pt = (n) => {
    const p = j[n] ?? BODY_REST[n];
    let x = p.x, y = p.y;
    if (y < 0) x -= lean * y;
    y = footLine + (y - footLine) * sy; x *= sx;
    return { x: c.x + x * u, y: c.y + y * u };
  };
  const head = pt('head'), neck = pt('neck');
  const ls = pt('lShoulder'), rs = pt('rShoulder'), le = pt('lElbow'), re = pt('rElbow'), lw = pt('lWrist'), rw = pt('rWrist');
  const lh = pt('lHip'), rh = pt('rHip'), lk = pt('lKnee'), rk = pt('rKnee'), la = pt('lAnkle'), ra = pt('rAnkle');
  const hipC = mix(lh, rh, 0.5), shC = mix(ls, rs, 0.5);

  let upx = neck.x - hipC.x, upy = neck.y - hipC.y;
  const spine = Math.max(0.001, Math.hypot(upx, upy)); upx /= spine; upy /= spine;
  let axx = rs.x - ls.x, axy = rs.y - ls.y;
  const wide = Math.hypot(axx, axy);
  if (wide > 0.05 * u) { axx /= wide; axy /= wide; } else { axx = -upy; axy = upx; }
  const halfS = Math.max(wide / 2, 0.21 * u) + 0.075 * u;
  let hxx = rh.x - lh.x, hxy = rh.y - lh.y;
  const hipWide = Math.hypot(hxx, hxy);
  if (hipWide > 0.05 * u) { hxx /= hipWide; hxy /= hipWide; } else { hxx = axx; hxy = axy; }
  const halfH = Math.max(hipWide / 2, 0.15 * u) + 0.105 * u;
  const lsO = { x: shC.x - axx * halfS, y: shC.y - axy * halfS }, rsO = { x: shC.x + axx * halfS, y: shC.y + axy * halfS };
  const lhO = { x: hipC.x - hxx * halfH, y: hipC.y - hxy * halfH }, rhO = { x: hipC.x + hxx * halfH, y: hipC.y + hxy * halfH };
  const pinch = 0.055 * u;
  const lwst = (() => { const p = mix(lsO, lhO, 0.62); return { x: p.x + axx * pinch, y: p.y + axy * pinch }; })();
  const rwst = (() => { const p = mix(rsO, rhO, 0.62); return { x: p.x - axx * pinch, y: p.y - axy * pinch }; })();
  const nl = { x: neck.x - axx * 0.13 * u, y: neck.y - axy * 0.13 * u }, nr = { x: neck.x + axx * 0.13 * u, y: neck.y + axy * 0.13 * u };
  const mid = mix(neck, hipC, 0.5);
  const torsoShape = (f) => {
    const p = new Path2D();
    const P = (q) => f(q);
    let a = P(nl); p.moveTo(a.x, a.y); a = P(nr); p.lineTo(a.x, a.y);
    const qc = (to, ctl) => { const t2 = P(to), c2 = P(ctl); p.quadraticCurveTo(c2.x, c2.y, t2.x, t2.y); };
    qc(rsO, { x: (nr.x + rsO.x) / 2 + upx * 0.05 * u, y: (nr.y + rsO.y) / 2 + upy * 0.05 * u });
    qc(rwst, { x: rsO.x - upx * 0.30 * spine + axx * 0.03 * u, y: rsO.y - upy * 0.30 * spine + axy * 0.03 * u });
    a = P(rhO); p.lineTo(a.x, a.y);
    qc(lhO, { x: hipC.x - upx * 0.14 * u, y: hipC.y - upy * 0.14 * u });
    a = P(lwst); p.lineTo(a.x, a.y);
    qc(lsO, { x: lsO.x - upx * 0.30 * spine - axx * 0.03 * u, y: lsO.y - upy * 0.30 * spine - axy * 0.03 * u });
    qc(nl, { x: (nl.x + lsO.x) / 2 + upx * 0.05 * u, y: (nl.y + lsO.y) / 2 + upy * 0.05 * u });
    p.closePath();
    return p;
  };
  const litDX = lightX * 0.055 * u, litDY = lightY * 0.055 * u;
  const torsoB = torsoShape((q) => q), torsoL = torsoShape((q) => ({ x: mid.x + (q.x - mid.x) * 0.80 + litDX, y: mid.y + (q.y - mid.y) * 0.84 + litDY }));

  // legs
  const thigh = 0.165 * u, knee = 0.128 * u, ankle = 0.098 * u;
  const legsB = new Path2D(), legsL = new Path2D();
  for (const [hp, kn, an] of [[lh, lk, la], [rh, rk, ra]]) { capsule(legsB, legsL, hp, thigh, kn, knee); capsule(legsB, legsL, kn, knee, an, ankle); }

  // shoes
  const soles = new Path2D(), uppers = new Path2D();
  let lowFoot = -Infinity;
  for (const [an, kn, side] of [[la, lk, -1], [ra, rk, 1]]) {
    let dx = an.x - kn.x, dy = an.y - kn.y;
    const sh = Math.max(0.001, Math.hypot(dx, dy)); dx /= sh; dy /= sh;
    const down = (an.y - hipC.y) / u;
    const grounded = Math.min(1, Math.max(0, (down - 0.80) / 0.25));
    let tx = side * dy * (1 - grounded) + side * grounded, ty = -side * dx * (1 - grounded) + 0.30 * (1 - grounded);
    const tl = Math.max(0.001, Math.hypot(tx, ty)); tx /= tl; ty /= tl;
    const nx = -side * ty, ny = side * tx;
    const ox = an.x, oy = an.y + 0.035 * u;
    const L = (x, y) => [ox + (tx * x + nx * y) * u, oy + (ty * x + ny * y) * u];
    const mv = (p, x, y) => p.moveTo(...L(x, y)), ln = (p, x, y) => p.lineTo(...L(x, y));
    const qd = (p, cx, cy, x, y) => { const a = L(cx, cy), b = L(x, y); p.quadraticCurveTo(a[0], a[1], b[0], b[1]); };
    mv(uppers, -0.125, -0.10); qd(uppers, -0.03, -0.125, 0.06, -0.085); qd(uppers, 0.25, -0.075, 0.33, 0.045);
    ln(uppers, 0.33, 0.085); ln(uppers, -0.15, 0.085); qd(uppers, -0.17, -0.02, -0.125, -0.10); uppers.closePath();
    mv(soles, -0.16, 0.06); ln(soles, 0.335, 0.06); qd(soles, 0.385, 0.10, 0.335, 0.135); ln(soles, -0.16, 0.135); qd(soles, -0.20, 0.10, -0.16, 0.06); soles.closePath();
    mv(soles, 0.03, -0.045); ln(soles, 0.105, -0.05); ln(soles, 0.16, 0.045); ln(soles, 0.085, 0.045); soles.closePath();
    lowFoot = Math.max(lowFoot, an.y);
  }

  // arms + hands
  const shoulderR = 0.142 * u, elbowR = 0.112 * u, wristR = 0.088 * u;
  const armsB = new Path2D(), armsL = new Path2D(), skinB = new Path2D(), skinL = new Path2D(), cuffs = new Path2D();
  const hands = [], frontHands = [];
  for (const [sh, el, wr] of [[ls, le, lw], [rs, re, rw]]) {
    capsule(armsB, armsL, sh, shoulderR, el, elbowR);
    capsule(armsB, armsL, el, elbowR, wr, wristR * 1.06);
    if (style === 'bomber' || style === 'hoodie' || style === 'sweater') { const cp = mix(el, wr, 0.84); cuffs.moveTo(cp.x, cp.y); cuffs.lineTo(wr.x, wr.y); }
    let dx = wr.x - el.x, dy = wr.y - el.y;
    const fore = Math.max(0.001, Math.hypot(dx, dy)); dx /= fore; dy /= fore;
    let nx = -dy, ny = dx;
    if (nx * (hipC.x - wr.x) + ny * (-0.6 * u) < 0) { nx = -nx; ny = -ny; }
    const p0 = { x: wr.x + dx * 0.035 * u, y: wr.y + dy * 0.035 * u }, p1 = { x: wr.x + dx * 0.185 * u, y: wr.y + dy * 0.185 * u };
    capsule(skinB, skinL, { x: wr.x + (dx * 0.05 + nx * 0.07) * u, y: wr.y + (dy * 0.05 + ny * 0.07) * u }, 0.05 * u,
      { x: wr.x + (dx * 0.13 + nx * 0.165) * u, y: wr.y + (dy * 0.13 + ny * 0.165) * u }, 0.043 * u);
    capsule(skinB, skinL, p0, 0.095 * u, p1, 0.108 * u);
    hands.push({ at: mix(p0, p1, 0.5), dir: { x: dx, y: dy } });
    // a hand on the face (a facepalm, a hand on the chin) is drawn again over the photo, or it would vanish behind it
    if (o.handsFront && Math.hypot(wr.x - head.x, wr.y - head.y) < 0.4 * u) {
      const ab = new Path2D(), al = new Path2D(), fb = new Path2D(), fl = new Path2D();
      capsule(ab, al, mix(el, wr, 0.55), wristR * 1.0, wr, wristR * 1.06);
      // a flat open palm over the face (rounder than the fist, so it reads as a hand)
      const pc = { x: wr.x + dx * 0.14 * u, y: wr.y + dy * 0.14 * u }, ang = Math.atan2(dy, dx);
      fb.ellipse(pc.x, pc.y, 0.2 * u, 0.15 * u, ang, 0, Math.PI * 2);
      fl.ellipse(pc.x - 0.012 * u, pc.y - 0.012 * u, 0.18 * u, 0.13 * u, ang, 0, Math.PI * 2);
      frontHands.push([ab, al, fb, fl]);
    }
  }
  capsule(skinB, skinL, neck, 0.085 * u, mix(neck, head, 0.45), 0.08 * u);

  const headInfo = { neck, top: head, u, rgb: o.rgb, winner: o.winner, glow: o.glow ?? 1 };
  ctx.save();
  if (o.alpha != null) ctx.globalAlpha = o.alpha;

  // 1. the aura
  const pulse = o.pulse || 0;
  if (o.glow !== 0) {
    const R = 1.62 * u * (1 + 0.06 * Math.min(1.5, Math.max(0, pulse)));
    ctx.save();
    ctx.translate((hipC.x + head.x) / 2, (head.y + Math.max(la.y, ra.y)) / 2);
    ctx.scale(1, 1.42);
    ctx.globalAlpha *= Math.min(1, 0.78 + 0.22 * pulse) * (o.glow ?? 1);
    const g = ctx.createRadialGradient(0, 0, 0.25 * u, 0, 0, R);
    if (o.winner) { g.addColorStop(0, css(GOLD, 0.5)); g.addColorStop(0.55, css(GOLD, 0.2)); g.addColorStop(1, css(GOLD, 0)); } else T.aura(g);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // 2. the floor: a shadow where the feet touch, and the legs again in the gloss
  if (o.floorY != null) {
    const gap = Math.max(0, (o.floorY - lowFoot) / u - 0.14), touch = 1 - Math.min(1, gap / 0.9);
    if (touch > 0.05) {
      ctx.fillStyle = `rgba(0,0,0,${0.42 * touch})`;
      ctx.beginPath();
      for (const an of [la, ra]) { const w = (0.30 - 0.10 * (1 - touch)) * u; ctx.ellipse(an.x, o.floorY + 0.06 * u, w, 0.055 * u, 0, 0, Math.PI * 2); }
      ctx.fill();
    }
    ctx.save();
    ctx.translate(0, 2 * o.floorY + 0.10 * u); ctx.scale(1, -1);
    const g = ctx.createLinearGradient(0, o.floorY, 0, o.floorY - 1.25 * u);
    g.addColorStop(0, css(o.rgb, 0.42)); g.addColorStop(1, css(o.rgb, 0));
    ctx.fillStyle = g; ctx.fill(legsB); ctx.fill(uppers);
    ctx.restore();
  }

  // 3. the neon line around the whole dancer: three strokes, under the body
  if (o.glow !== 0) {
    const edge = new Path2D();
    edge.addPath(legsB); edge.addPath(torsoB); edge.addPath(armsB); edge.addPath(skinB); edge.addPath(uppers);
    const neon = o.winner ? GOLD : o.rgb, kk = Math.min(1, 0.82 + 0.18 * pulse) * (o.glow ?? 1);
    ctx.lineJoin = 'round';
    for (const [a, w] of [[neonFar, 0.52], [neonWide, 0.30], [neonTight, 0.13]]) { ctx.strokeStyle = css(neon, a * kk); ctx.lineWidth = w * u; ctx.stroke(edge); }
  }

  // 4. the rim light
  ctx.save();
  ctx.translate(-lightX * 0.052 * u, 0.012 * u);
  ctx.fillStyle = T.rim; ctx.fill(legsB); ctx.fill(torsoB); ctx.fill(armsB); ctx.fill(skinB);
  ctx.restore();

  // 5. legs, then shoes
  const track = style === 'tracksuit';
  ctx.fillStyle = track ? T.shade : T.legShade; ctx.fill(legsB);
  ctx.fillStyle = track ? T.main : T.leg; ctx.fill(legsL);
  const strokeLine = (pts, color, w) => { ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y); ctx.strokeStyle = color; ctx.lineWidth = w * u; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); };
  if (track) { strokeLine([lh, lk, la], 'rgba(255,255,255,0.9)', 0.035); strokeLine([rh, rk, ra], 'rgba(255,255,255,0.9)', 0.035); }
  ctx.fillStyle = T.white; ctx.fill(uppers);
  ctx.fillStyle = T.bright; ctx.fill(soles);

  // 6. the body (the hood goes behind the neck first)
  if (o.behindHead) o.behindHead(ctx, headInfo);
  ctx.fillStyle = T.shade; ctx.fill(torsoB);
  ctx.fillStyle = T.main; ctx.fill(torsoL);
  const across = (kq, from = 0, to = 1) => {
    const a = kq < 0.62 ? mix(lsO, lwst, kq / 0.62) : mix(lwst, lhO, (kq - 0.62) / 0.38), b = kq < 0.62 ? mix(rsO, rwst, kq / 0.62) : mix(rwst, rhO, (kq - 0.62) / 0.38);
    return [mix(a, b, from), mix(a, b, to)];
  };
  if (style === 'hoodie') {
    const a = mix(mix(lwst, lhO, 0.10), mix(rwst, rhO, 0.10), 0.24), b = mix(mix(lwst, lhO, 0.10), mix(rwst, rhO, 0.10), 0.76);
    const d = mix(mix(lwst, lhO, 0.82), mix(rwst, rhO, 0.82), 0.14), e = mix(mix(lwst, lhO, 0.82), mix(rwst, rhO, 0.82), 0.86);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(e.x, e.y); ctx.lineTo(d.x, d.y); ctx.closePath();
    ctx.fillStyle = T.shade; ctx.globalAlpha *= 0.85; ctx.fill(); ctx.globalAlpha /= 0.85;
    const s1 = mix(neck, ls, 0.22), s2 = mix(neck, rs, 0.22);
    strokeLine([s1, mix(s1, hipC, 0.36)], 'rgba(255,255,255,0.9)', 0.032); strokeLine([s2, mix(s2, hipC, 0.36)], 'rgba(255,255,255,0.9)', 0.032);
  } else if (style === 'bomber') {
    strokeLine(across(0.95, 0.04, 0.96), T.legShade, 0.13);
    strokeLine([neck, mix(neck, hipC, 0.9)], 'rgba(255,255,255,0.92)', 0.035);
  } else if (style === 'tracksuit') {
    strokeLine(across(0.30, 0.05, 0.95), 'rgba(255,255,255,0.9)', 0.05);
    strokeLine([neck, mix(neck, hipC, 0.3)], 'rgba(255,255,255,0.9)', 0.05);
  } else if (style === 'sweater') {
    // the ugly holiday sweater: a white zigzag band, a row of dots, a ribbed hem
    const [a, b] = across(0.36, 0.03, 0.97);
    ctx.beginPath();
    const n = 7;
    for (let i = 0; i <= n * 2; i++) {
      const p = mix(a, b, i / (n * 2)), off = (i % 2 ? -0.07 : 0.07) * u;
      if (i === 0) ctx.moveTo(p.x - upx * off, p.y - upy * off); else ctx.lineTo(p.x - upx * off, p.y - upy * off);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = 0.045 * u; ctx.lineJoin = 'round'; ctx.stroke();
    const [a2, b2] = across(0.58, 0.12, 0.88);
    ctx.fillStyle = '#fff';
    for (let i = 0; i <= 4; i++) { const p = mix(a2, b2, i / 4); ctx.beginPath(); ctx.arc(p.x, p.y, 0.035 * u, 0, Math.PI * 2); ctx.fill(); }
    strokeLine(across(0.95, 0.04, 0.96), T.shade, 0.11);
    // a little snowflake on the chest
    ctx.save(); ctx.translate(mix(neck, hipC, 0.18).x, mix(neck, hipC, 0.18).y);
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 0.028 * u; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) { ctx.rotate(Math.PI / 3); ctx.beginPath(); ctx.moveTo(-0.09 * u, 0); ctx.lineTo(0.09 * u, 0); ctx.stroke(); }
    ctx.restore();
  }

  // 8. arms in front of the body
  ctx.fillStyle = T.shade; ctx.fill(armsB);
  ctx.fillStyle = T.main; ctx.fill(armsL);
  if (track) { strokeLine([ls, le, lw], 'rgba(255,255,255,0.9)', 0.035); strokeLine([rs, re, rw], 'rgba(255,255,255,0.9)', 0.035); }
  if (style === 'bomber' || style === 'hoodie' || style === 'sweater') {
    ctx.strokeStyle = style === 'bomber' ? T.legShade : T.shade; ctx.lineWidth = 0.215 * u; ctx.lineCap = 'round'; ctx.stroke(cuffs);
  }
  if (style === 'hoodie') strokeLine([mix(neck, ls, 0.6), mix(neck, rs, 0.6)], T.shade, 0.27);
  ctx.fillStyle = T.skinShade; ctx.fill(skinB);
  ctx.fillStyle = T.skin; ctx.fill(skinL);
  if (o.hold) o.hold(ctx, hands[1], u, hands[0]);

  // 9. the head (the friend's face)
  if (o.drawHead) o.drawHead(ctx, headInfo);
  for (const [ab, al, fb, fl] of frontHands) { ctx.fillStyle = T.shade; ctx.fill(ab); ctx.fillStyle = T.main; ctx.fill(al); ctx.fillStyle = T.skinShade; ctx.fill(fb); ctx.fillStyle = T.skin; ctx.fill(fl); }
  ctx.restore();
  return { head, neck, hands, hipC, lowFoot, shoulders: [ls, rs] };
}
