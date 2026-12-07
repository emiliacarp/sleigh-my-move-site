// teach.js — "Teach them your move": the front camera, a 3-2-1, about 6 seconds of you dancing → a move the friends copy.
// The camera picture is NEVER drawn, stored or sent. Each frame goes into MediaPipe (on this device) and only 14 joint
// positions come out; the video element is never put on the page. What you see while recording is a cartoon dancer
// drawn from those joints.
// Mapping (as CameraPoseSource.swift does for Vision): the picture is not mirrored, so x = 1 - x and the names stay
// (lShoulder = your own left shoulder); head = the middle of the face points seen with confidence >= 0.3; neck = the
// middle of the shoulders (MediaPipe has no neck point). Then LiveBody (the app's tracker clean-up) and MoveRecorder
// (the app's move maker), both ported line for line and held to the Swift within 1e-4 (test/).
import { poseLandmarker } from './vision.js';
import { LiveBody, BODY_REST } from './livebody.js';
import { MoveRecorder, beatsFor } from './moverecorder.js';
import { clipMove, cartoonLegs } from './moves.js';
import { drawDancer } from './dancer.js';

const MAP = { lShoulder: 11, rShoulder: 12, lElbow: 13, rElbow: 14, lWrist: 15, rWrist: 16, lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28 };
const FACE = [0, 2, 5, 7, 8];          // nose, eyes, ears
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** MediaPipe's 33 landmarks → a contract pose (frame units, mirror convention). */
export function poseFromLandmarks(lm, t) {
  if (!lm) return null;
  const J = (p) => ({ x: clamp01(1 - p.x), y: clamp01(p.y), c: p.visibility ?? 0 });
  const joints = {};
  for (const [n, i] of Object.entries(MAP)) if (lm[i]) joints[n] = J(lm[i]);
  let hx = 0, hy = 0, hc = 0, k = 0;
  for (const i of FACE) { const p = lm[i]; if (!p || (p.visibility ?? 0) < 0.3) continue; const j = J(p); hx += j.x; hy += j.y; hc = Math.max(hc, j.c); k++; }
  if (k) joints.head = { x: hx / k, y: hy / k, c: hc };
  const l = joints.lShoulder, r = joints.rShoulder;
  if (l && r) joints.neck = { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2, c: Math.min(l.c, r.c) };
  return Object.keys(joints).length ? { t, joints } : null;
}

/** The same clean-up and move making as the camera path, for poses that are already joints (tests, the dev page). */
export function moveFromPoses(frames, bpm = 127, name = 'Your Move') {
  const body = new LiveBody(BODY_REST), rec = new MoveRecorder();
  rec.start();
  for (const { pose, aspect } of frames) { body.feed(pose, aspect, pose ? pose.t : 0); rec.aspect = aspect; rec.feed(body.repaired ?? pose); }
  const clip = rec.finish();
  if (!clip) return null;
  const move = clipMove(clip, beatsFor(clip, bpm));
  move.name = name;
  return move;
}

export const MOVE_NAMES = ['The Snow Angel', 'The Gift Wrap', 'The Reindeer Shuffle', 'The Chimney', 'The Fruitcake', 'The Jingle Jolt', 'The Tinsel Twist', 'The Cocoa Pour'];

/**
 * Opens the teach overlay (an element with the parts below) and resolves with { move } or null (cancelled).
 * ui: { root, canvas, status, go, cancel, again, use, nameInput, bpm }
 */
