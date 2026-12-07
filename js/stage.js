// stage.js — draws one frame of a story: the club (camera-moved), the tree, the dancers with their photo heads,
// the props (crown, star, cocoa), snow, then the words on top (not moved by the camera): captions with the names in
// each friend's color, banners, the replay bars, the watermark, and the moving end card.
import { drawRoom, drawSnow, drawTree, drawStar, drawVignette, drawCrown } from './club.js';
import { drawDancer } from './dancer.js';
import { drawHead, blinkAt } from './heads.js';
import { CONFIG } from './config.js';

const css = (c, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
const FONT = (px, w = 900) => `${w} ${Math.round(px)}px ${CONFIG.font}`;

/** Draw frame `F` (from a scene's frame(t)) onto ctx at W×H. */
export function drawFrame(ctx, W, H, F, cast, atlas, t) {
  const k = W / 1080;                                         // everything is authored at 1080 wide
  // faces first (one WebGL pass for all)
  const exprs = {};
  for (const d of F.dancers) {
    const m = cast[d.i];
    const e = d.expr || {};
    const blink = e.blink ?? blinkAt(t, (d.i + 1) * 131 + 7);
    const ex = { open: Math.min(1, e.open ?? 0), blink, brow: e.brow ?? 0, smile: e.smile ?? 0 };
    d._ex = ex;
    if (m.rig && !m.cartoon && !m.rig.face.manual) exprs[m.slot] = ex;
  }
  atlas.ready = atlas.render(exprs);

  ctx.save();
  const cam = F.camera || { zoom: 1, cx: 0.5, cy: 0.5 };
  const sh = cam.shake || 0;
  // never show past the edge of the room: the view (1/zoom of the frame) stays inside it
  const half = 0.5 / Math.max(1, cam.zoom);
  const ccx = Math.min(1 - half, Math.max(half, cam.cx)), ccy = Math.min(1 - half, Math.max(half, cam.cy));
  ctx.translate(W / 2 + Math.sin(t * 53) * sh * 18 * k, H / 2 + Math.cos(t * 47) * sh * 14 * k);
  ctx.scale(Math.max(1, cam.zoom), Math.max(1, cam.zoom));
  ctx.translate(-ccx * W, -ccy * H);

  drawRoom(ctx, W, H, { ...F.mood, beat: F.beat, time: t, spotX: F.mood.spotX != null ? F.mood.spotX * W : null, spotFloor: F.mood.spotFloor != null ? F.mood.spotFloor * H : null });
  // the tree stands in depth: behind everyone (default) or, with front: true, between the rows by its floor line
  if (F.tree && !F.tree.front) drawTreeAt(ctx, W, H, F.tree, F.beat, k);
  let treeDrawn = !F.tree || !F.tree.front;

  const order = [...F.dancers].sort((a, b) => a.floor - b.floor);
  const placed = {};
  for (const d of order) {
    if (!treeDrawn && d.floor > F.tree.floor) { drawTreeAt(ctx, W, H, F.tree, F.beat, k); treeDrawn = true; }
    const m = cast[d.i];
    const u = d.u * k, floorY = d.floor * H;
    const at = { x: d.x * W, y: floorY - (1.19 + 0.06) * u + (d.dy || 0) * u };
    const info = drawDancer(ctx, {
      joints: d.joints, at, u, rgb: m.rgb, style: m.style, floorY, winner: d.winner, glow: d.glow ?? 1, pulse: d.pulse ?? 0,
      lean: d.lean || 0, alpha: d.alpha, handsFront: !!d.hf,
      // a bounce on every beat: the body squashes a little as the beat lands (party dancers; statues have bounce 0)
      squash: d.squash ?? -(d.bounce || 0) * 0.075 * Math.pow(1 - Math.abs(Math.sin(Math.PI * F.beat)), 3),
      hold: d.hold === 'mug' ? drawMug : null,
      drawHead: (c, hi) => drawHead(c, hi, m, atlas, { tilt: d.tilt || 0, scale: d.headScale || 1, expr: d._ex, hatOff: d.hatOff }),
    });
    placed[d.i] = { ...info, u, floorY, x: d.x * W };
    if (d.tag !== false) nameTag(ctx, m, info, u, d.alpha ?? 1, d.i);
  }
  if (!treeDrawn) drawTreeAt(ctx, W, H, F.tree, F.beat, k);
  for (const p of F.props || []) drawProp(ctx, W, H, p, placed, k, F.beat);
  drawSnow(ctx, W, H, t, F.mood.frozen, F.snow ?? 1);
  if (F.circle) circleOn(ctx, placed[F.circle.i], F.circle.p, k);
  ctx.restore();
  drawVignette(ctx, W, H);

  if (F.bars) filmBars(ctx, W, H, F.bars, F.barsLabel, k, t);
  if (F.flash) { ctx.fillStyle = `rgba(255,255,255,${F.flash})`; ctx.fillRect(0, 0, W, H); }
  for (const c of F.captions || []) caption(ctx, W, H, c, cast, k);
  watermark(ctx, W, H, k);
  if (F.endCard > 0) endCard(ctx, W, H, F.endCard, k, t, cast);
}

function drawTreeAt(ctx, W, H, tr, beat, k) {
  // lift: a fallen tree lies on its side, not through the floor (and bounces when it lands)
  drawTree(ctx, tr.x * W, tr.floor * H - (tr.lift || 0) * tr.h * k, tr.h * k, tr.angle || 0, beat, { shed: tr.shed, noStar: tr.noStar });
}

function drawMug(ctx, hand, u) {
  const p = hand.at, s = u * 0.16;
  ctx.save(); ctx.translate(p.x, p.y - s * 0.2);
  ctx.fillStyle = 'rgb(214,28,52)';
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-s * 0.6, -s * 1.4, s * 1.2, s * 1.5, s * 0.2) : ctx.rect(-s * 0.6, -s * 1.4, s * 1.2, s * 1.5); ctx.fill();
  ctx.strokeStyle = 'rgb(214,28,52)'; ctx.lineWidth = s * 0.22; ctx.beginPath(); ctx.arc(s * 0.62, -s * 0.7, s * 0.35, -Math.PI / 2, Math.PI / 2); ctx.stroke();
  ctx.fillStyle = 'rgb(250,250,250)'; ctx.fillRect(-s * 0.6, -s * 0.95, s * 1.2, s * 0.18);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = s * 0.08;
  for (const dx of [-0.2, 0.15]) { ctx.beginPath(); ctx.moveTo(dx * s, -s * 1.6); ctx.quadraticCurveTo(dx * s + s * 0.2, -s * 1.9, dx * s, -s * 2.2); ctx.stroke(); }
  ctx.restore();
}

