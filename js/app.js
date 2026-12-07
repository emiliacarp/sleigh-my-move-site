// app.js — the page: cast (photos → faces), teach a move, pick a story, watch it, make the video, share it.
import { CONFIG } from './config.js';
import { loadImage, findFace, manualCrop } from './faces.js';
import { buildRig, FaceAtlas } from './facerig.js';
import { HATS, drawHead } from './heads.js';
import { PALETTE, STYLES, drawDancer } from './dancer.js';
import { rigJoints, groove, ladderRig, MOVE } from './moves.js';
import { SCENES, SCENE, defaultRoles } from './scenes.js';
import { audioContext, loadSong, play } from './audio.js';
import { drawFrame } from './stage.js';
import { recordStory, shareOrSave, saveFile, scheduleSfx } from './export.js';
import { teachMove, moveFromPoses } from './teach.js';
import { JOINTS } from './livebody.js';
import { rng, hashSeed } from './rng.js';
import { drawRoom } from './club.js';

const $ = (s) => document.querySelector(s);
const DEV = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && new URLSearchParams(location.search).has('dev');
if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch { /* older Safari */ } }   // play even with the silent switch on

for (const el of document.querySelectorAll('[data-name]')) el.textContent = CONFIG.name;
for (const el of document.querySelectorAll('[data-app-name]')) el.textContent = CONFIG.appName;
$('#appLink').href = /Android/i.test(navigator.userAgent) ? CONFIG.playUrl : CONFIG.appUrl;

const state = {
  people: [null, null, null, null],      // { name, face, rig, file }
  seed: (Math.random() * 2 ** 31) >>> 0,
  move: null,
  sceneId: null, roles: null, story: null, song: null, cast: null,
};
const atlas = new FaceAtlas(4);
const songs = {};
const getSong = (id) => (songs[id] ||= loadSong(id));

// ---------- cast ----------
const slotsEl = $('#slots');
const slotEls = [0, 1, 2, 3].map((i) => {
  const el = document.createElement('div');
  el.className = 'slot';
  el.innerHTML = `<canvas width="240" height="360"></canvas>
    <label class="pick"><span>+ Add photo</span><input type="file" accept="image/*" hidden></label>
    <button class="remove" aria-label="Remove">×</button>
    <input class="name" maxlength="12" placeholder="Name" autocomplete="off" autocapitalize="words">
    <p class="msg"></p>`;
  slotsEl.appendChild(el);
  const file = el.querySelector('input[type=file]');
  file.addEventListener('change', () => { if (file.files[0]) addPhoto(i, file.files[0]); file.value = ''; });
  el.querySelector('.remove').addEventListener('click', () => { state.people[i] = null; atlas.clear(i); el.classList.remove('has'); el.querySelector('.pick span').textContent = '+ Add photo'; el.querySelector('.name').value = ''; msg(i, ''); castChanged(); });
  el.querySelector('.name').addEventListener('input', (e) => { if (state.people[i]) { state.people[i].name = e.target.value.trim() || `Friend ${i + 1}`; castChanged(); } });
  return el;
});
const msg = (i, s) => { slotEls[i].querySelector('.msg').textContent = s; };

async function addPhoto(i, file, name) {
  msg(i, 'Finding the face…');
  try {
    const image = await loadImage(file);
    const res = await findFace(image);
    let face = res.found ? res.crop : null;
    if (!face) {
      msg(i, res.tiny ? 'That face is tiny. Let’s fit it by hand.' : 'Couldn’t spot a face. Let’s fit it by hand.');
      face = await manualFit(image);
      if (!face) { msg(i, 'Try a clear, front-facing photo.'); return; }
    }
    setFace(i, face, name);
    msg(i, face.manual ? 'Fitted by hand (no lip-sync on this one).' : '');
  } catch (e) {
    console.error(e);
    msg(i, 'That photo didn’t open. Try another one?');
  }
}

