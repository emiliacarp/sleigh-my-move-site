// heads.js — the friend's face as the dancer's head: the warped photo from the face atlas, sat on the neck, tilted
// with it, a neon rim in the player's color, and a holiday hat. Friends without a photo get a drawn cartoon face.
const css = (c, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
export const HATS = ['santa', 'antlers', 'beanie', 'santa'];

/** Head size: the face (forehead to chin) is this many body units tall. Big on purpose: bobbleheads are funny. */
export const FACE_UNITS = 1.08;

/**
 * Draw the head. info: { neck, top, u, rgb, winner } from the dancer; cast member p: { rig, slot, hat, cartoon };
 * a: { tilt (extra radians), scale (1 = normal), squash } ; atlas: FaceAtlas
 */
export function drawHead(ctx, info, p, atlas, a = {}) {
  const { neck, top, u } = info;
  let dx = top.x - neck.x, dy = top.y - neck.y;
  const L = Math.max(1e-3, Math.hypot(dx, dy)); dx /= L; dy /= L;
  const tilt = Math.atan2(dx, -dy) * 0.8 + (a.tilt || 0);
  const base = { x: neck.x + dx * 0.08 * u, y: neck.y + dy * 0.08 * u };    // where the chin rests
  const rgb = info.winner ? [1, 0.84, 0.2] : info.rgb;
  ctx.save();
  ctx.translate(base.x, base.y);
  ctx.rotate(tilt);
  const sc = a.scale || 1;
  ctx.scale(sc * (1 + (a.squash || 0) * 0.5), sc * (1 - (a.squash || 0)));
  if (p.rig && !p.cartoon) {
    const f = p.rig.face, k = FACE_UNITS * u / f.F;
    const chin = f.lm[152];
    // the oval in screen units, centered where the crop's middle lands
    const ox = (f.w / 2 - chin.x) * k, oy = (f.h / 2 - chin.y) * k, rx = f.w / 2 * k, ry = f.h / 2 * k;
    // neon glow behind the head
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const [al, w] of [[0.10, 0.36], [0.2, 0.2], [0.4, 0.09]]) { ctx.strokeStyle = css(rgb, al * (info.glow ?? 1)); ctx.lineWidth = w * u; ctx.beginPath(); ctx.ellipse(ox, oy, rx * 0.95, ry * 0.95, 0, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
    // a dark plate under the soft edge so the face reads against the lights
    ctx.fillStyle = 'rgba(10,4,20,0.85)'; ctx.beginPath(); ctx.ellipse(ox, oy, rx * 0.93, ry * 0.93, 0, 0, Math.PI * 2); ctx.fill();
    const R = atlas.rect(p.slot);
    if (atlas.ready && !f.manual && atlas.entries.has(p.slot)) ctx.drawImage(atlas.canvas, R.x, R.y, f.w, f.h, -chin.x * k, -chin.y * k, f.w * k, f.h * k);
    else { ctx.save(); ctx.beginPath(); ctx.ellipse(ox, oy, rx * 0.92, ry * 0.92, 0, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(f.canvas, -chin.x * k, -chin.y * k, f.w * k, f.h * k); ctx.restore(); }
    // the rim on top, thin and bright
    ctx.strokeStyle = css(rgb.map((v) => v * 0.5 + 0.5), 0.95); ctx.lineWidth = 0.035 * u;
    ctx.beginPath(); ctx.ellipse(ox, oy, rx * 0.955, ry * 0.955, 0, 0, Math.PI * 2); ctx.stroke();
    const topY = oy - ry * 0.9, width = rx * 1.55;
    drawHat(ctx, p.hat, ox, (f.lm[10].y - chin.y) * k - 0.30 * f.F * k, width, u, rgb, a.hatOff);
    void topY;
  } else {
    cartoonHead(ctx, u, rgb, a.expr || {}, p);
    drawHat(ctx, p.hat, 0, -1.05 * u, 0.95 * u, u, rgb, a.hatOff);
  }
  ctx.restore();
  return { tilt, base };
}

/** A drawn face for a friend without a photo (the extras). */
function cartoonHead(ctx, u, rgb, ex, p) {
  const r = 0.46 * u, cy = -0.52 * u;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = css(rgb, 0.25); ctx.lineWidth = 0.2 * u; ctx.beginPath(); ctx.arc(0, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  const skin = rgb.map((v) => v + (1 - v) * 0.8);
  ctx.fillStyle = css(skin); ctx.beginPath(); ctx.arc(0, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = css(rgb.map((v) => v * 0.45)); ctx.beginPath(); ctx.arc(0, cy, r * 1.02, Math.PI * 1.05, Math.PI * 1.95); ctx.closePath(); ctx.fill();   // hair
  const ink = 'rgb(13,8,31)';
  const bl = Math.min(1, ex.blink || 0);
  for (const sx of [-1, 1]) {
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(sx * 0.17 * u, cy + 0.02 * u, 0.09 * u, 0.11 * u * (1 - 0.9 * bl), 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(sx * 0.17 * u, cy + 0.03 * u, 0.05 * u * (1 - 0.9 * bl), 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ink; ctx.lineWidth = 0.03 * u; ctx.lineCap = 'round';
    const by = cy - 0.14 * u - (ex.brow || 0) * 0.06 * u;
    ctx.beginPath(); ctx.moveTo(sx * 0.09 * u, by); ctx.quadraticCurveTo(sx * 0.175 * u, by - 0.06 * u, sx * 0.26 * u, by); ctx.stroke();   // arched: friendly, never angry
  }
  const open = ex.open || 0;
  ctx.fillStyle = 'rgb(60,10,25)';
  // a grin: flat top, round bottom, deeper when singing
  const mw = 0.13 * u, mh = 0.035 * u + open * 0.085 * u, my = cy + 0.17 * u;
  ctx.beginPath(); ctx.moveTo(-mw, my); ctx.quadraticCurveTo(0, my + 0.03 * u, mw, my); ctx.ellipse(0, my, mw, mh, 0, 0, Math.PI); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgb(240,236,230)'; ctx.fillRect(-mw * 0.6, my + 0.004 * u, mw * 1.2, Math.min(mh * 0.3, 0.025 * u));
  if (p.glasses) { ctx.strokeStyle = ink; ctx.lineWidth = 0.025 * u; for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(sx * 0.17 * u, cy + 0.02 * u, 0.12 * u, 0, Math.PI * 2); ctx.stroke(); } }
}

/** Holiday headwear, in the head's space: (cx, y) = the middle of where it sits, w = its width. */
export function drawHat(ctx, kind, cx, y, w, u, rgb, off = null) {
  if (!kind || kind === 'none' || off === 'gone') return;      // 'gone': the crown is on instead
  ctx.save();
  ctx.translate(cx + (off?.x || 0), y + (off?.y || 0));
  if (off?.rot) ctx.rotate(off.rot);
  if (kind === 'santa') {
    ctx.fillStyle = 'rgb(214,28,52)';
    ctx.beginPath(); ctx.moveTo(-w * 0.46, 0); ctx.quadraticCurveTo(-w * 0.1, -w * 0.95, w * 0.55, -w * 0.55); ctx.quadraticCurveTo(w * 0.2, -w * 0.5, w * 0.46, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.moveTo(-w * 0.3, -w * 0.05); ctx.quadraticCurveTo(-w * 0.05, -w * 0.7, w * 0.4, -w * 0.55); ctx.quadraticCurveTo(-w * 0.0, -w * 0.5, -w * 0.12, -w * 0.05); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgb(245,245,250)';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-w * 0.52, -w * 0.08, w * 1.04, w * 0.2, w * 0.1) : ctx.rect(-w * 0.52, -w * 0.08, w * 1.04, w * 0.2); ctx.fill();
    ctx.beginPath(); ctx.arc(w * 0.57, -w * 0.55, w * 0.1, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'antlers') {
    ctx.strokeStyle = 'rgb(140,90,55)'; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = w * 0.07;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(s * w * 0.28, 0); ctx.quadraticCurveTo(s * w * 0.42, -w * 0.35, s * w * 0.35, -w * 0.62); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s * w * 0.38, -w * 0.3); ctx.lineTo(s * w * 0.58, -w * 0.42); ctx.moveTo(s * w * 0.37, -w * 0.48); ctx.lineTo(s * w * 0.2, -w * 0.6); ctx.stroke();
    }
    ctx.strokeStyle = 'rgb(214,28,52)'; ctx.lineWidth = w * 0.05; ctx.beginPath(); ctx.arc(0, w * 0.32, w * 0.46, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    // a little jingle bell
    ctx.fillStyle = 'rgb(255,214,51)'; ctx.beginPath(); ctx.arc(0, -w * 0.12, w * 0.06, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'beanie') {
    const c = rgb;
    ctx.fillStyle = css(c.map((v) => v * 0.75));
    ctx.beginPath(); ctx.ellipse(0, 0, w * 0.47, w * 0.42, 0, Math.PI, Math.PI * 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.arc(i * w * 0.12, -w * 0.18, w * 0.025, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = css(c.map((v) => v * 0.55)); ctx.fillRect(-w * 0.5, -w * 0.06, w, w * 0.14);
    ctx.fillStyle = 'rgb(245,245,250)'; ctx.beginPath(); ctx.arc(0, -w * 0.45, w * 0.12, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** Blinks that look alive: every 2–5 s, now and then a double blink. Deterministic for a seed. */
export function blinkAt(t, seed) {
  let s = seed % 997 + 1;
  const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  let at = 0.6 + R() * 2;
  while (at < t + 1) {
    const d = t - at;
    if (d >= 0 && d < 0.16) return Math.sin(d / 0.16 * Math.PI);
    const dbl = R() < 0.2;
    if (dbl) { const d2 = t - (at + 0.24); if (d2 >= 0 && d2 < 0.16) return Math.sin(d2 / 0.16 * Math.PI); }
    at += 2 + R() * 3;
  }
  return 0;
}