function drawProp(ctx, W, H, p, placed, k, beat) {
  if (p.kind === 'crown') {
    let x = p.x * W, y = p.y * H;
    if (p.on != null && placed[p.on]) { const h = placed[p.on]; x = h.head.x + (p.dx || 0) * h.u; y = h.head.y - (p.lift ?? 1.75) * h.u; }
    drawCrown(ctx, x, y, (p.size || 110) * k * (p.scale || 1), p.deg || 0, 1);
  } else if (p.kind === 'star') {
    let x = p.x * W, y = p.y * H;
    if (p.on != null && placed[p.on]) { const h = placed[p.on]; x = h.head.x; y = h.head.y - 1.6 * h.u; }
    drawStar(ctx, x, y, (p.size || 50) * k, beat, p.rot || 0);
  } else if (p.kind === 'ornament') {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = css(p.rgb, 0.9); ctx.beginPath(); ctx.arc(p.x * W, p.y * H, (p.r || 14) * k, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } else if (p.kind === 'sparkle') {
    // a little four-point twinkle (the crown's trail)
    const x = p.x * W, y = p.y * H, r = (p.size || 18) * k;
    ctx.save(); ctx.globalAlpha *= p.alpha ?? 1; ctx.translate(x, y); ctx.rotate(p.rot || 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255,230,140,0.95)';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * 0.22 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.beginPath(); ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } else if (p.kind === 'puff') {
    // needles and snow thrown up where the tree lands
    const age = p.age, x0 = p.x * W, y0 = p.y * H, sz = (p.size || 1) * k;
    ctx.save();
    for (let i = 0; i < 36; i++) {
      const a = -Math.PI * (0.08 + 0.84 * ((i * 0.6180339) % 1)), sp = (260 + 420 * ((i * 0.37) % 1)) * sz;
      const x = x0 + Math.cos(a) * sp * age + (p.spread || 0) * W * (((i * 0.731) % 1) - 0.5), y = y0 + Math.sin(a) * sp * age + 900 * sz * age * age;
      const fade = Math.max(0, 1 - age / 1.3);
      if (fade <= 0) continue;
      ctx.globalAlpha = fade;
      if (i % 3) { ctx.fillStyle = 'rgba(245,250,255,1)'; ctx.beginPath(); ctx.arc(x, y, (5 + (i % 4) * 2.5) * sz, 0, Math.PI * 2); ctx.fill(); }
      else { ctx.strokeStyle = 'rgb(40,190,100)'; ctx.lineWidth = 4 * sz; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(i) * 16 * sz, y + Math.sin(i) * 16 * sz); ctx.stroke(); }
    }
    // a soft cloud
    const g = ctx.createRadialGradient(x0, y0, 0, x0, y0, 220 * sz);
    const ca = 0.5 * Math.max(0, 1 - age / 0.9);
    g.addColorStop(0, `rgba(240,245,255,${ca})`); g.addColorStop(1, 'rgba(240,245,255,0)');
    ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(x0 - 220 * sz - (p.spread || 0) * W / 2, y0 - 220 * sz, 440 * sz + (p.spread || 0) * W, 440 * sz);
    ctx.restore();
  } else if (p.kind === 'mug') {
    drawMug(ctx, { at: { x: p.x * W, y: p.y * H } }, (p.u || 150) * k);
  } else if (p.kind === 'score') {
    const h = placed[p.on]; if (!h) return;
    const x = p.x != null ? p.x * W : h.x, y = p.y != null ? p.y * H : h.head.y - 1.95 * h.u, s = 120 * k * (p.scale ?? 1);
    ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot || 0);
    ctx.fillStyle = 'rgba(255,255,255,0.96)'; ctx.strokeStyle = css(p.rgb || [1, 0.84, 0.2]); ctx.lineWidth = 8 * k;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-s, -s * 0.62, 2 * s, s * 1.24, 18 * k) : ctx.rect(-s, -s * 0.62, 2 * s, s * 1.24); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgb(20,10,40)'; ctx.font = FONT(s * 0.95); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(p.text).width; if (tw > 1.7 * s) ctx.font = FONT(s * 0.95 * 1.7 * s / tw);   // "11/10" fits the card
    ctx.fillText(p.text, 0, s * 0.06);
    ctx.restore();
  }
}

