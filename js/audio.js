// audio.js — our own songs (made in Suno for Steal My Move): four stems mixed with Web Audio, played along a scene's
// audio timeline (cuts, a tape stop, a slowed replay, stems dropping out), and the vocal stem's level as an envelope
// that opens the mouths exactly when the singing does.
const STEMS = ['drums', 'bass', 'keys', 'vocals'];
const GAIN = { drums: 0.85, bass: 0.85, keys: 0.75, vocals: 1.0 };
const songs = new Map();
const base = new URL('../songs/', import.meta.url);

let ctx = null;
export function audioContext() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  return ctx;
}

/** Load a song: its info (beat grid, lyrics) and its four stems, decoded; plus the vocal envelope. */
export async function loadSong(id) {
  if (songs.has(id)) return songs.get(id);
  const p = (async () => {
    const info = await (await fetch(new URL(`${id}.json`, base))).json();
    const ac = audioContext();
    const buffers = {};
    await Promise.all(STEMS.map(async (s) => {
      const data = await (await fetch(new URL(info.stems[s], base))).arrayBuffer();
      buffers[s] = await new Promise((res, rej) => ac.decodeAudioData(data, res, rej));
    }));
    const env = envelope(buffers.vocals);
    return { id, info, buffers, env, spb: 60 / info.bpm };
  })();
  songs.set(id, p);
  return p;
}

/** The vocal level, 100 frames a second, mapped to 0..1 "how open is the mouth": fast to open, quick to close, a gate
 *  under the quiet parts, and a small dip between syllables so words read as words. */
function envelope(buf) {
  const rate = 100, hop = Math.round(buf.sampleRate / rate), n = Math.floor(buf.length / hop);
  const chans = []; for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
  const db = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = i * hop; k < (i + 1) * hop; k++) { let v = 0; for (const ch of chans) v += ch[k]; v /= chans.length; s += v * v; }
    db[i] = 10 * Math.log10(s / hop + 1e-10);
  }
  const sorted = Array.from(db).filter((v) => v > -80).sort((a, b) => a - b);
  const peak = sorted.length ? sorted[Math.floor(sorted.length * 0.97)] : -20;
  const floor = peak - 26;
  const open = new Float32Array(n);
  let o = 0;
  for (let i = 0; i < n; i++) {
    const target = Math.max(0, Math.min(1, (db[i] - floor) / 22));
    // a syllable onset (the level jumps) opens a little extra
    const onset = i > 2 ? Math.max(0, db[i] - db[i - 3] - 3) / 12 : 0;
    const want = Math.min(1, target ** 1.3 + onset * 0.4);
    o += (want - o) * (want > o ? 0.75 : 0.35);
    open[i] = o;
  }
  return { rate, open };
}

/** How open a mouth is at song time `pos` (seconds). */
export function mouthAt(song, pos) {
  const e = song.env, i = pos * e.rate;
  if (i < 0 || i >= e.open.length - 1) return 0;
  const a = Math.floor(i), f = i - a;
  return e.open[a] * (1 - f) + e.open[a + 1] * f;
}

/**
 * A scene's audio timeline. Segments: { at (video s), from (song s), dur (video s), rate (default 1),
 * rateTo (rate at the end, linear: a tape stop), stems: { vocals: 0..1, ... } (default all 1), fadeIn, fadeOut }.
 * Returns where in the song we are at video time t (null in silence), and the rate there.
 */
export function songPos(segments, t) {
  for (const s of segments) {
    if (t < s.at || t >= s.at + s.dur) continue;
    const d = t - s.at, r0 = s.rate ?? 1, r1 = s.rateTo ?? r0;
    return { pos: s.from + r0 * d + (r1 - r0) * d * d / (2 * s.dur), rate: r0 + (r1 - r0) * d / s.dur, seg: s };
  }
  return null;
}

/** Play a timeline from video time `from` on: returns { start (context time of video t=0), stop() }.
 *  `dest` (optional): an extra destination (the recorder's stream). */
