// faces.js — a photo → the friend's head: the face found on the device, cut out as an upright oval with a soft edge
// (hair included), plus the face's landmarks in that cut-out, for the mesh warp (facerig.js).
import { faceLandmarker } from './vision.js';

export const CROP_W = 512;
// MediaPipe face mesh indices
export const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
export const LIPS_OUT_UP = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291];
export const LIPS_OUT_LO = [146, 91, 181, 84, 17, 314, 405, 321, 375];
export const LIPS_IN_UP = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308];
export const LIPS_IN_LO = [95, 88, 178, 87, 14, 317, 402, 318, 324];
export const EYE_PAIRS = [[246, 7], [161, 163], [160, 144], [159, 145], [158, 153], [157, 154], [173, 155],
  [398, 382], [384, 381], [385, 380], [386, 374], [387, 373], [388, 390], [466, 249]];
export const EYE_CORNERS = [33, 133, 362, 263];
export const CREASE = [247, 30, 29, 27, 28, 56, 190, 467, 260, 259, 257, 258, 286, 414];
export const BROWS = [70, 63, 105, 66, 107, 46, 53, 52, 65, 55, 300, 293, 334, 296, 336, 276, 283, 282, 295, 285];
export const FOREHEAD = [151, 9, 108, 337, 69, 299];
export const NOSE = [1, 4, 5, 195, 197, 6, 168, 98, 327, 129, 358, 2, 94];
export const CHEEKS = [50, 280, 205, 425, 187, 411, 123, 352, 117, 346, 116, 345, 36, 266, 142, 371];
export const CHIN = [199, 175, 18, 200, 428, 208, 32, 262, 418, 194];
export const USED = [...new Set([...OVAL, ...LIPS_OUT_UP, ...LIPS_OUT_LO, ...LIPS_IN_UP, ...LIPS_IN_LO, ...EYE_PAIRS.flat(), ...EYE_CORNERS,
  ...CREASE, ...BROWS, ...FOREHEAD, ...NOSE, ...CHEEKS, ...CHIN])];

/** A File/Blob → an upright, size-limited bitmap (EXIF orientation applied by the browser). */
export async function loadImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

/** Finds the biggest face. → { found: true, crop } or { found: false } */
export async function findFace(image) {
  const fl = await faceLandmarker();
  const res = fl.detect(image);
  const faces = res.faceLandmarks || [];
  if (!faces.length) return { found: false };
  const W = image.width, H = image.height;
  let best = null, bestA = 0;
  for (const lm of faces) {
    let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
    for (const i of OVAL) { const p = lm[i]; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const a = (x1 - x0) * W * (y1 - y0) * H;
    if (a > bestA) { bestA = a; best = lm; }
  }
  const px = best.map((p) => ({ x: p.x * W, y: p.y * H }));
  if (bestA < 40 * 40) return { found: false, tiny: true };
  return { found: true, crop: cropFace(image, px) };
}

/** Cut the head out upright. `px` = all 478 landmarks in image pixels. */
export function cropFace(image, px) {
  const eyeL = mid(px[33], px[133]), eyeR = mid(px[362], px[263]);
  const roll = Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x);
  // face-aligned frame: u along the eyes, v down the face
  const cos = Math.cos(-roll), sin = Math.sin(-roll);
  const toFace = (p) => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos });
  const f = px.map(toFace);
  let x0 = Infinity, x1 = -Infinity;
  for (const i of OVAL) { x0 = Math.min(x0, f[i].x); x1 = Math.max(x1, f[i].x); }
  const top = f[10].y, chin = f[152].y, F = chin - top, fw = x1 - x0;
  const cx = (x0 + x1) / 2;
  const t = top - 0.42 * F, b = chin + 0.12 * F;
  const rx = Math.max(0.72 * fw, 0.6 * F), ry = (b - t) / 2, cy = (t + b) / 2;
  const outW = CROP_W, outH = Math.round(CROP_W * ry / rx);
  const k = outW / (2 * rx);
  const c = document.createElement('canvas');
  c.width = outW; c.height = outH;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, outW, outH);
  // crop px = (face coords - (cx - rx, cy - ry)) * k ; face coords = rotate(-roll) image
  g.setTransform(k, 0, 0, k, -(cx - rx) * k, -(cy - ry) * k);
  g.rotate(-roll);
  g.drawImage(image, 0, 0);
  g.setTransform(1, 0, 0, 1, 0, 0);
  const lm = {};
  for (const i of USED) lm[i] = { x: (f[i].x - (cx - rx)) * k, y: (f[i].y - (cy - ry)) * k };
  const all = f.map((p) => ({ x: (p.x - (cx - rx)) * k, y: (p.y - (cy - ry)) * k }));
  return { canvas: c, lm, all, F: F * k, faceW: fw * k, w: outW, h: outH, manual: false };
}

/** Manual fit when no face was found: the user's oval on the image (center, radii in image px, upright) → a crop with a
 *  guessed face layout (no mesh warp, the head only bobs). */
export function manualCrop(image, cx, cy, rx, ry) {
  const outW = CROP_W, outH = Math.round(CROP_W * ry / rx), k = outW / (2 * rx);
  const c = document.createElement('canvas');
  c.width = outW; c.height = outH;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, outW, outH);
  g.setTransform(k, 0, 0, k, -(cx - rx) * k, -(cy - ry) * k);
  g.drawImage(image, 0, 0);
  const F = outH * 0.62;
  return { canvas: c, lm: { 152: { x: outW / 2, y: outH * 0.92 }, 10: { x: outW / 2, y: outH * 0.3 } }, F, faceW: outW * 0.7, w: outW, h: outH, manual: true };
}

function mid(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