/** The name on the chest, like a party name sticker: it moves with the body. */
function nameTag(ctx, m, info, u, alpha, i) {
  const p = { x: info.neck.x + (info.hipC.x - info.neck.x) * 0.45, y: info.neck.y + (info.hipC.y - info.neck.y) * 0.45 };
  const ang = Math.atan2(info.neck.x - info.hipC.x, info.hipC.y - info.neck.y);
  ctx.save(); ctx.globalAlpha *= alpha;
  ctx.translate(p.x, p.y); ctx.rotate(ang + (i % 2 ? 0.07 : -0.06));
  let fs = 0.17 * u;
  ctx.font = FONT(fs, 900);
  const tw = ctx.measureText(m.name).width; if (tw > 1.0 * u) { fs *= 1.0 * u / tw; ctx.font = FONT(fs, 900); }
  const w = Math.min(1.0 * u, tw) + 0.22 * u, h = fs * 1.45;
  ctx.fillStyle = 'rgba(255,255,255,0.96)'; ctx.strokeStyle = css(m.rgb); ctx.lineWidth = 0.035 * u;
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-w / 2, -h / 2, w, h, h * 0.28) : ctx.rect(-w / 2, -h / 2, w, h); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgb(24,12,44)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(m.name, 0, fs * 0.06);
  ctx.restore();
}