function setFace(i, face, name) {
  const rig = face.manual ? { face } : buildRig(face);
  if (!face.manual) atlas.set(i, rig); else atlas.clear(i);
  const input = slotEls[i].querySelector('.name');
  if (name) input.value = name;
  state.people[i] = { name: input.value.trim() || `Friend ${i + 1}`, face, rig };
  slotEls[i].classList.add('has');
  slotEls[i].querySelector('.pick span').textContent = 'Change';
  if (!name && !input.value) input.focus({ preventScroll: true });
  castChanged();
}

// manual fit: drag + zoom the photo under an oval
function manualFit(image) {
  const box = $('#fit'), cv = $('#fitCanvas'), g = cv.getContext('2d'), zoom = $('#fitZoom');
  const W = cv.width, H = cv.height;
  let s = Math.max(W / image.width, H / image.height), ox = (W - image.width * s) / 2, oy = (H - image.height * s) / 2;
  zoom.value = 1; const s0 = s;
  const draw = () => { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.drawImage(image, ox, oy, image.width * s, image.height * s); };
  draw(); box.hidden = false;
  let drag = null;
  const pt = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
  cv.onpointerdown = (e) => { cv.setPointerCapture(e.pointerId); drag = pt(e); };
  cv.onpointermove = (e) => { if (!drag) return; const p = pt(e); ox += p.x - drag.x; oy += p.y - drag.y; drag = p; draw(); };
  cv.onpointerup = () => { drag = null; };
  zoom.oninput = () => { const ns = s0 * Number(zoom.value), cx = W / 2, cy = H * 0.42; ox = cx - (cx - ox) * ns / s; oy = cy - (cy - oy) * ns / s; s = ns; draw(); };
  return new Promise((resolve) => {
    $('#fitUse').onclick = () => {
      box.hidden = true;
      // the oval: 25%..75% across, 17%..67% down
      const cx = (W * 0.5 - ox) / s, cy = (H * 0.42 - oy) / s, rx = W * 0.25 / s, ry = H * 0.25 / s;
      resolve(manualCrop(image, cx, cy, rx * 1.12, ry * 1.12));
    };
    $('#fitCancel').onclick = () => { box.hidden = true; resolve(null); };
  });
}

/** The people on stage: the friends with photos, padded to 3 with drawn extras. */
function buildCast() {
  const cast = [];
  state.people.forEach((p, i) => { if (p) cast.push({ name: p.name, rig: p.rig, slot: i, cartoon: false }); });
  let f = 0;
  while (cast.length < 3) cast.push({ name: CONFIG.fillers[f++ % CONFIG.fillers.length], cartoon: true, glasses: f === 2 });
  const R = rng(state.seed ^ 0xbeef);
  const hats = R.shuffle(['santa', 'antlers', 'beanie', 'santa']), styles = R.shuffle(STYLES), colors = R.shuffle(PALETTE.slice(0, 6));
  cast.forEach((c, k) => { c.hat = hats[k % hats.length]; c.style = styles[k % styles.length]; c.rgb = colors[k % colors.length]; });
  return cast;
}

function castChanged() {
  state.cast = buildCast();
  if (state.sceneId) openScene(state.sceneId, { keepRoles: true });
  $('#make').disabled = !state.people.some(Boolean);
}

