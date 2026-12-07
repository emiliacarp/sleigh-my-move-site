// club.js — the room behind the dancers, ported to Canvas 2D from Steal My Move's ClubPainter.swift (the 12-07 look)
// and turned to portrait and made Christmassy: the back wall's equalizer, the light rig and its five sweeping cones,
// laser fans once the room dances, three rows of crowd (a few in Santa hats and antlers) bobbing on the beat, a glossy
// floor with a rolling grid, beat tiles and a ring on every beat; plus string lights, falling snow, a little mistletoe
// and a neon tree (drawn separately so a story can knock it over). No blur filters: soft things are gradients.

const css = (c, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
const hash = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
const T = {
  skyTop: [0.07, 0.02, 0.18], skyLow: [0.02, 0.01, 0.06], eqTop: [1.0, 0.25, 0.55], eqLow: [0.45, 0.2, 1.0], crowd: [0.07, 0.03, 0.17],
  floorTop: [0.17, 0.05, 0.32], floorLow: [0.03, 0.01, 0.08], line: [0.8, 0.3, 1], ring: [1, 0.4, 0.9],
  beams: [[1.0, 0.25, 0.55], [0.20, 0.90, 1.00], [1.00, 0.85, 0.15], [0.55, 1.00, 0.35], [0.72, 0.45, 1.00]],
};
const ICE = [0.6, 0.85, 1];
const BULBS = [[1, 0.22, 0.25], [0.3, 1, 0.45], [1, 0.82, 0.25], [0.35, 0.75, 1], [1, 0.95, 0.85]];

/** How hard the lights are on (ClubPainter.pulse): full on the beat, gone before the next, never over 3 times a second. */
export function pulse(beat, tempo) {
  let step = 1;
  while (tempo / step > 2.9 && step < 16) step *= 2;
  const x = beat / step;
  return Math.pow(Math.max(0, 1 - (x - Math.floor(x))), 3);
}

const sets = new Map();
function setFor(W, H, floor) {
  const key = `${W}x${H}x${floor}`;
  if (sets.has(key)) return sets.get(key);
  const rows = [];
  for (const [row, count] of [[0, 16], [1, 12], [2, 8]]) {
    const step = W / count;
    const small = [0.011, 0.015, 0.021][row], more = [0.005, 0.007, 0.009][row];
    rows.push(Array.from({ length: count }, (_, i) => {
      const k = i + row * 40;
      return { x: (i + 0.5 + (hash(k, 11) - 0.5) * 0.6) * step, size: H * (small + more * hash(k, 3)), phase: hash(k, 7), keen: hash(k, 23), hat: hash(k, 31) };
    }));
  }
  const flakes = Array.from({ length: 140 }, (_, i) => ({ x: hash(i, 1), y: hash(i, 2), r: 0.6 + 2.6 * hash(i, 3) ** 2, s: 0.35 + 0.65 * hash(i, 4), w: hash(i, 5) * 6.28 }));
  const s = { rows, flakes };
  sets.set(key, s);
  return s;
}

/** The whole room. m: { beat, time, energy 0..1, frozen, cheer 0..1, tempo (beats/s), floor (share of H), spotX, spotOn, spotWidth, wash: 'gold'|null, washAmount } */
export function drawRoom(ctx, W, H, m) {
  const floor = m.floor ?? 0.66, floorY = H * floor, depth = H - floorY;
  const pz = m.frozen ? 0 : pulse(m.beat, m.tempo ?? 2);
  const energy = Math.min(1, Math.max(0, m.energy ?? 0.5)), cheer = Math.min(1, Math.max(0, m.cheer ?? 0));
  const S = setFor(W, H, floor);
  const vx = W / 2;

  ctx.drawImage(cached('sky', W, H, (g2) => {
    const sg = g2.createLinearGradient(0, 0, 0, H);
    sg.addColorStop(0, css(T.skyTop)); sg.addColorStop(1, css(T.skyLow));
    g2.fillStyle = sg; g2.fillRect(0, 0, W, H);
  }), 0, 0);
  let g;

  // the equalizer on the back wall
  const bars = 18, half = Math.floor(m.beat * 2), into = Math.min(1, (m.beat * 2 - half) * 4), gap = W / bars;
  const lift = (0.45 + 0.55 * energy) * (0.6 + 0.4 * pz);
  const eqTop = m.frozen ? [0.55, 0.8, 1] : T.eqTop, eqLow = m.frozen ? [0.25, 0.4, 0.8] : T.eqLow;
  const eq = new Path2D(), caps = new Path2D();
  for (let i = 0; i < bars; i++) {
    const hump = 0.55 + 0.45 * Math.sin(i * 0.37 + half * 0.9);
    const a = hash(i, half - 1), b = hash(i, half), v = (a + (b - a) * into) * hump;
    const h = H * (0.07 + 0.16 * v * lift);
    const x = (i + 0.18) * gap, w = gap * 0.64;
    eq.roundRect ? eq.roundRect(x, floorY - h, w, h + 4, gap * 0.2) : eq.rect(x, floorY - h, w, h + 4);
    caps.rect(x, floorY - h - H * 0.008, w, H * 0.004);
  }
  g = ctx.createLinearGradient(0, floorY - H * 0.25, 0, floorY);
  g.addColorStop(0, css(eqTop, m.frozen ? 0.22 : 0.34 + 0.26 * energy)); g.addColorStop(1, css(eqLow, 0.16));
  ctx.fillStyle = g; ctx.fill(eq);
  ctx.fillStyle = css(eqTop, m.frozen ? 0.3 : 0.55 + 0.35 * pz); ctx.fill(caps);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // lasers: two fans from the top corners
  const show = m.frozen ? 0 : Math.min(1, Math.max(0, (energy - 0.3) / 0.3));
  if (show > 0.02) {
    for (const side of [-1, 1]) {
      const fx = W * (side < 0 ? 0.035 : 0.965), fy = H * 0.05;
      const swing = 0.20 * Math.sin(m.beat * Math.PI / 4 + (side < 0 ? 0 : 2.1));
      const middle = (side < 0 ? 1.0 : Math.PI - 1.0) + swing, open = 0.05 + 0.05 * pz;
      ctx.beginPath();
      for (let kk = -2; kk <= 2; kk++) { const a = middle + kk * open; ctx.moveTo(fx, fy); ctx.lineTo(fx + Math.cos(a) * H, fy + Math.sin(a) * H); }
      const col = side < 0 ? T.beams[1] : T.beams[0], al = (0.10 + 0.20 * pz) * show;
      ctx.strokeStyle = css(col, al * 0.4); ctx.lineWidth = W * 0.012; ctx.stroke();
      ctx.strokeStyle = css(col, Math.min(1, al * 1.1)); ctx.lineWidth = Math.max(1.5, W * 0.0028); ctx.stroke();
    }
  }
  ctx.restore();

  crowdRow(ctx, S.rows[0], floorY - H * 0.050, m, 0, energy, cheer, pz);

  // the beams: five soft cones from the rig, sweeping over eight beats; 1 and 3 are the key spots
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const spotOn = m.spotX == null ? 0 : Math.min(1, Math.max(0, m.spotOn ?? 0));
  const spotWide = m.spotWidth || W * 0.16;
  for (let i = 0; i < 5; i++) {
    const key = i === 1 || i === 3;
    const swing = Math.sin(m.beat * Math.PI / 4 + i * 1.7);
    const top = W * (0.1 + 0.2 * i);
    let foot = top + swing * W * 0.16 + (i - 2) * W * 0.035, spread = W * (0.07 + 0.02 * energy);
    const on = (i + Math.floor(m.beat)) % 2 === 0 ? 1 : 0.55;
    let al = m.frozen ? 0.05 : 0.055 + 0.12 * pz * on + 0.10 * energy;
    let col = m.frozen ? ICE : T.beams[(i * 3) % T.beams.length];
    if (key && spotOn > 0.01) {
      foot += (m.spotX - foot) * spotOn; spread += (spotWide - spread) * spotOn; al += (0.26 - al) * spotOn;
      if (spotOn > 0.5) col = m.frozen ? ICE : [1, 0.96, 0.82];
    }
    const reach = floorY + H * 0.03;
    const gg = ctx.createLinearGradient(top, H * 0.035, foot, reach);
    gg.addColorStop(0, css(col, 1)); gg.addColorStop(0.45, css(col, 0.55)); gg.addColorStop(1, css(col, 0.1));
    ctx.fillStyle = gg;
    for (const [wTop, wFoot, a] of [[H * 0.009, spread, al * 0.9], [H * 0.0045, spread * 0.48, al * 1.1]]) {
      ctx.globalAlpha = Math.min(1, a);
      ctx.beginPath(); ctx.moveTo(top - wTop, H * 0.04); ctx.lineTo(top + wTop, H * 0.04); ctx.lineTo(foot + wFoot, reach); ctx.lineTo(foot - wFoot, reach); ctx.closePath(); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  // haze over the back of the room
  const haze = m.frozen ? ICE : T.line;
  g = ctx.createLinearGradient(0, floorY - H * 0.2, 0, floorY + H * 0.03);
  g.addColorStop(0, css(haze, 0)); g.addColorStop(0.78, css(haze, 0.07 + 0.07 * energy + 0.05 * pz)); g.addColorStop(1, css(haze, 0));
  ctx.fillStyle = g; ctx.fillRect(0, floorY - H * 0.2, W, H * 0.23);
  ctx.restore();

  crowdRow(ctx, S.rows[1], floorY - H * 0.026, m, 1, energy, cheer, pz);
  crowdRow(ctx, S.rows[2], floorY - H * 0.002, m, 2, energy, cheer, pz);

  // the floor
  const floorImg = cached(`floor${floor}`, W, Math.ceil(depth), (g2) => {
    const fg = g2.createLinearGradient(0, 0, 0, depth);
    fg.addColorStop(0, css(T.floorTop)); fg.addColorStop(1, css(T.floorLow));
    g2.fillStyle = fg; g2.fillRect(0, 0, W, Math.ceil(depth));
  });
  ctx.drawImage(floorImg, 0, floorY);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, floorY, W, depth); ctx.clip();
  ctx.translate(0, 2 * floorY); ctx.scale(1, -0.6); ctx.translate(0, floorY * (1 / 0.6 - 1));
  g = ctx.createLinearGradient(0, floorY - H * 0.24, 0, floorY - H * 0.05);
  g.addColorStop(0, css(eqTop, 0)); g.addColorStop(1, css(eqTop, m.frozen ? 0.08 : 0.12 + 0.10 * energy));
  ctx.fillStyle = g; ctx.fill(eq);
  ctx.restore();
  const roll = m.frozen ? 0 : (m.beat / 2 - Math.floor(m.beat / 2));
  const rowY = (kk) => floorY + depth * Math.pow(Math.max(0, kk) / 7, 1.7);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  if (!m.frozen) {
    ctx.beginPath();
    const bar = Math.floor(m.beat);
    for (let n = 0; n < 6; n++) {
      const col = Math.floor(hash(n, bar * 1.3) * 10) - 5, r = Math.floor(hash(n + 9, bar * 0.7) * 5);
      const y0 = rowY(r + roll), y1 = rowY(r + 1 + roll);
      const X = (cc, y) => vx + cc * W * (0.05 + 0.2 * (y - floorY) / depth);
      ctx.moveTo(X(col, y0), y0); ctx.lineTo(X(col + 1, y0), y0); ctx.lineTo(X(col + 1, y1), y1); ctx.lineTo(X(col, y1), y1); ctx.closePath();
    }
    ctx.fillStyle = css(T.ring, pz * (0.10 + 0.16 * energy)); ctx.fill();
  }
  ctx.restore();
  ctx.beginPath();
  for (let kk = -7; kk <= 7; kk++) { ctx.moveTo(vx + kk * W * 0.05, floorY); ctx.lineTo(vx + kk * W * 0.25, H); }
  for (let kk = 0; kk < 7; kk++) { const y = rowY(kk + roll); ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.strokeStyle = css(T.line, m.frozen ? 0.10 : 0.15 + 0.16 * pz + 0.08 * energy); ctx.lineWidth = 2; ctx.stroke();
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  g = ctx.createLinearGradient(0, floorY, 0, floorY + H * 0.04);
  g.addColorStop(0, css(T.line, m.frozen ? 0.10 : 0.20 + 0.16 * pz)); g.addColorStop(1, css(T.line, 0));
  ctx.fillStyle = g; ctx.fillRect(0, floorY, W, H * 0.04);
  ctx.restore();
  ctx.strokeStyle = css(T.line, m.frozen ? 0.25 : 0.45 + 0.35 * pz); ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, floorY); ctx.lineTo(W, floorY); ctx.stroke();
  if (!m.frozen) {
    const frac = m.beat - Math.floor(m.beat);
    ctx.save(); ctx.beginPath(); ctx.rect(0, floorY, W, depth); ctx.clip();
    ctx.strokeStyle = css(T.ring, (1 - frac) * (0.10 + 0.22 * energy)); ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(vx, floorY + depth * 0.35, W * 0.7 * frac + 1, depth * 0.6 * frac + 1, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  // snow drifts on the edge of the stage
  ctx.fillStyle = 'rgba(235,240,255,0.85)';
  ctx.beginPath(); ctx.moveTo(0, floorY + H * 0.01);
  for (let i = 0; i <= 12; i++) { const x = W * i / 12, k2 = Math.abs(i - 6) / 6; ctx.lineTo(x, floorY - H * 0.004 * (1 + hash(i, 77)) * k2 * k2 * 3); }
  ctx.lineTo(W, floorY + H * 0.01); ctx.closePath(); ctx.fill();
  // the key spots' pool on the floor
  if (spotOn > 0.05) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.translate(m.spotX, (m.spotFloor ?? floorY + H * 0.06)); ctx.scale(1, 0.22);
    const R = spotWide * 1.6;
    g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    const pc = m.frozen ? ICE : [1, 0.95, 0.75];
    g.addColorStop(0, css(pc, 0.5 * spotOn)); g.addColorStop(0.45, css(pc, 0.22 * spotOn)); g.addColorStop(1, css(pc, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // the rig, the string lights, the mistletoe
  ctx.fillStyle = 'rgba(5,3,13,0.9)'; ctx.fillRect(0, H * 0.012, W, H * 0.010); ctx.fillRect(0, H * 0.027, W, H * 0.004);
  ctx.fillStyle = 'rgb(26,18,46)'; ctx.strokeStyle = css(T.line, m.frozen ? 0.25 : 0.4 + 0.5 * pz); ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) { const x = W * (0.1 + 0.2 * i); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - H * 0.012, H * 0.016, H * 0.024, H * 0.02, 6) : ctx.rect(x - H * 0.012, H * 0.016, H * 0.024, H * 0.02); ctx.fill(); ctx.stroke(); }
  stringLights(ctx, W, H, m, pz);
  mistletoe(ctx, W * 0.5, H * 0.032, H * 0.075, H, m);

  // washes
  if (m.frozen) { ctx.fillStyle = 'rgba(115,184,255,0.13)'; ctx.fillRect(0, 0, W, H); }
  if (m.wash === 'gold' && (m.washAmount ?? 0) > 0.01) {
    g = ctx.createRadialGradient(W / 2, H * 0.3, 0, W / 2, H * 0.3, H * 0.8);
    g.addColorStop(0, `rgba(255,214,51,${0.26 * m.washAmount})`); g.addColorStop(1, 'rgba(255,214,51,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
}

function crowdRow(ctx, fans, base, m, row, energy, cheer, pz) {
  const bodies = new Path2D(), arms = new Path2D(), hats = new Path2D(), poms = new Path2D(), antlers = new Path2D();
  const up = 0.18 + 0.5 * energy + 0.75 * cheer, lag = row * 0.18;
  for (const f of fans) {
    const s = f.size;
    const hop = m.frozen ? 0 : Math.abs(Math.sin((m.beat - lag) * Math.PI + f.phase * 1.2)) * s * (0.28 + 0.75 * energy + 0.9 * cheer);
    const y = base - s * 1.2 - hop;
    bodies.moveTo(f.x + s, y); bodies.arc(f.x, y, s, 0, Math.PI * 2);
    bodies.moveTo(f.x - s * 1.6 + s, y + s * 0.7);
    if (bodies.roundRect) bodies.roundRect(f.x - s * 1.6, y + s * 0.7, s * 3.2, s * 3.4, s); else bodies.rect(f.x - s * 1.6, y + s * 0.7, s * 3.2, s * 3.4);
    if (f.hat < 0.22) {        // a Santa hat
      hats.moveTo(f.x - s * 1.05, y - s * 0.45); hats.quadraticCurveTo(f.x + s * 0.2, y - s * 2.4, f.x + s * 1.3, y - s * 1.2); hats.lineTo(f.x + s * 1.05, y - s * 0.45); hats.closePath();
      poms.moveTo(f.x + s * 1.3 + s * 0.32, y - s * 1.2); poms.arc(f.x + s * 1.3, y - s * 1.2, s * 0.32, 0, Math.PI * 2);
      poms.rect(f.x - s * 1.1, y - s * 0.62, s * 2.2, s * 0.32);
    } else if (f.hat > 0.88) { // antlers
      for (const sd of [-1, 1]) { antlers.moveTo(f.x + sd * s * 0.5, y - s * 0.8); antlers.lineTo(f.x + sd * s * 1.0, y - s * 2.0); antlers.moveTo(f.x + sd * s * 0.8, y - s * 1.5); antlers.lineTo(f.x + sd * s * 1.35, y - s * 1.7); }
    }
    if (f.keen < up && (energy > 0.25 || cheer > 0.1)) {
      const wave = m.frozen ? 0 : Math.sin(m.beat * Math.PI + f.phase * 9) * s * 0.55, reach = s * (1.9 + 1.6 * cheer);
      arms.moveTo(f.x - s * 1.3, y + s); arms.lineTo(f.x - s * 1.9 + wave, y - reach);
      arms.moveTo(f.x + s * 1.3, y + s); arms.lineTo(f.x + s * 1.9 + wave, y - reach);
    }
  }
  const al = [0.5, 0.78, 1.0][row];
  ctx.strokeStyle = css(T.crowd, al); ctx.lineWidth = fans[0].size * 0.5; ctx.lineCap = 'round'; ctx.stroke(arms);
  ctx.fillStyle = css(T.crowd, al); ctx.fill(bodies);
  ctx.fillStyle = `rgba(150,20,45,${al * 0.9})`; ctx.fill(hats);
  ctx.fillStyle = `rgba(200,190,210,${al * 0.7})`; ctx.fill(poms);
  ctx.strokeStyle = `rgba(120,80,60,${al * 0.9})`; ctx.lineWidth = fans[0].size * 0.22; ctx.stroke(antlers);
  if (row === 2) { ctx.strokeStyle = css(T.line, m.frozen ? 0.12 : 0.16 + 0.2 * pz); ctx.lineWidth = 1.5; ctx.stroke(bodies); }
}

function stringLights(ctx, W, H, m, pz) {
  const strands = [[0.050, 0.03], [0.082, 0.045], [0.115, 0.035]];
  strands.forEach(([y0, sag], si) => {
    const pts = [];
    const n = 9 + si;
    for (let i = 0; i <= 60; i++) { const x = i / 60; pts.push([x * W, H * (y0 + sag * 4 * x * (1 - x) * (si === 1 ? 1 : 0.8) + 0.004 * Math.sin(x * 20 + si))]); }
    ctx.strokeStyle = 'rgba(20,40,25,0.9)'; ctx.lineWidth = 3; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let b = 0; b < n; b++) {
      const x = (b + 0.5) / n, p = pts[Math.round(x * 60)];
      const col = BULBS[(b + si * 2) % BULBS.length];
      const blink = m.frozen ? 0.45 : 0.55 + 0.45 * (((b + si + Math.floor(m.beat)) % 3 === 0) ? pz : 0.35 + 0.3 * Math.sin(m.time * 2 + b));
      const r = H * 0.006;
      const g = ctx.createRadialGradient(p[0], p[1] + r, 0, p[0], p[1] + r, r * 5);
      g.addColorStop(0, css(col, 0.55 * blink)); g.addColorStop(1, css(col, 0));
      ctx.fillStyle = g; ctx.fillRect(p[0] - r * 5, p[1] + r - r * 5, r * 10, r * 10);
      ctx.fillStyle = css(col.map((v) => v * 0.6 + 0.4 * blink), 1);
      ctx.beginPath(); ctx.ellipse(p[0], p[1] + r * 1.1, r * 0.75, r * 1.15, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  });
}

function mistletoe(ctx, x, y0, len, H, m) {
  const sway = m.frozen ? 0 : Math.sin(m.time * 1.3) * 0.06;
  ctx.save(); ctx.translate(x, y0); ctx.rotate(sway);
  ctx.strokeStyle = 'rgba(230,220,200,0.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, len); ctx.stroke();
  ctx.translate(0, len);
  const s = H * 0.012;
  ctx.fillStyle = 'rgb(220,30,60)';                                  // the bow
  ctx.beginPath(); ctx.ellipse(-s * 0.8, 0, s * 0.9, s * 0.5, -0.4, 0, Math.PI * 2); ctx.ellipse(s * 0.8, 0, s * 0.9, s * 0.5, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgb(60,170,80)';
  for (const [a, d] of [[-0.9, 1], [-0.3, 1.2], [0.3, 1.2], [0.9, 1], [Math.PI / 2 - 0.1, 0.9]]) {
    ctx.save(); ctx.rotate(Math.PI / 2 + a * 0.9); ctx.beginPath(); ctx.ellipse(s * 1.6 * d, 0, s * 1.4 * d, s * 0.55, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  ctx.fillStyle = 'rgb(245,245,235)';
  for (const [bx, by] of [[-0.4, 0.8], [0.35, 0.9], [0, 1.25], [0.6, 0.45]]) { ctx.beginPath(); ctx.arc(bx * s, by * s, s * 0.32, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

/** Falling snow over the whole room (drawn after the dancers: some flakes in front). */
export function drawSnow(ctx, W, H, time, frozen = false, amount = 1) {
  const S = setFor(W, H, 0.66);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (const f of S.flakes.slice(0, Math.round(S.flakes.length * amount))) {
    const t = frozen ? 0 : time;
    const y = ((f.y + t * 0.045 * f.s) % 1) * H;
    const x = (f.x * W + Math.sin(t * 0.8 * f.s + f.w) * 18 * f.s + W) % W;
    ctx.globalAlpha = 0.35 + 0.5 * f.s;
    ctx.beginPath(); ctx.arc(x, y, f.r * (H / 1920) * 1.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** The neon Christmas tree, its base at (x, y), `h` tall, tipped by `angle` (radians, about its base), ornaments
 *  that blink on the beat. `shed` 0..1: ornaments that fell off already (they are drawn by the story as they fly). */
export function drawTree(ctx, x, y, h, angle, beat, opts = {}) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle);
  const w = h * 0.62;
  // pot
  ctx.fillStyle = 'rgb(140,40,60)'; ctx.fillRect(-w * 0.14, -h * 0.08, w * 0.28, h * 0.08);
  ctx.fillStyle = 'rgb(90,50,30)'; ctx.fillRect(-w * 0.05, -h * 0.14, w * 0.1, h * 0.07);
  const tiers = [[0.12, 0.5, 1.0], [0.36, 0.72, 0.78], [0.58, 0.92, 0.55]];
  const path = new Path2D();
  for (const [b, t, wk] of tiers) { path.moveTo(-w / 2 * wk, -h * b); path.quadraticCurveTo(0, -h * (b - 0.04), w / 2 * wk, -h * b); path.lineTo(0, -h * t); path.closePath(); }
  const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  g.addColorStop(0, 'rgb(40,200,110)'); g.addColorStop(1, 'rgb(10,90,60)');
  ctx.lineJoin = 'round';
  for (const [a, lw] of [[0.12, 0.10], [0.25, 0.05], [0.5, 0.02]]) { ctx.strokeStyle = `rgba(80,255,150,${a})`; ctx.lineWidth = h * lw; ctx.stroke(path); }
  ctx.fillStyle = g; ctx.fill(path);
  // garland
  ctx.strokeStyle = 'rgba(255,215,90,0.95)'; ctx.lineWidth = h * 0.012;
  ctx.beginPath(); ctx.moveTo(-w * 0.42, -h * 0.17); ctx.quadraticCurveTo(0, -h * 0.25, w * 0.32, -h * 0.30);
  ctx.moveTo(-w * 0.3, -h * 0.42); ctx.quadraticCurveTo(0, -h * 0.48, w * 0.22, -h * 0.52); ctx.stroke();
  // ornaments
  const orn = [[-0.3, 0.2], [0.2, 0.18], [0.05, 0.3], [-0.18, 0.45], [0.18, 0.43], [0, 0.62], [-0.38, 0.14], [0.36, 0.15]];
  const shed = opts.shed ?? 0;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  orn.forEach(([ox, oy], i) => {
    if (i / orn.length < shed) return;
    const col = BULBS[i % BULBS.length];
    const on = 0.6 + 0.4 * Math.pow(Math.max(0, 1 - ((beat + i * 0.25) % 1)), 2);
    const r = h * 0.03;
    const gg = ctx.createRadialGradient(ox * w, -oy * h, 0, ox * w, -oy * h, r * 3);
    gg.addColorStop(0, css(col, 0.6 * on)); gg.addColorStop(1, css(col, 0));
    ctx.fillStyle = gg; ctx.fillRect(ox * w - r * 3, -oy * h - r * 3, r * 6, r * 6);
    ctx.fillStyle = css(col.map((v) => 0.5 * v + 0.5 * on * v), 1); ctx.beginPath(); ctx.arc(ox * w, -oy * h, r, 0, Math.PI * 2); ctx.fill();
  });
  ctx.restore();
  if (!opts.noStar) drawStar(ctx, 0, -h * 0.94, h * 0.07, beat);
  ctx.restore();
}

export function drawStar(ctx, x, y, r, beat = 0, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 3);
  g.addColorStop(0, `rgba(255,220,80,${0.5 + 0.3 * Math.max(0, 1 - (beat % 1))})`); g.addColorStop(1, 'rgba(255,220,80,0)');
  ctx.fillStyle = g; ctx.fillRect(-r * 3, -r * 3, r * 6, r * 6);
  ctx.restore();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? r * 0.45 : r; ctx.lineTo(Math.cos(a) * k, Math.sin(a) * k); }
  ctx.closePath(); ctx.fillStyle = 'rgb(255,214,51)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = r * 0.12; ctx.stroke();
  ctx.restore();
}

/** The dark corners that pull the eye to the stage (after the dancers). */
const cache = new Map();
/** A layer that never changes for a size, painted once (gradients over the whole frame are the slow part of a frame). */
function cached(key, W, H, paint) {
  const id = `${key}:${W}x${H}`;
  let c = cache.get(id);
  if (!c) {
    c = document.createElement('canvas'); c.width = W; c.height = H;
    paint(c.getContext('2d'));
    if (cache.size > 12) cache.clear();
    cache.set(id, c);
  }
  return c;
}
export function drawVignette(ctx, W, H) {
  ctx.drawImage(cached('vignette', W, H, (g2) => {
    const R = Math.hypot(W, H) / 2;
    const g = g2.createRadialGradient(W / 2, H * 0.5, 0, W / 2, H * 0.5, R * 1.04);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.6, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.55)');
    g2.fillStyle = g; g2.fillRect(0, 0, W, H);
  }), 0, 0);
}

/** The crown (CrownPainter.path + draw): five points, `s` wide, base centered on (0,0) in the current transform. */
export function drawCrown(ctx, x, y, s, deg = 0, glow = 1) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(deg * Math.PI / 180);
  const w = s, h = s * 0.62;
  const p = new Path2D();
  p.moveTo(-w / 2, 0); p.lineTo(-w / 2 - w * 0.06, -h * 0.78); p.lineTo(-w * 0.25, -h * 0.38); p.lineTo(0, -h); p.lineTo(w * 0.25, -h * 0.38); p.lineTo(w / 2 + w * 0.06, -h * 0.78); p.lineTo(w / 2, 0); p.closePath();
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const gg = ctx.createRadialGradient(0, -h * 0.4, 0, 0, -h * 0.4, s);
  gg.addColorStop(0, `rgba(255,214,51,${0.45 * glow})`); gg.addColorStop(1, 'rgba(255,214,51,0)');
  ctx.fillStyle = gg; ctx.fillRect(-s, -h * 0.4 - s, 2 * s, 2 * s);
  ctx.restore();
  const g = ctx.createLinearGradient(0, -h, 0, 0);
  g.addColorStop(0, 'rgb(255,242,140)'); g.addColorStop(0.5, 'rgb(255,214,51)'); g.addColorStop(1, 'rgb(255,140,31)');
  ctx.fillStyle = g; ctx.fill(p);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = Math.max(1.5, s * 0.035); ctx.lineJoin = 'round'; ctx.stroke(p);
  ctx.fillStyle = 'rgb(255,140,31)'; ctx.fillRect(-s / 2, -s * 0.1, s, s * 0.1);
  [[255, 64, 140], [51, 230, 255], [255, 64, 140]].forEach((c, i) => { ctx.fillStyle = `rgb(${c})`; ctx.beginPath(); ctx.arc((i - 1) * s * 0.27, -s * 0.05, s * 0.045, 0, Math.PI * 2); ctx.fill(); });
  ctx.restore();
}

/** Where the crown is `age` s into its flight from a to b (CrownPainter.flight): a high arc, one spin, a bounce. */
export function crownFlight(a, b, age, length) {
  const k = Math.min(1, Math.max(0, age / Math.max(0.05, length)));
  const ease = k * k * (3 - 2 * k);
  const x = a.x + (b.x - a.x) * ease, y = a.y + (b.y - a.y) * ease;
  const arc = Math.sin(Math.PI * k) * Math.max(Math.abs(b.x - a.x) * 0.35, 160);
  const landed = Math.max(0, age - length), bounce = landed < 0.3 ? Math.sin(landed / 0.3 * Math.PI) * 0.35 : 0;
  // a small, crisp spin across (it grows only a touch in the air) and a little bounce when it lands
  return { x, y: y - arc, deg: 360 * ease, scale: 1 + Math.sin(Math.PI * k) * 0.15 + bounce * 0.5 };
}