function circleOn(ctx, h, p, k) {
  if (!h) return;
  const x = h.head.x, y = h.head.y - 0.5 * h.u, r = 1.0 * h.u;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,60,80,0.95)'; ctx.lineWidth = 10 * k; ctx.lineCap = 'round';
  ctx.beginPath();
  const end = -Math.PI / 2 + Math.PI * 2.1 * Math.min(1, p);
  for (let a = -Math.PI / 2, i = 0; a <= end; a += 0.08, i++) { const rr = r * (1 + 0.06 * Math.sin(a * 3)); const px = x + Math.cos(a) * rr * 1.05, py = y + Math.sin(a) * rr * 1.2; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
  ctx.stroke();
  ctx.restore();
}

function filmBars(ctx, W, H, p, label, k, t) {
  const h = H * 0.11 * p;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, h); ctx.fillRect(0, H - h, W, h);
  if (label && p > 0.6) {
    // in the bottom bar (the top one has the watermark)
    ctx.save();
    const y = H - h / 2;
    ctx.font = FONT(52 * k, 900); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const blinkOn = Math.floor(t * 2) % 2 === 0;
    ctx.fillStyle = 'rgb(255,60,80)';
    if (blinkOn) { ctx.beginPath(); ctx.arc(70 * k, y, 16 * k, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#fff'; ctx.fillText(label, 100 * k, y + 2 * k);
    ctx.restore();
  }
}

/** Rich text: "{0} stole {1}'s move" → the names in their colors. */
function tokens(text, cast) {
  const out = [];
  const re = /\{(\d)\}/g; let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ t: text.slice(last, m.index) });
    const c = cast[Number(m[1])];
    out.push({ t: c ? c.name : '?', rgb: c ? c.rgb : null });
    last = re.lastIndex;
  }
  if (last < text.length) out.push({ t: text.slice(last) });
  // split into words, keeping colors
  const words = [];
  for (const p of out) for (const [i, w] of p.t.split(/( )/).entries()) { if (w === '') continue; words.push({ t: w, rgb: p.rgb, sp: w === ' ' }); void i; }
  return words;
}

function caption(ctx, W, H, c, cast, k) {
  const a = c.alpha ?? 1;
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = a;
  const style = c.style || 'top';
  let size = (c.size || (style === 'banner' ? 150 : 64)) * k;
  const maxW = W * (c.maxW || 0.88);
  const words = tokens(c.text, cast);
  const lay = (sz) => {
    ctx.font = FONT(sz, 900);
    const lines = [[]]; let w = 0; const widths = [0];
    for (const wd of words) {
      const ww = ctx.measureText(wd.t).width;
      if (!wd.sp && w + ww > maxW && lines[lines.length - 1].length) { lines.push([]); widths.push(0); w = 0; }
      if (wd.sp && w === 0) continue;
      lines[lines.length - 1].push({ ...wd, w: ww }); w += ww; widths[widths.length - 1] = w;
    }
    return { lines, widths };
  };
  let L = lay(size);
  while (L.lines.length > (c.maxLines || 3) && size > 20) { size *= 0.9; L = lay(size); }
  const lh = size * 1.12;
  const x0 = W * (c.x ?? 0.5), y0 = H * (c.y ?? 0.13);
  ctx.translate(x0, y0);
  if (c.rot) ctx.rotate(c.rot);
  if (c.scale) ctx.scale(c.scale, c.scale);
  const total = lh * L.lines.length;
  if (style === 'top' || style === 'sub') {
    // a dark soft panel behind, so the words read on any light
    const wMax = Math.max(...L.widths) + size * 0.9;
    ctx.fillStyle = `rgba(8,3,20,${style === 'sub' ? 0.55 : 0.62})`;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-wMax / 2, -total / 2 - size * 0.32, wMax, total + size * 0.64, size * 0.5) : ctx.rect(-wMax / 2, -total / 2 - size * 0.32, wMax, total + size * 0.64); ctx.fill();
  }
  if (style === 'stamp') {
    const wMax = Math.max(...L.widths) + size * 0.7;
    ctx.strokeStyle = css(c.rgb || [1, 0.24, 0.3]); ctx.lineWidth = size * 0.12;
    ctx.strokeRect(-wMax / 2, -total / 2 - size * 0.18, wMax, total + size * 0.36);
  }
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.lineJoin = 'round';
  L.lines.forEach((line, li) => {
    let x = -L.widths[li] / 2;
    const y = -total / 2 + lh * (li + 0.5);
    for (const wd of line) {
      const col = wd.rgb ? css(wd.rgb.map((v) => Math.min(1, v * 0.85 + 0.25))) : css(c.rgb || [1, 1, 1]);
      if (style === 'banner' || style === 'stamp') {
        ctx.strokeStyle = 'rgba(10,4,24,0.95)'; ctx.lineWidth = size * 0.16; ctx.strokeText(wd.t, x, y);
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= 0.35; ctx.fillStyle = col; ctx.fillText(wd.t, x, y); ctx.restore();
      } else { ctx.strokeStyle = 'rgba(10,4,24,0.9)'; ctx.lineWidth = size * 0.12; ctx.strokeText(wd.t, x, y); }
      ctx.fillStyle = col; ctx.fillText(wd.t, x, y);
      x += wd.w;
    }
  });
  ctx.restore();
}