export function play(song, segments, { from = 0, dest = null, delay = 0.12, volume = 1 } = {}) {
  const ac = audioContext();
  const master = ac.createGain(); master.gain.value = 0.9 * volume;
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 4;
  master.connect(comp); comp.connect(ac.destination);
  if (dest) comp.connect(dest);
  const start = ac.currentTime + delay - from;
  const nodes = [];
  for (const s of segments) {
    if (s.at + s.dur <= from) continue;
    const skip = Math.max(0, from - s.at);
    const r0 = s.rate ?? 1, r1 = s.rateTo ?? r0;
    for (const stem of STEMS) {
      const g = s.stems?.[stem] ?? 1;
      if (g <= 0) continue;
      const src = ac.createBufferSource();
      src.buffer = song.buffers[stem];
      const gain = ac.createGain();
      const when = start + s.at + skip;
      const offset = s.from + r0 * skip + (r1 - r0) * skip * skip / (2 * s.dur);
      const rateNow = r0 + (r1 - r0) * skip / s.dur;
      src.playbackRate.setValueAtTime(rateNow, when);
      if (r1 !== r0) src.playbackRate.linearRampToValueAtTime(r1, start + s.at + s.dur);
      const vol = GAIN[stem] * g;
      const fi = s.fadeIn ?? 0.012, fo = s.fadeOut ?? 0.03;
      gain.gain.setValueAtTime(skip > 0 ? vol : 0, when);
      if (skip === 0) gain.gain.linearRampToValueAtTime(vol, when + fi);
      gain.gain.setValueAtTime(vol, Math.max(when, start + s.at + s.dur - fo));
      gain.gain.linearRampToValueAtTime(0, start + s.at + s.dur);
      src.connect(gain); gain.connect(master);
      src.start(when, Math.max(0, offset), s.dur * 2);
      src.stop(start + s.at + s.dur + 0.02);
      nodes.push(src);
    }
  }
  return {
    start,
    stop() { for (const n of nodes) { try { n.stop(); } catch { /* done already */ } } setTimeout(() => master.disconnect(), 100); },
  };
}

/** A whoosh (noise through a sweeping filter) for a flying crown: made here, not a recording. */
export function whoosh(when, dest = null, dur = 0.7) {
  const ac = audioContext();
  const n = Math.round(ac.sampleRate * dur), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / n) ** 2;
  const src = ac.createBufferSource(); src.buffer = buf;
  const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2;
  f.frequency.setValueAtTime(400, when); f.frequency.exponentialRampToValueAtTime(3000, when + dur * 0.6); f.frequency.exponentialRampToValueAtTime(800, when + dur);
  const g = ac.createGain(); g.gain.value = 0.5;
  src.connect(f); f.connect(g); g.connect(ac.destination); if (dest) g.connect(dest);
  src.start(when);
}

/** A thud (a falling tree, a landing): a pitched-down sine with a noise tick. */
export function thud(when, dest = null) {
  const ac = audioContext();
  const o = ac.createOscillator(), g = ac.createGain();
  o.frequency.setValueAtTime(140, when); o.frequency.exponentialRampToValueAtTime(40, when + 0.35);
  g.gain.setValueAtTime(0.5, when); g.gain.exponentialRampToValueAtTime(0.001, when + 0.5);
  o.connect(g); g.connect(ac.destination); if (dest) g.connect(dest);
  o.start(when); o.stop(when + 0.55);
}

/** One hand clap (a short band of noise with a fast double hit): made here, not a recording. */
export function clap(when, dest = null, gain = 0.45) {
  const ac = audioContext();
  const dur = 0.16, n = Math.round(ac.sampleRate * dur), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) { const t = i / ac.sampleRate; const env = Math.exp(-t * 38) + 0.6 * (t > 0.011 ? Math.exp(-(t - 0.011) * 30) : 0); d[i] = (Math.random() * 2 - 1) * env; }
  const src = ac.createBufferSource(); src.buffer = buf;
  const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 1.1;
  const g = ac.createGain(); g.gain.value = gain;
  src.connect(f); f.connect(g); g.connect(ac.destination); if (dest) g.connect(dest);
  src.start(when);
}

/** A neck crack: two tiny dry clicks. */
export function pop(when, dest = null) {
  const ac = audioContext();
  for (const [dt, fr] of [[0, 2400], [0.05, 1800], [0.085, 2900]]) {
    const n = Math.round(ac.sampleRate * 0.02), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / ac.sampleRate * 400);
    const src = ac.createBufferSource(); src.buffer = buf;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = fr; f.Q.value = 4;
    const g = ac.createGain(); g.gain.value = 0.9;
    src.connect(f); f.connect(g); g.connect(ac.destination); if (dest) g.connect(dest);
    src.start(when + dt);
  }
}