// little dancers in the cast slots, grooving with their faces
let miniOn = true;
function miniLoop(now) {
  requestAnimationFrame(miniLoop);
  if (!miniOn || !state.cast) return;
  const t = now / 1000, beat = t * 2.1;
  const exprs = {};
  state.people.forEach((p, i) => { if (p && !p.face.manual) exprs[i] = { open: 0.25 + 0.25 * Math.sin(t * 7 + i), blink: (t + i * 0.7) % 3.3 < 0.12 ? 1 : 0, brow: Math.max(0, Math.sin(t * 1.3 + i)) * 0.5, smile: 0.3 }; });
  atlas.ready = atlas.render(exprs);
  state.people.forEach((p, i) => {
    const cv = slotEls[i].querySelector('canvas'), g = cv.getContext('2d');
    if (!p) { g.fillStyle = '#0d0622'; g.fillRect(0, 0, cv.width, cv.height); drawSilhouette(g, cv, i); return; }
    const c = state.cast.find((m) => m.slot === i && !m.cartoon);
    drawRoom(g, cv.width, cv.height, { beat, time: t, energy: 0.4, floor: 0.86, tempo: 2.1 });
    const u = cv.width * 0.2;
    const j = rigJoints(ladderRig(MOVE.hipshaker, (beat + i * 2) % 8, groove(beat, i), 0.7));
    drawDancer(g, { joints: j, at: { x: cv.width / 2, y: cv.height * 0.86 - 1.25 * u }, u, rgb: c.rgb, style: c.style, floorY: cv.height * 0.86,
      drawHead: (gg, hi) => drawHead(gg, hi, c, atlas, { expr: exprs[i] }) });
  });
}
function drawSilhouette(g, cv, i) {
  g.save(); g.globalAlpha = 0.25; const u = cv.width * 0.2;
  drawDancer(g, { joints: rigJoints(groove(0, i)), at: { x: cv.width / 2, y: cv.height * 0.86 - 1.25 * u }, u, rgb: PALETTE[i], style: STYLES[i], floorY: cv.height * 0.86,
    drawHead: (gg, hi) => { gg.fillStyle = 'rgba(255,255,255,0.5)'; gg.beginPath(); gg.arc(hi.top.x, hi.top.y - 0.1 * u, 0.42 * u, 0, Math.PI * 2); gg.fill(); } });
  g.restore();
}

// ---------- teach a move ----------
$('#teachBtn').addEventListener('click', async () => {
  stopPreview();
  miniOn = false;
  const r = await teachMove({ root: $('#teach'), canvas: $('#teachCanvas'), status: $('#teachStatus'), go: $('#teachGo'), cancel: $('#teachCancel'),
    again: $('#teachAgain'), use: $('#teachUse'), nameInput: $('#moveNameInput'), bpm: 127 }, PALETTE[1]);
  miniOn = true;
  if (r) { state.move = r.move; showMove(); if (state.sceneId) openScene(state.sceneId, { keepRoles: true }); }
});
$('#forgetMove').addEventListener('click', () => { state.move = null; showMove(); if (state.sceneId) openScene(state.sceneId, { keepRoles: true }); });
function showMove() {
  $('#moveName').hidden = !state.move; $('#forgetMove').hidden = !state.move;
  if (state.move) $('#moveName').textContent = `${state.move.name} · ${state.move.beats} beats`;
  $('#teachBtn').textContent = state.move ? 'Teach a new move' : 'Teach them my move';
}