function watermark(ctx, W, H, k) {
  ctx.save();
  ctx.globalAlpha = 0.72;
  ctx.font = FONT(30 * k, 900); ctx.textAlign = 'right'; ctx.textBaseline = 'top';
  ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 6 * k;
  const x = W - 34 * k, y = H * 0.022;
  ctx.strokeText(CONFIG.watermark, x, y); ctx.fillText(CONFIG.watermark, x, y);
  ctx.font = FONT(22 * k, 700); ctx.globalAlpha = 0.6;
  ctx.strokeText(CONFIG.siteUrl, x, y + 36 * k); ctx.fillText(CONFIG.siteUrl, x, y + 36 * k);
  ctx.restore();
}

function endCard(ctx, W, H, p, k, t, cast) {
  const e = (x) => Math.min(1, Math.max(0, x));
  const a = e(p * 4);
  ctx.save();
  const g = ctx.createLinearGradient(0, H * 0.45, 0, H);
  g.addColorStop(0, 'rgba(8,3,20,0)'); g.addColorStop(0.35, `rgba(8,3,20,${0.78 * a})`); g.addColorStop(1, `rgba(8,3,20,${0.92 * a})`);
  ctx.fillStyle = g; ctx.fillRect(0, H * 0.45, W, H * 0.55);
  // "Steal it back →" slams in, then wobbles with the beat
  const s1 = e((p - 0.05) * 5), slide = (1 - s1) * W * 0.6;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.save();
  ctx.translate(W / 2 + slide, H * 0.70);
  ctx.rotate(-0.04 + Math.sin(t * 4) * 0.015);
  ctx.font = FONT(128 * k, 900);
  ctx.globalAlpha = s1;
  ctx.strokeStyle = 'rgba(10,4,24,0.95)'; ctx.lineWidth = 22 * k; ctx.strokeText('Steal it back →', 0, 0);
  const gg = ctx.createLinearGradient(-W * 0.4, 0, W * 0.4, 0);
  gg.addColorStop(0, 'rgb(255,64,140)'); gg.addColorStop(0.5, 'rgb(255,214,51)'); gg.addColorStop(1, 'rgb(51,230,255)');
  ctx.fillStyle = gg; ctx.fillText('Steal it back →', 0, 0);
  ctx.restore();
  const s2 = e((p - 0.2) * 5);
  ctx.globalAlpha = s2;
  ctx.font = FONT(56 * k, 800); ctx.fillStyle = '#fff';
  ctx.fillText(CONFIG.siteUrl, W / 2, H * 0.775);
  const s3 = e((p - 0.35) * 5);
  ctx.globalAlpha = s3;
  const y = H * 0.86, label = `Dance it for real: ${CONFIG.appName}`;
  ctx.font = FONT(44 * k, 800);
  const w = ctx.measureText(label).width + 70 * k, h = 92 * k;
  ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.strokeStyle = 'rgb(255,64,140)'; ctx.lineWidth = 5 * k;
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(W / 2 - w / 2, y - h / 2, w, h, h / 2) : ctx.rect(W / 2 - w / 2, y - h / 2, w, h); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.fillText(label, W / 2, y + 2 * k);
  ctx.font = FONT(30 * k, 700); ctx.globalAlpha = s3 * 0.75;
  ctx.fillText(CONFIG.appUrlShort, W / 2, y + h * 0.85);
  ctx.restore();
  void cast;
}
