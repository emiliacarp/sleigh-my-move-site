// export.js — the video: the story drawn at 1080×1920 in real time while the music plays into the recorder.
// MP4 (H.264 + AAC) where the browser can (Safari, new Chrome), WebM otherwise. Nothing leaves the device: the result
// is a Blob you share (Web Share, with the file) or save.
import { audioContext, play, whoosh, thud, clap, pop } from './audio.js';
import { drawFrame } from './stage.js';

const TYPES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.4d0028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4',
  'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

export function pickType() {
  if (typeof MediaRecorder === 'undefined') return null;
  return TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || '';
}

/** Plays the scene's sound effects on the audio clock. */
export function scheduleSfx(story, start, dest, from = 0) {
  for (const s of story.sfx || []) {
    if (s.t < from) continue;
    const when = start + s.t;
    if (s.kind === 'whoosh') whoosh(when, dest);
    else if (s.kind === 'thud') thud(when, dest);
    else if (s.kind === 'clap') clap(when, dest, s.gain);
    else if (s.kind === 'pop') pop(when, dest);
  }
}

/**
 * Records the story. → { blob, type, ext, seconds (how long it took) }
 * opts: { story, song, cast, atlas, W, H, fps, onProgress(p), signal (AbortSignal) }
 */
export async function recordStory({ story, song, cast, atlas, W = 1080, H = 1920, fps = 30, onProgress = () => {}, signal }) {
  const type = pickType();
  if (type == null) throw new Error('This browser can’t record video.');
  const ac = audioContext();
  await ac.resume();
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  drawFrame(ctx, W, H, story.frame(0), cast, atlas, 0);
  const vstream = canvas.captureStream(0);
  const vtrack = vstream.getVideoTracks()[0];
  const manual = typeof vtrack.requestFrame === 'function';
  const stream = manual ? vstream : canvas.captureStream(fps);
  const dest = ac.createMediaStreamDestination();
  const tracks = [(manual ? vtrack : stream.getVideoTracks()[0]), ...dest.stream.getAudioTracks()];
  const rec = new MediaRecorder(new MediaStream(tracks), { mimeType: type || undefined, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 160_000 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const stoppedP = new Promise((r) => { rec.onstop = r; });
  const t0 = performance.now();
  const player = play(song, story.segments, { dest, delay: 0.3, volume: 1 });
  scheduleSfx(story, player.start, dest);
  const end = story.duration + 0.12;
  await new Promise((resolve) => {
    let last = -1;
    const step = () => {
      if (signal?.aborted) return resolve();
      const t = ac.currentTime - player.start;
      if (rec.state === 'inactive') { if (t < -0.08) { setTimeout(step, 4); return; } rec.start(1000); }   // start right before the music, no dead air
      if (t >= end) return resolve();
      const frameT = Math.max(0, t);
      const fi = Math.floor(frameT * fps);
      if (fi !== last) {
        last = fi;
        drawFrame(ctx, W, H, story.frame(Math.min(frameT, story.duration - 1e-3)), cast, atlas, frameT);
        if (manual) vtrack.requestFrame();
        onProgress(Math.min(1, frameT / story.duration));
      }
      setTimeout(step, 4);
    };
    step();
  });
  player.stop();
  rec.stop();
  await stoppedP;
  for (const tr of tracks) tr.stop();
  const mime = (type || chunks[0]?.type || 'video/webm').split(';')[0];
  const blob = new Blob(chunks, { type: mime });
  return { blob, type: mime, ext: mime.includes('mp4') ? 'mp4' : 'webm', seconds: (performance.now() - t0) / 1000 };
}

/** Share the file (iPhone share sheet: Messages, Instagram, Save Video…) or fall back to a download. */
export async function shareOrSave(blob, filename, text) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], text }); return 'shared'; } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
  }
  saveFile(blob, filename);
  return 'saved';
}

export function saveFile(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