// ---------- stories ----------
const TITLES = {
  steal: ['Who Stole My Move?!', 'Grand Theft Dance Move', 'The Great Move Heist'],
  freeze: ['Freeze! (Somebody Didn’t)', 'Statue Mode: Failed', 'Do. Not. Move.'],
  sprinkler: ['The Sprinkler Incident', 'Timber!', 'One Rule. One Tree.'],
  quiet: ['Never Underestimate the Quiet One', 'Hold My Cocoa', 'Cocoa, Then Chaos'],
};
function titleOf(id) { const R = rng(hashSeed(id) ^ state.seed); return R.pick(TITLES[id]); }
function renderCards() {
  const el = $('#cards'); el.innerHTML = '';
  for (const s of SCENES) {
    const b = document.createElement('button');
    b.className = 'story' + (state.sceneId === s.id ? ' on' : '');
    b.innerHTML = `<b></b><span></span>`;
    b.querySelector('b').textContent = titleOf(s.id); b.querySelector('span').textContent = s.blurb;
    b.addEventListener('click', () => { openScene(s.id); $('#stage').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    el.appendChild(b);
  }
}

async function openScene(id, { keepRoles = false } = {}) {
  stopPreview();
  state.sceneId = id;
  renderCards();
  const scene = SCENE[id];
  if (!state.cast) state.cast = buildCast();
  if (!keepRoles || !state.roles || Object.values(state.roles).some((v) => v >= state.cast.length)) state.roles = defaultRoles(scene, state.cast, state.seed);
  $('#stage').hidden = false;
  $('#stageTitle').textContent = titleOf(id);
  $('#result').hidden = true;
  renderRoles(scene);
  state.song = await getSong(scene.song);
  build();
  drawStill();
}

function renderRoles(scene) {
  const el = $('#roles'); el.innerHTML = '';
  for (const r of scene.roles) {
    const lab = document.createElement('label');
    lab.textContent = r.label;
    const sel = document.createElement('select');
    state.cast.forEach((c, i) => { const o = document.createElement('option'); o.value = i; o.textContent = c.name; sel.appendChild(o); });
    sel.value = state.roles[r.key];
    sel.addEventListener('change', () => {
      const v = Number(sel.value);
      for (const k of Object.keys(state.roles)) if (k !== r.key && state.roles[k] === v) state.roles[k] = state.roles[r.key];   // swap
      state.roles[r.key] = v; renderRoles(scene); build(); drawStill();
    });
    lab.appendChild(sel); el.appendChild(lab);
  }
}

function build() {
  const scene = SCENE[state.sceneId];
  state.story = scene.build({ cast: state.cast, song: state.song, seed: state.seed, roles: state.roles, yourMove: state.move });
}

$('#remix').addEventListener('click', () => { state.seed = (Math.random() * 2 ** 31) >>> 0; state.cast = buildCast(); renderCards(); openScene(state.sceneId); });

// ---------- preview ----------
const view = $('#view'), vctx = view.getContext('2d', { alpha: false });
function sizeView() {
  const w = Math.min(1080, Math.round(view.clientWidth * Math.min(2, devicePixelRatio || 1))) || 540;
  if (view.width !== w) { view.width = w; view.height = Math.round(w * 16 / 9); }
}
let preview = null;
function drawStill() { sizeView(); if (state.story) drawFrame(vctx, view.width, view.height, state.story.frame(4.0), state.cast, atlas, 4.0); }
function stopPreview() {
  if (!preview) return;
  preview.player.stop(); cancelAnimationFrame(preview.raf); preview = null;
  $('#play').textContent = 'Play'; $('#playBig').hidden = false; miniOn = true;
}
async function startPreview() {
  if (!state.story) return;
  const ac = audioContext(); await ac.resume();
  sizeView(); miniOn = false;
  const player = play(state.song, state.story.segments, { delay: 0.15 });
  scheduleSfx(state.story, player.start, null);
  preview = { player, raf: 0 };
  $('#play').textContent = 'Stop'; $('#playBig').hidden = true;
  const loop = () => {
    if (!preview) return;
    const t = ac.currentTime - player.start;
    if (t > state.story.duration) { stopPreview(); return; }
    drawFrame(vctx, view.width, view.height, state.story.frame(Math.max(0, t)), state.cast, atlas, Math.max(0, t));
    preview.raf = requestAnimationFrame(loop);
  };
  loop();
}
$('#play').addEventListener('click', () => (preview ? stopPreview() : startPreview()));
$('#playBig').addEventListener('click', () => startPreview());
addEventListener('resize', () => { if (!preview) drawStill(); });

// ---------- make the video ----------
let lastVideo = null;
async function makeVideo() {
  if (!state.story) return null;
  stopPreview(); miniOn = false;
  const make = $('#make'); make.disabled = true;
  $('#progress').hidden = false; $('#result').hidden = true;
  const bar = $('#progress i');
  try {
    const out = await recordStory({ story: state.story, song: state.song, cast: state.cast, atlas, onProgress: (p) => { bar.style.width = `${Math.round(p * 100)}%`; } });
    lastVideo = { ...out, name: `${CONFIG.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${state.sceneId}.${out.ext}` };
    const v = $('#out'); if (v.src) URL.revokeObjectURL(v.src); v.src = URL.createObjectURL(out.blob);
    $('#result').hidden = false;
    $('#resultNote').textContent = `${(out.blob.size / 1e6).toFixed(1)} MB ${out.ext.toUpperCase()}, made right here on your phone.`;
    return lastVideo;
  } catch (e) {
    console.error(e);
    $('#resultNote').textContent = 'Video recording isn’t supported in this browser. Try Safari or Chrome.';
    $('#result').hidden = false;
    return null;
  } finally {
    $('#progress').hidden = true; make.disabled = false; miniOn = true;
  }
}
$('#make').addEventListener('click', makeVideo);
$('#share').addEventListener('click', () => { if (lastVideo) shareOrSave(lastVideo.blob, lastVideo.name, `Steal it back → ${CONFIG.siteUrl}`); });
$('#save').addEventListener('click', () => { if (lastVideo) saveFile(lastVideo.blob, lastVideo.name); });

// ---------- start ----------
state.cast = buildCast();
renderCards();
showMove();
$('#make').disabled = true;
requestAnimationFrame(miniLoop);

// ---------- dev only (local dev server with ?dev): load the made-up test faces, save exports into samples/ ----------
if (DEV) {
  $('#devbar').hidden = false;
  const loadTestFaces = async (names) => {
    const list = await (await fetch('/__testfaces/')).json();
    const pick = names ? names.map((n) => list.find((f) => f.toLowerCase().startsWith(n.toLowerCase()))).filter(Boolean) : list.slice(0, 4);
    for (const [i, f] of pick.entries()) {
      const blob = await (await fetch('/__testfaces/' + encodeURIComponent(f))).blob();
      const nice = f.replace(/\.jpg$/, '').split(/[-_ ]/)[0].replace(/^./, (c) => c.toUpperCase());
      await addPhoto(i, new File([blob], f, { type: 'image/jpeg' }), nice);
    }
    return pick;
  };
  $('#devFaces').addEventListener('click', () => loadTestFaces());
  const recordedMove = async (name = 'The Snow Angel') => {
    const text = await (await fetch('/__fixture/real_dance_recording.txt')).text();
    const frames = text.split('\n').filter((l) => l.trim()).map((line) => {
      const v = line.trim().split(/\s+/), joints = {};
      JOINTS.forEach((n, k) => { const c = Number(v[4 + k * 3]); if (c > 0) joints[n] = { x: Number(v[2 + k * 3]), y: Number(v[3 + k * 3]), c }; });
      return { pose: { t: Number(v[0]), joints }, aspect: Number(v[1]) };
    });
    const m = moveFromPoses(frames, 127, name);
    state.move = m; showMove();
    return m && { name: m.name, beats: m.beats, frames: m.clip.frames.length, duration: m.clip.duration };
  };
  window.__smm = {
    recordedMove,
    state, atlas, loadTestFaces, openScene, makeVideo, setMove: (m) => { state.move = m; showMove(); },
    setSeed: (s) => { state.seed = s >>> 0; state.cast = buildCast(); renderCards(); },
    setRoles: (r) => { Object.assign(state.roles, r); build(); drawStill(); },
    frameAt: (t) => { sizeView(); drawFrame(vctx, view.width, view.height, state.story.frame(t), state.cast, atlas, t); },
    async saveLast(name) { const r = await fetch('/__save?name=' + encodeURIComponent(name || lastVideo.name), { method: 'POST', body: lastVideo.blob }); return r.text(); },
    async saveStill(name, t, W = 1080) {
      const c = document.createElement('canvas'); c.width = W; c.height = Math.round(W * 16 / 9);
      drawFrame(c.getContext('2d'), c.width, c.height, state.story.frame(t), state.cast, atlas, t);
      const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
      return (await fetch('/__save?name=' + encodeURIComponent(name), { method: 'POST', body: b })).text();
    },
  };
}