export async function teachMove(ui, rgb = [0.2, 0.9, 1]) {
  const { root, canvas, status } = ui;
  const ctx = canvas.getContext('2d');
  root.hidden = false;
  let stream = null, video = null, stopped = false, raf = 0;
  const body = new LiveBody(BODY_REST);
  const rec = new MoveRecorder();
  let phase = 'loading', phaseAt = 0, clip = null, move = null, lastTs = 0;
  const say = (s) => { status.textContent = s; };
  const cleanup = () => {
    stopped = true; cancelAnimationFrame(raf);
    if (stream) for (const tr of stream.getTracks()) tr.stop();
    stream = null; if (video) { video.srcObject = null; video = null; }
    root.hidden = true;
  };
  return new Promise((resolve) => {
    const finish = (v) => { cleanup(); resolve(v); };
    ui.cancel.onclick = () => finish(null);
    ui.use.onclick = () => { if (move) { move.name = (ui.nameInput.value || '').trim() || move.name; finish({ move }); } };
    ui.again.onclick = () => { clip = null; move = null; phase = 'live'; ui.use.hidden = true; ui.again.hidden = true; ui.go.hidden = false; say('Ready when you are.'); };
    ui.go.onclick = () => { phase = 'count'; phaseAt = performance.now() / 1000; ui.go.hidden = true; };
    ui.go.hidden = true; ui.use.hidden = true; ui.again.hidden = true;
    ui.nameInput.value = MOVE_NAMES[Math.floor(Math.random() * MOVE_NAMES.length)];
    (async () => {
      try {
        say('Asking for the camera…');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        if (stopped) return cleanup();
        video = document.createElement('video');           // never added to the page, never drawn
        video.playsInline = true; video.muted = true; video.srcObject = stream;
        await video.play();
        say('Loading the dance tracker (on your phone)…');
        const pl = await poseLandmarker();
        if (stopped) return;
        phase = 'live'; ui.go.hidden = false;
        say('Prop your phone up and step back till your whole body’s in. Then hit Go.');
        const loop = () => {
          if (stopped) return;
          raf = requestAnimationFrame(loop);
          const now = performance.now();
          if (video.readyState >= 2 && now > lastTs) {
            lastTs = now;
            const res = pl.detectForVideo(video, now);
            const t = now / 1000, aspect = video.videoWidth / Math.max(1, video.videoHeight);
            const pose = poseFromLandmarks(res.landmarks?.[0], t);
            body.feed(pose, aspect, t);
            if (phase === 'rec') { rec.aspect = aspect; rec.feed(body.repaired ?? pose); }
          }
          const t = now / 1000;
          if (phase === 'count') {
            const left = 3 - (t - phaseAt);
            if (left <= 0) { phase = 'rec'; phaseAt = t; rec.start(); }
          } else if (phase === 'rec' && t - phaseAt >= 6) {
            phase = 'done';
            clip = rec.finish();
            if (clip) {
              const beats = beatsFor(clip, ui.bpm || 127);
              move = clipMove(clip, beats);
              move.name = ui.nameInput.value;
              say(`Got it! ${beats} beats of pure you. Name it, then use it.`);
              ui.use.hidden = false; ui.again.hidden = false;
            } else {
              say(rec.lastMovement > 0 && rec.lastMovement < rec.minMovement ? 'That was a little too chill. Go BIGGER!' : 'We lost you there. Step back so we can see you, and try again.');
              ui.again.hidden = false;
            }
          }
          draw(ctx, canvas, t);
        };
        loop();
      } catch (e) {
        say(e && e.name === 'NotAllowedError' ? 'No camera, no problem: the friends will use a classic move. (You can allow the camera in Settings.)' : 'The camera didn’t start on this device. The friends will use a classic move.');
        ui.again.hidden = true; ui.go.hidden = true;
      }
    })();

    function draw(c, cv, t) {
      const W = cv.width, H = cv.height;
      c.fillStyle = 'rgb(10,5,26)'; c.fillRect(0, 0, W, H);
      const u = H * 0.2, at = { x: W / 2, y: H * 0.47 };
      let joints = null;
      if (phase === 'done' && move) joints = move.joints(((t * (ui.bpm || 127) / 60) % move.beats));
      else { const p = body.poseAt(t); if (p) joints = cartoonLegs(Object.fromEntries(Object.entries(p.joints || p).map(([k, v]) => [k, { x: v.x, y: v.y }])), 1.55); }
      if (joints) drawDancer(c, { joints, at, u, rgb, style: 'hoodie', floorY: at.y + 1.25 * u, drawHead: (g, hi) => { g.fillStyle = 'rgb(240,240,255)'; g.beginPath(); g.arc(hi.top.x, hi.top.y - 0.05 * u, 0.38 * u, 0, Math.PI * 2); g.fill(); } });
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
      if (phase === 'count') { const n = Math.ceil(3 - (t - phaseAt)); c.font = `900 ${H * 0.25}px system-ui`; c.fillText(String(Math.max(1, n)), W / 2, H * 0.45); }
      if (phase === 'rec') {
        const p = Math.min(1, (t - phaseAt) / 6);
        c.fillStyle = 'rgba(255,60,80,0.95)'; c.fillRect(0, H - 14, W * p, 14);
        c.beginPath(); c.arc(30, 30, 11, 0, Math.PI * 2); c.fill();
        c.font = `800 ${H * 0.045}px system-ui`; c.fillStyle = '#fff'; c.textAlign = 'left'; c.fillText('DANCE!', 50, 31);
      }
      if (phase === 'live' && !joints) { c.font = `700 ${H * 0.04}px system-ui`; c.fillText('Looking for you…', W / 2, H * 0.5); }
    }
  });
}
