// scenes.js — the four funny holiday stories. Each is a script on the song's beat grid: who is where, which move,
// what the faces do, what the words say, what the music does. Seeded: the same seed gives the same video; a new
// seed changes the moves, the lines and the little timings, so no two videos are the same.
// Comedy rules: dumb, not cruel. A clear setup, one stupid problem, real interplay, big words with the names.
import { MOVE, Rig, rigJoints, ladderRig, partyRig, groove, alive, lerpJoints, ARMS as A } from './moves.js';
import { songPos, mouthAt } from './audio.js';
import { crownFlight } from './club.js';
import { rng, hashSeed } from './rng.js';

const cl = (x) => Math.min(1, Math.max(0, x));
const sm = (x) => { x = cl(x); return x * x * (3 - 2 * x); };
const ev = (t, a, b) => sm((t - a) / (b - a));
const win = (t, a, b, fi = 0.25, fo = 0.25) => Math.min(ev(t, a, a + fi), 1 - ev(t, b - fo, b));
const slam = (t, a, peak = 2.4) => { const x = cl((t - a) / 0.22); return x < 1 ? peak - (peak - 1) * sm(x) : 1 + 0.06 * Math.exp(-(t - a - 0.22) * 6) * Math.sin((t - a) * 30); };
const END = 3.2;
const CROWN_LIFT = 1.0;                           // body units over the head joint: the crown sits on the hair (the hat comes off)                                   // the end card: the last seconds, over the dance

/** Where the dancers stand, front row first. x and floor are shares of the frame; u is px per body unit at 1080 wide.
 *  Built for a phone: big, low, a front row of two and a back row of two, set apart so no face is ever behind another. */
export function layout(n) {
  // the back row stands between the front row's heads (never behind one), higher and a little smaller
  if (n <= 1) return [{ x: 0.5, floor: 0.93, u: 235 }];
  if (n === 2) return [{ x: 0.27, floor: 0.935, u: 220 }, { x: 0.73, floor: 0.935, u: 220 }];
  const front = [{ x: 0.22, floor: 0.94, u: 212 }, { x: 0.78, floor: 0.94, u: 212 }];
  if (n === 3) return [...front, { x: 0.5, floor: 0.64, u: 168 }];
  return [...front, { x: 0.35, floor: 0.64, u: 160 }, { x: 0.65, floor: 0.64, u: 160 }];
}
/** Where a prop sits above a dancer's head (share of H): the head joint is ~2.7 body units over the floor. */
const overHead = (slot, units, grow = 1) => slot.floor - (2.7 + units) * slot.u * grow / 1920;
/** crownFlight works in pixels: shares → 1080×1920 px and back. */
function flight(a, b, age, length) {
  const f = crownFlight({ x: a.x * 1080, y: a.y * 1920 }, { x: b.x * 1080, y: b.y * 1920 }, age, length);
  return { ...f, x: f.x / 1080, y: f.y / 1920 };
}
/** The crown in the air: itself plus a short trail of twinkles where it just was. */
function crownInFlight(props, a, b, age, length, size) {
  const f = flight(a, b, age, length);
  for (let s = 1; s <= 7; s++) {
    const back = age - s * 0.045;
    if (back < 0) break;
    const p = flight(a, b, back, length);
    props.push({ kind: 'sparkle', x: p.x + 0.012 * Math.sin(s * 2.3), y: p.y + 0.008 * Math.cos(s * 1.7), size: 20 - s * 2, alpha: 1 - s / 8, rot: s * 0.5 + age * 6 });
  }
  props.push({ kind: 'crown', x: f.x, y: f.y, deg: f.deg, scale: f.scale, size });
}

function songCtx(song, segments) {
  const { info, spb } = song;
  const at = (t) => {
    const sp = songPos(segments, t);
    if (sp) return sp;
    let last = null;
    for (const s of segments) if (s.at <= t && (!last || s.at > last.at)) last = s;
    if (!last) return null;
    const q = songPos([last], last.at + last.dur - 1e-6);
    return q ? { ...q, silent: true } : null;
  };
  return {
    beat: (t) => { const p = at(t); return p ? (p.pos - info.firstBeat) / spb : 0; },
    sing: (t) => { const p = at(t); if (!p || p.silent || p.seg.stems?.vocals === 0) return 0; return mouthAt(song, p.pos); },
    timeOfBeat: (b) => info.firstBeat + b * spb,
  };
}

const mod = (a, n) => ((a % n) + n) % n;
// the app's ladder moves plus this site's big silly ones: kicks, spins, star jumps, arm circles, drop-it-low, the floor wave
const PARTY_POOL = ['hipshaker', 'raisetheroof', 'discopoint', 'twist', 'pharaoh', 'trafficcop', 'cheer', 'shoppingcart', 'swim', 'stepclap', 'airplane',
  'highkick', 'spin', 'starjump', 'windmill', 'droplow', 'hipswing', 'worm', 'popstar', 'bigswing'];
const LOW = new Set(['droplow', 'worm']);
const SHOW_OFF = ['highkick', 'spin', 'starjump', 'windmill', 'droplow', 'worm', 'hipswing', 'popstar', 'bigswing', 'jackattack'];
/** l ↔ r for a pose given for someone reaching to screen right (side 1) or left (side -1) */
const LIMB = { lArm: 'rArm', rArm: 'lArm', lFore: 'rFore', rFore: 'lFore', lFootLift: 'rFootLift', rFootLift: 'lFootLift', lFootOut: 'rFootOut', rFootOut: 'lFootOut' };
const sided = (o, side) => side >= 0 ? o : Object.fromEntries(Object.entries(o).map(([k2, v]) => LIMB[k2] ? [LIMB[k2], v] : ['lean', 'rootX', 'headTilt'].includes(k2) ? [k2, -v] : [k2, v]));

/** The shared pieces of every story. */
function kit(cast, seed, song, segments, yourMove) {
  const R = rng(seed);
  const S = songCtx(song, segments);
  const idle = cast.map((_, i) => alive(seed + i * 977 + 13, 1));
  const order = R.shuffle(PARTY_POOL);
  const showOff = R.shuffle(SHOW_OFF);
  const signature = yourMove || MOVE[R.pick(['sprinkler', 'robot', 'chicken', 'pharaoh', 'discopoint', 'mower', 'shoppingcart'])];
  const back = new Set();                         // who stands in the back row (no floor moves there)
  const big = (m, u, i = 0, amt = 1) => {
    const uu = mod(u, m.beats);
    if (m.joints) return m.joints(uu);
    return rigJoints(keepPlace(i, partyRig(ladderRig(m, uu, groove(u, i * 1.3, 0.4)), u, i * 1.7, amt)));
  };
  // the back row stays in its own lane (its faces never slide into each other or down behind a front face)
  const keepPlace = (i, r) => {
    if (!back.has(i)) return r;
    const c = (v, a) => Math.max(-a, Math.min(a, v));
    return { ...r, rootX: c(r.rootX, 0.1), lean: c(r.lean, 0.1), headTilt: c(r.headTilt, 0.3), rootY: Math.min(r.rootY, 0.25) };
  };
  const rig = (o) => rigJoints(Rig(o));
  // reactions: what the friends who aren't the hero do (with their arms; the face and the head turn come with them)
  const pose = {
    shock: (t, i = 0) => Rig({ lArm: 2.1, lFore: 4.4, rArm: 2.1, rFore: 4.4, rootY: 0.03, headTilt: 0.05 * Math.sin(t * 9 + i) }),          // hands on the head
    facepalm: (t, side = 1) => Rig(sided({ rArm: 2.85, rFore: 4.8, lArm: 0.75, lFore: -0.6, headTilt: -0.14 + 0.07 * Math.sin(t * 7), fold: 0.15, lean: 0.06 }, side)),
    clap: (t, rate = 1.5, i = 0) => {                                                                                                    // slow clap: shut on each whole count
      const ph = mod(t * rate + i * 0.13, 1), shut = ph < 0.12 ? 1 : ph < 0.5 ? 1 - (ph - 0.12) / 0.38 : (ph - 0.5) / 0.5;
      const a = 0.02 + 0.58 * (1 - shut);
      return Rig({ lArm: a, lFore: 3.94 - 0.04 * (1 - shut), rArm: a, rFore: 3.94 - 0.04 * (1 - shut), headTilt: 0.04 * Math.sin(t * 2) });
    },
    point: (t, side = 1) => Rig(sided({ rArm: 1.62, rFore: 1.62 + 0.12 * Math.sin(t * 14), lArm: 0.75, lFore: -0.6, lean: 0.08, rootX: 0.05 }, side)),
    wag: (t, side = 1) => Rig(sided({ rArm: 1.55, rFore: 1.6, lArm: 2.25, lFore: 2.5 + 0.38 * Math.sin(t * 15), lean: 0.05 }, side)),    // point one way, wag the other finger
    cross: (t) => Rig({ lArm: -0.45, lFore: -0.7, rArm: -0.45, rFore: -0.7, headTilt: 0.08 * Math.sin(t * 6), rFootLift: 0.07 * Math.max(0, Math.sin(t * 12)) }),
    chin: (t, side = 1) => Rig(sided({ rArm: 3.0, rFore: 5.2, lArm: 0.6, lFore: 3.9, headTilt: 0.12 + 0.05 * Math.sin(t * 3) }, side)),         // hmm…
    cheer: (t, i = 0) => Rig({ lArm: 2.85 + 0.1 * Math.sin(t * 11 + i), lFore: 3.0, rArm: 2.85 - 0.1 * Math.sin(t * 11 + i), rFore: 3.0, rootY: -0.08 * Math.abs(Math.sin(t * 5 + i)), feetLift: 0.1 * Math.abs(Math.sin(t * 5 + i)) }),
  };
  return {
    R, S, signature, showOff, pose, back,
    /** "just dancing": each friend does a different move most of the time, at party size, a bounce on every beat */
    dance: (i, b, size = 1) => {
      const bar = Math.floor(b / 8);
      let m = MOVE[order[mod(bar + i * 3, order.length)]];
      if (back.has(i) && LOW.has(m.id)) m = MOVE.hipswing;
      return rigJoints(keepPlace(i, partyRig(ladderRig(m, b - bar * 8, groove(b, i * 1.3, 0.6 * size), size), b, i * 1.7, size)));
    },
    big,
    still: (i, t) => rigJoints(idle[i](t)),
    stillRig: (i, t) => idle[i](t),
    rig, P: (r) => rigJoints(r),
    lerp: lerpJoints,
  };
}

const D = (i, slot, joints, o = {}) => ({ i, x: slot.x + (o.dx || 0), floor: slot.floor + (o.dfloor || 0), u: slot.u * (o.grow || 1), joints, ...o });
const look = (from, to) => Math.max(-0.35, Math.min(0.35, (to - from) * 1.4));
const dirTo = (from, to) => (to >= from ? 1 : -1);
const party = (t, beat, energy = 0.7) => ({ energy, frozen: false, cheer: 0, tempo: 2.1 });
/** Stepping forward into the spotlight: toward the middle, toward the camera, a bit bigger. */
const stepOut = (slot, w, toCenter = 0.45) => slot.floor < 0.8
  ? { dx: (0.5 - slot.x) * Math.max(toCenter, 0.9) * w, dfloor: 0.03 * w, grow: 1 + 0.08 * w }      // back row: to the middle, between the front two
  : { dx: (0.5 - slot.x) * 0.12 * w, dfloor: 0.018 * w, grow: 1 + 0.04 * w };                    // front row: toward the camera (head no higher: never over a back face)
/** The face's height on screen (share of H) for a dancer standing at `slot` (+ step). */
const faceY = (slot, st = {}) => slot.floor + (st.dfloor || 0) - 2.7 * slot.u * (st.grow || 1) / 1920;
/** The camera: a mix of shots, each { w (0..1), x, y (face), z }; what's left is the wide shot. */
function camera(shots, shake = 0) {
  let sw = 0; for (const s of shots) sw += Math.max(0, s.w);
  const n = Math.max(1, sw), wide = Math.max(0, 1 - sw);
  let z = wide * 1, x = wide * 0.5, y = wide * 0.5;
  for (const s of shots) { const w = Math.max(0, s.w) / n; z += w * s.z; x += w * s.x; y += w * (s.y + 0.06); }
  return { zoom: z, cx: x, cy: y, shake };
}
const shot = (slot, st, z, w, off = 0) => ({ w, z, x: slot.x + (st.dx || 0), y: faceY(slot, st) + off });

// ---------------------------------------------------------------------------------------------------------------
// 1. THE STEAL — one friend has a signature move; another steals it, bigger; the crown flies; the inventor loses it.
// ---------------------------------------------------------------------------------------------------------------
const steal = {
  id: 'steal', song: 'jinglebells', title: 'Who Stole My Move?!',
  blurb: 'One signature move. One thief. One very upset inventor.',
  roles: [{ key: 'a', label: 'The inventor' }, { key: 'b', label: 'The thief' }],
  build({ cast, song, seed, roles, yourMove }) {
    const spb = song.spb, fb = song.info.firstBeat;
    const b0 = 63;                                   // "A sleighing song tonight", then the chorus
    const from = fb + b0 * spb, duration = 26;
    const segments = [{ at: 0, from, dur: duration, fadeOut: 0.6 }];
    const K = kit(cast, seed, song, segments, yourMove);
    const n = cast.length, L = layout(n);
    const A_ = roles.a, B_ = roles.b;
    const others = cast.map((_, i) => i).filter((i) => i !== A_ && i !== B_);
    const slotOf = { [A_]: L[0], [B_]: L[1] }; others.forEach((i, k) => { slotOf[i] = L[2 + k] || L[k % 2]; });
    for (const i of others) K.back.add(i);
    const sig = K.signature, sigName = sig.name.toUpperCase().replace(/^THE /, '');
    const t = (b) => (b - b0) * spb;                 // video time of a song beat
    const tOwn = t(66), tSig = t(71), tCopy = t(79), tFly = t(87) - 0.2, tLand = tFly + 1.0, tMad = t(95), tAll = t(99), tPoint = t(107);
    const lines = K.R.pick([
      ['{a} has a signature move.', '{a} calls it “The ' + sigName.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) + '.”'],
      ['Every party, {a} does THE move.', 'Patent pending.'],
    ]);
    const thiefLine = K.R.pick(['{b} is… borrowing it.', '{b} has been studying.', '{b} saw that.']);
    const madLine = K.R.pick(['{a}: “I INVENTED THAT.”', '{a} would like a word.', '{a} is filing a complaint.']);
    const allLine = K.R.pick(['Now EVERYONE does it.', 'It’s everyone’s move now.']);
    const fill = (s) => s.replace('{a}', `{${A_}}`).replace('{b}', `{${B_}}`);
    const sfx = [{ t: tFly, kind: 'whoosh' }];
    const xa = slotOf[A_].x, xb = slotOf[B_].x;

    return {
      duration, segments, sfx,
      frame(tt) {
        const beat = K.S.beat(tt), sing = K.S.sing(tt);
        const ds = [];
        // A: dances, steps out into the light with the signature move, sees it stolen, shouts, sulks, tries harder
        const aStep = stepOut(slotOf[A_], win(tt, tOwn - 0.3, tCopy + 0.6, 0.5, 0.6) + 0.6 * win(tt, tPoint, duration, 0.5, 0.3));
        let ja, aEx = { open: sing * 0.9 }, aTilt = 0, aB = 1;
        if (tt < tOwn) ja = K.dance(A_, beat);
        else if (tt < tFly + 0.3) { ja = K.big(sig, beat - 67, A_, 1.15); aEx = { open: sing, smile: 0.6 }; if (tt > tCopy + 1.2) { aTilt = look(xa, xb); aEx = { open: 0.2, brow: 1 }; } }
        else if (tt < tMad) { ja = K.lerp(K.big(sig, beat - 67, A_), K.P(K.pose.shock(tt)), ev(tt, tFly + 0.3, tFly + 0.6)); aEx = { open: 0.95 * ev(tt, tLand - 0.4, tLand), brow: 1 }; aTilt = look(xa, xb); aB = 0; }
        else if (tt < tAll) { ja = K.P(K.pose.wag(tt, dirTo(xa, xb))); aEx = { open: 0.45 + 0.45 * Math.abs(Math.sin(tt * 7)), brow: 1 }; aTilt = look(xa, xb) * 0.6; aB = 0; }
        else if (tt < tPoint) { ja = K.P(K.pose.cross(tt)); aEx = { open: 0.05, brow: 0.7 }; aTilt = 0.18 * Math.sin(tt * 7); aB = 0; }
        else { ja = K.big(sig, (beat - 107) * 2, A_, 1.25); aEx = { open: sing, brow: 1 }; }                       // double speed: trying too hard
        // B: dances, watches (hand on chin), steps out and does it BIGGER, wins, smug
        const bStep = stepOut(slotOf[B_], win(tt, tCopy - 0.2, tMad, 0.4, 0.6) * 1.1 + 0.8 * win(tt, tPoint, duration, 0.5, 0.3));
        let jb, bEx = { open: sing * 0.9 }, bTilt = 0, bB = 1;
        if (tt < tOwn + 0.6) jb = K.dance(B_, beat);
        else if (tt < tCopy) { jb = K.P(K.pose.chin(tt, -dirTo(xb, xa))); bTilt = look(xb, xa); bEx = { open: 0, brow: 0.5 + 0.5 * Math.sin(tt * 3) ** 2, smile: 0.7 }; bB = 0; }
        else if (tt < tMad) { jb = K.big(sig, beat - 79, B_, 1.45); bEx = { open: sing, smile: 0.6 }; }
        else if (tt < tAll) { jb = K.P(K.pose.cross(tt)); bEx = { open: 0, smile: 0.9 }; bTilt = -0.12; bB = 0; }
        else if (tt < tPoint) { jb = K.big(sig, beat - 99, B_, 1.3); bEx = { open: sing, smile: 0.7 }; }
        else { jb = K.big(MOVE.musclebeach, beat - 107, B_, 1.3); bEx = { open: sing, smile: 0.7 }; }
        ds.push(D(A_, slotOf[A_], ja, { ...aStep, expr: aEx, tilt: aTilt, bounce: aB, pulse: tt < tFly ? 1 : 0, hatOff: tt < tFly ? 'gone' : null }));
        ds.push(D(B_, slotOf[B_], jb, { ...bStep, expr: bEx, tilt: bTilt, bounce: bB, winner: tt > tLand, hatOff: tt >= tLand ? 'gone' : null }));
        // the others: watch A, clap along; turn to B; can't believe it; then everyone does the move
        others.forEach((i, k) => {
          const x = slotOf[i].x;
          let j, ex = { open: sing * 0.8 }, tilt = 0, b = 1;
          if (tt < tOwn + 0.8) j = K.dance(i, beat);
          else if (tt < tCopy) { j = K.P(K.pose.clap(beat / 2, 1, k)); tilt = look(x, xa + aStep.dx); ex = { open: 0.3, smile: 0.6, brow: 0.4 }; b = 0; }
          else if (tt < tLand) { j = K.still(i, tt); tilt = look(x, xb + bStep.dx); ex = { open: 0.75 * ev(tt, tCopy + 1, tCopy + 1.6), brow: 1 }; b = 0; }
          else if (tt < tMad) { j = k % 2 ? K.P(K.pose.point(tt, dirTo(x, xb))) : K.P(K.pose.shock(tt, k)); tilt = look(x, xb); ex = { open: 0.9, brow: 1 }; b = 0; }
          else if (tt < tAll) { j = k % 2 ? K.P(K.pose.facepalm(tt, k ? 1 : -1)) : K.P(K.pose.clap(tt, 1.4, k)); tilt = look(x, xa); ex = { open: k % 2 ? 0 : 0.5, brow: 0.8, blink: k % 2 ? 1 : undefined }; b = 0; }
          else { j = K.big(sig, beat - 99, i, 1.1); ex = { open: sing, smile: 0.4 }; }
          ds.push(D(i, slotOf[i], j, { expr: ex, tilt, bounce: b, lean: b ? 0 : 0.05 * Math.sign(tilt), hf: tt >= tMad && tt < tAll && k % 2 === 1 }));
        });
        // the crown: on A, flies to B (small, crisp, a sparkle trail)
        const props = [];
        const size = 96;
        if (tt < tFly) props.push({ kind: 'crown', on: A_, size, lift: CROWN_LIFT });
        else if (tt < tLand) crownInFlight(props, { x: xa + aStep.dx, y: overHead(slotOf[A_], CROWN_LIFT, aStep.grow) }, { x: xb + bStep.dx, y: overHead(slotOf[B_], CROWN_LIFT, bStep.grow) }, tt - tFly, tLand - tFly, size);
        else props.push({ kind: 'crown', on: B_, size, lift: CROWN_LIFT, scale: 1 + 0.25 * Math.exp(-(tt - tLand) * 5) * Math.abs(Math.sin((tt - tLand) * 14)) });
        const caps = [];
        caps.push({ text: fill(lines[0]), y: 0.165, alpha: win(tt, 0.3, tSig + 0.2) });
        caps.push({ text: fill(lines[1]), y: 0.165, alpha: win(tt, tSig + 0.2, tCopy) });
        caps.push({ text: `THE ${sigName}`, style: 'banner', size: 92, y: 0.26, rgb: cast[A_].rgb, alpha: win(tt, tSig, tCopy - 0.3, 0.1), scale: slam(tt, tSig), rot: -0.05 });
        caps.push({ text: fill(thiefLine), y: 0.165, alpha: win(tt, tCopy + 0.2, tFly) });
        caps.push({ text: 'STOLEN!', style: 'banner', size: 180, y: 0.2, rgb: [1, 0.84, 0.2], alpha: win(tt, tLand, tMad + 0.3, 0.05), scale: slam(tt, tLand), rot: -0.08 });
        caps.push({ text: fill(`{b} stole {a}’s move`), y: 0.275, size: 54, alpha: win(tt, tLand + 0.3, tMad + 0.3) });
        caps.push({ text: fill(madLine), y: 0.165, alpha: win(tt, tMad, tAll) });
        caps.push({ text: allLine, y: 0.165, alpha: win(tt, tAll, tPoint) });
        caps.push({ text: fill('{a} wants it back.'), y: 0.165, alpha: win(tt, tPoint, duration - END + 0.3) });
        const cam = camera([
          shot(slotOf[A_], aStep, 1.14, win(tt, tOwn - 0.3, tCopy + 0.2, 0.8, 0.5)),
          shot(slotOf[B_], bStep, 1.14, win(tt, tCopy + 0.2, tLand - 0.1, 0.5, 0.3)),
          shot({ x: 0.5, floor: slotOf[A_].floor, u: slotOf[A_].u }, {}, 1.08, win(tt, tLand - 0.1, tMad, 0.3, 0.4)),       // both: the thief, and the inventor's face
          shot(slotOf[A_], aStep, 1.22, win(tt, tMad, tAll, 0.3, 0.5)),
          shot(slotOf[A_], aStep, 1.15, win(tt, tPoint, duration - END, 0.5, 0.6)),
        ]);
        return {
          beat, dancers: ds, props, captions: caps,
          mood: { ...party(tt, beat, tt > tAll ? 0.95 : 0.6), cheer: win(tt, tLand, tLand + 2.5, 0.1, 1), spotX: tt < tFly ? xa + aStep.dx : xb + bStep.dx, spotOn: win(tt, tOwn - 0.3, duration, 0.4, 0.5), spotFloor: tt < tFly ? slotOf[A_].floor + aStep.dfloor : slotOf[B_].floor + bStep.dfloor, wash: 'gold', washAmount: 0.6 * win(tt, tLand, tLand + 2, 0.1, 1) },
          camera: cam,
          endCard: ev(tt, duration - END, duration),
          flash: 0.5 * (1 - ev(tt, tLand, tLand + 0.25)) * (tt >= tLand ? 1 : 0),
        };
      },
    };
  },
};

// ---------------------------------------------------------------------------------------------------------------
// 2. FREEZE! — the music stops, everyone freezes, one friend is caught in a terrible pose, wobbles and cracks.
//    Instant replay in slow motion. The song itself says "Freeze right there".
// ---------------------------------------------------------------------------------------------------------------
const freeze = {
  id: 'freeze', song: 'naughty', title: 'Freeze! (Somebody Didn’t)',
  blurb: 'The music stops. Everyone freezes. Almost everyone.',
  roles: [{ key: 'a', label: 'Who cracks?' }],
  build({ cast, song, seed, roles, yourMove }) {
    const spb = song.spb, fb = song.info.firstBeat;
    const b0 = 20.25, bStop = 38.0, bBack = 44.5;
    const tStop = (bStop - b0) * spb;                 // just after "Freeze right there"
    const silent = 3.2, replay = 4.2;
    const tReplay = tStop + 0.55 + silent, tBack = tReplay + replay, duration = tBack + 9.0;
    const segments = [
      { at: 0, from: fb + b0 * spb, dur: tStop, fadeOut: 0.01 },
      { at: tStop, from: fb + bStop * spb, dur: 0.55, rate: 1, rateTo: 0.08, fadeOut: 0.1 },                     // the tape stop
      { at: tReplay, from: fb + 36.0 * spb, dur: replay, rate: 0.5, stems: { drums: 0, bass: 0.5, keys: 0, vocals: 1 }, fadeIn: 0.2, fadeOut: 0.4 }, // "Freeze right there", slowed
      { at: tBack, from: fb + bBack * spb, dur: duration - tBack, fadeIn: 0.05, fadeOut: 0.6 },
    ];
    const K = kit(cast, seed, song, segments, yourMove);
    const n = cast.length, L = layout(n), V = roles.a;
    const order = [V, ...cast.map((_, i) => i).filter((i) => i !== V)];
    const slotOf = {}; order.forEach((i, k) => { slotOf[i] = L[k]; });
    order.slice(2).forEach((i) => K.back.add(i));
    const xv = slotOf[V].x;
    // the frozen poses: everyone else a decent statue, V caught mid-move on one leg, eyes half shut, mouth open
    const statues = [
      { lArm: 2.85, lFore: 3.0, rArm: 1.57, rFore: 1.6, headTilt: 0.1, rFootOut: 0.25 }, { lArm: 0.75, lFore: -0.6, rArm: 2.45, rFore: 2.5, lean: 0.14 },
      { lArm: 2.25, lFore: 2.3, rArm: 2.25, rFore: 2.3, rootY: 0.18, fold: 0.18, lFootOut: 0.2, rFootOut: 0.2 }, { lArm: 1.57, lFore: 3.0, rArm: 0.6, rFore: 3.9, lFootLift: 0.2 },
    ];
    const pickS = K.R.shuffle(statues);
    const bad = K.R.pick([
      { lArm: 1.75, lFore: -1.38, rArm: 1.75, rFore: -1.38, lFootLift: 0.5, lFootOut: 0.25, lean: 0.2, headTilt: 0.3 },            // the chicken, one leg up high
      { lArm: 2.3, lFore: 2.3, rArm: -1.9, rFore: -2.2, rFootLift: 0.5, rFootOut: 0.2, lean: -0.24, headTilt: -0.32, rootY: 0.05 },   // a dab, one leg
      { lArm: 0.5, lFore: 2.6, rArm: 0.3, rFore: 0.9, lFootLift: 0.55, lean: 0.26, headTilt: 0.25 },                                // running man, mid-stride
    ]);
    const crackLine = K.R.pick(['{v} CRACKED', '{v} BLINKED FIRST', '{v} IS OUT']);
    const naughty = K.R.pick(['{v}: Naughty List. Again.', 'Santa saw that, {v}.', '{v} is on the Naughty List now.']);
    const fill = (s) => s.replace('{v}', `{${V}}`);
    const tCrack = tStop + 0.55 + silent - 0.9;
    const wobbleRig = (t2) => {
      const w = ev(t2, tStop + 1.2, tCrack);
      const r = Rig({ ...bad, lean: bad.lean + Math.sin((t2 - tStop) * (5 + 6 * w)) * 0.14 * w });
      if (t2 > tCrack) {        // windmill and step down
        const c = (t2 - tCrack) / 0.9;
        r.lArm = 2 + Math.sin(c * 14) * 1.4; r.rArm = 2 + Math.cos(c * 14) * 1.4; r.lFore = r.lArm + 0.4; r.rFore = r.rArm + 0.4;
        r.lean = 0.4 * Math.sin(c * 6) * (1 - c);
        for (const key of ['lFootLift', 'rFootLift', 'lFootOut', 'rFootOut']) r[key] = (bad[key] || 0) * (1 - sm(c));
      }
      return r;
    };
    return {
      duration, segments, sfx: [],
      frame(tt) {
        const beat = K.S.beat(tt);
        const sing = K.S.sing(tt);
        const frozen = tt >= tStop + 0.3 && tt < tBack;
        const inReplay = tt >= tReplay && tt < tBack;
        // in the replay we watch the wobble again, slowed: map replay time onto the wobble
        const wt = inReplay ? tStop + 1.0 + (tt - tReplay) / replay * (tCrack + 0.9 - tStop - 1.0) : tt;
        const ds = [];
        order.forEach((i, k2) => {
          const slot = slotOf[i];
          let j, ex = { open: sing * 0.9 }, tilt = 0, b = 1, lean = 0;
          if (tt < tStop) j = K.dance(i, beat);
          else if (tt < tBack) {
            b = 0;
            const statue = i === V ? wobbleRig(Math.min(wt, tCrack + 0.9)) : Rig(pickS[k2 % pickS.length]);
            const prev = K.dance(i, bStop);
            j = K.lerp(prev, rigJoints(statue), ev(tt, tStop, tStop + 0.3));
            if (i === V) {
              ex = { open: 0.55, blink: 0.55 + (wt > tCrack ? 0.45 : 0), brow: wt > tCrack ? 1 : 0.2 };
            } else {
              ex = { open: 0, blink: 0 };
              // the statues break too, to look: heads snap round, jaws drop, one points
              if (tt > tCrack + 0.25 && !inReplay) {
                const r = ev(tt, tCrack + 0.25, tCrack + 0.45);
                tilt = look(slot.x, xv) * r; ex = { open: 0.85 * r, brow: 1 }; lean = 0.06 * dirTo(slot.x, xv) * r;
                if (k2 === 1) j = K.lerp(j, K.P(K.pose.point(tt, dirTo(slot.x, xv))), r);
                if (k2 === 2) j = K.lerp(j, K.P(K.pose.shock(tt)), r);
              }
            }
          } else {
            const since = tt - tBack;
            if (i === V) { j = K.big(MOVE.popstar, beat - bBack, i, 1.25); ex = { open: sing, smile: 0.5 }; }
            else if (since < 3.2) {          // everyone points at V and laughs: "Naughty List"
              j = k2 % 2 ? K.P(K.pose.point(tt, dirTo(slot.x, xv))) : K.lerp(K.P(K.pose.point(tt, dirTo(slot.x, xv))), K.P(K.pose.clap(tt, 2.2, k2)), 0.6);
              tilt = look(slot.x, xv) * 0.8 + 0.06 * Math.sin(tt * 18); ex = { open: 0.35 + 0.5 * Math.abs(Math.sin(tt * 9 + k2)), smile: 1, blink: 0.6 }; b = 0;
            } else { j = K.dance(i, beat); tilt = look(slot.x, xv) * 0.3; ex = { open: sing * 0.8 }; }
          }
          ds.push(D(i, slot, j, { expr: ex, tilt, bounce: b, lean, glow: frozen && i !== V ? 0.35 : 1 }));
        });
        const vShot = (z, w) => shot(slotOf[V], {}, z, w);
        const cam = camera([
          vShot(1.25, win(tt, tCrack - 0.25, tReplay - 0.1, 0.3, 0.25)),
          { ...vShot(1.4, inReplay ? ev(tt, tReplay, tReplay + 0.8) : 0), y: faceY(slotOf[V]) + 0.1 },
          vShot(1.15, win(tt, tBack, tBack + 3.2, 0.3, 0.6)),
        ], tt > tCrack + 0.3 && tt < tCrack + 0.6 ? 1 : 0);
        const caps = [
          { text: 'Office holiday party. One rule:', y: 0.165, alpha: win(tt, 0.2, tStop - 2.2) },
          { text: 'when the music stops, FREEZE.', y: 0.165, alpha: win(tt, tStop - 2.2, tStop) },
          { text: 'FREEZE!', style: 'banner', size: 200, y: 0.26, rgb: [0.6, 0.85, 1], alpha: win(tt, tStop + 0.1, tStop + 1.6, 0.05), scale: slam(tt, tStop + 0.1) },
          { text: '…', style: 'banner', size: 160, y: 0.22, alpha: win(tt, tStop + 1.7, tCrack - 0.1, 0.2, 0.1) },
          { text: fill(crackLine), style: 'stamp', size: 84, x: 0.36, y: 0.68, maxW: 0.62, rgb: [1, 0.25, 0.32], alpha: win(tt, tCrack + 0.35, tReplay, 0.05, 0.2), scale: slam(tt, tCrack + 0.35, 1.5), rot: -0.1 },
          { text: fill('Let’s see that again, {v}.'), y: 0.165, alpha: win(tt, tReplay + 0.3, tBack - 0.2), style: 'sub' },
          { text: fill(naughty), y: 0.165, alpha: win(tt, tBack + 0.3, duration - END + 0.3) },
        ];
        return {
          beat: frozen ? bStop : beat, dancers: ds, props: [], captions: caps,
          mood: { ...party(tt, beat, 0.75), frozen, cheer: win(tt, tBack, tBack + 3, 0.2, 1), spotX: xv, spotOn: win(tt, tCrack, tBack + 0.5, 0.3, 0.5), spotFloor: slotOf[V].floor },
          camera: cam,
          bars: Math.max(win(tt, tReplay - 0.2, tBack, 0.25, 0.2), 0), barsLabel: 'INSTANT REPLAY · SLOW-MO',
          circle: inReplay && tt > tReplay + 1.2 ? { i: V, p: ev(tt, tReplay + 1.2, tReplay + 1.9) } : null,
          endCard: ev(tt, duration - END, duration),
        };
      },
    };
  },
};

// ---------------------------------------------------------------------------------------------------------------
// 3. THE SPRINKLER INCIDENT — there was one rule: no Sprinkler near the tree.
// ---------------------------------------------------------------------------------------------------------------
const sprinkler = {
  id: 'sprinkler', song: 'jinglebells', title: 'The Sprinkler Incident',
  blurb: 'There was one rule. Stay away from the tree.',
  roles: [{ key: 'a', label: 'Who does The Sprinkler?' }],
  build({ cast, song, seed, roles, yourMove }) {
    const spb = song.spb, fb = song.info.firstBeat;
    const duration = 25.5;
    const tHit = 23 * spb;                            // the last sweep lands as "O'er the fields" starts
    const tLandT = tHit + 0.5;                        // the tree hits the floor
    const tQuiet = tHit + 0.6, tStar = tQuiet + 2.4;
    const segments = [
      { at: 0, from: fb, dur: tQuiet, fadeOut: 0.05 },
      // the awkward beat: just the drums and the bass, quiet but grooving (64 beats later in the song, where they play
      // properly: the bars still line up)
      { at: tQuiet, from: fb + tQuiet + 64 * spb, dur: tStar - tQuiet, stems: { drums: 0.42, bass: 0.4, keys: 0, vocals: 0 }, fadeIn: 0.08, fadeOut: 0.05 },
      { at: tStar, from: fb + tStar, dur: duration - tStar, fadeIn: 0.1, fadeOut: 0.6 },
    ];
    const K = kit(cast, seed, song, segments, yourMove);
    const n = cast.length, S_ = roles.a;
    const others = cast.map((_, i) => i).filter((i) => i !== S_);
    // the tree stands down front, in the middle, between the front two: when it falls it lies on the floor in front of
    // everyone, where it can be seen
    const tree = { x: 0.5, floor: 0.965, h: 560, front: true };
    const front = [{ x: 0.2, floor: 0.94, u: 205 }, { x: 0.8, floor: 0.94, u: 205 }];
    const back = n >= 4 ? [{ x: 0.355, floor: 0.64, u: 158 }, { x: 0.645, floor: 0.64, u: 158 }] : [{ x: 0.645, floor: 0.64, u: 162 }];
    const slotOf = { [S_]: front[0] };
    const helper = others[0];
    slotOf[helper] = front[1];
    others.slice(1).forEach((i, k) => { slotOf[i] = back[k] || back[0]; });
    others.slice(1).forEach((i) => K.back.add(i));
    const xs0 = slotOf[S_].x, side = 1;               // S on the left; the tree falls away, to the right
    const xTree = tree.x - 0.2;
    const ruleLine = K.R.pick(['House rule: NO Sprinkler near the tree.', 'There was one rule this year:', 'Mom said one thing. ONE thing.']);
    const rule2 = 'Stay away from the tree.';
    const heard = K.R.pick(['{s} heard the rule.', '{s} took that personally.', '{s} has a plan.']);
    const score = K.R.pick(['{s} 1 — Tree 0', 'Tree: down. {s}: thriving.', '{s} found the star.']);
    const fill = (s) => s.replace('{s}', `{${S_}}`);
    const tLook = 3.3, tGo = 7.1;
    // the helper's slow clap at the end, sarcastic: one clap every 0.7 s
    const tClap = tStar + 1.0, tClapEnd = duration - END - 0.2, claps = [];
    for (let c = tClap; c < tClapEnd; c += 1 / 1.4) claps.push({ t: c, kind: 'clap', gain: 0.35 });
    return {
      duration, segments, sfx: [{ t: tLandT, kind: 'thud' }, ...claps],
      frame(tt) {
        const beat = K.S.beat(tt), sing = K.S.sing(tt);
        const ds = [];
        // the tree: wobbles with each sweep, falls away from the dancer, lands on its side with a bounce
        const wob = tt > tGo && tt < tHit ? Math.sin((tt - tGo) * 9) * 0.05 * ev(tt, tGo, tHit) : 0;
        const k1 = cl((tt - tHit) / (tLandT - tHit));
        const fall = k1 * k1;                                                      // accelerates as it goes over
        const rest = Math.PI / 2 - 0.1;
        const after = tt - tLandT;
        const bounce = after > 0 ? Math.exp(-after * 5) * Math.abs(Math.sin(after * 11)) : 0;
        const angle = wob + side * (fall * rest - bounce * 0.12);
        const lift = 0.24 * Math.sin(Math.abs(angle)) + bounce * 0.05;
        const sx = slotOf[S_];
        for (const i of [S_, ...others]) {
          const slot = slotOf[i];
          let j, ex = { open: sing * 0.85 }, tilt = 0, dx = 0, b = 1, lean = 0;
          if (i === S_) {
            if (tt < tLook) j = K.dance(i, beat);
            else if (tt < tGo) { j = K.P(K.pose.chin(tt, 1)); ex = { open: 0, brow: Math.sin((tt - tLook) * 4) ** 2, smile: 0.8 }; tilt = look(xs0, tree.x) + 0.08 * Math.sin(tt * 3); b = 0; }
            else if (tt < tQuiet) { j = K.big(MOVE.sprinkler, beat - 15, i, 1.3); dx = (xTree - xs0) * ev(tt, tGo, tHit - 0.4); ex = { open: sing, smile: 0.5 }; }
            else if (tt < tStar) { j = K.rig({ lArm: 2.1, lFore: 4.4, rArm: 1.57, rFore: 1.6 }); dx = xTree - xs0; ex = { open: 0.3, brow: 1, blink: tt > tQuiet + 0.8 && tt < tQuiet + 1.0 ? 1 : 0 }; tilt = look(xTree, 0.8) * 0.6; b = 0; }
            else { j = K.big(MOVE.musclebeach, beat - 31, i, 1.3); dx = (xTree - xs0) * (1 - ev(tt, tStar + 1, tStar + 3)); ex = { open: sing, smile: 0.8 }; }
          } else if (i === helper) {
            // the one who made the rule: points at the tree and wags a finger; sees it coming; facepalms; slow claps
            if (tt < 0.5) j = K.dance(i, beat);
            else if (tt < tLook + 0.4) { j = K.lerp(K.dance(i, beat), K.P(K.pose.wag(tt, -1)), ev(tt, 0.5, 0.8)); tilt = look(slot.x, tree.x) * 0.5; ex = { open: 0.3 + 0.4 * Math.abs(Math.sin(tt * 6)), brow: 1 }; b = 0; }
            else if (tt < tGo + 1.2) j = K.dance(i, beat, 0.8);
            else if (tt < tHit + 0.2) { j = K.lerp(K.dance(i, beat), K.P(K.pose.shock(tt)), ev(tt, tGo + 1.2, tGo + 1.5)); tilt = look(slot.x, xs0 + (xTree - xs0)); ex = { open: 0.6, brow: 1 }; b = 0; }
            else if (tt < tStar + 0.6) { j = K.P(K.pose.facepalm(tt, 1)); ex = { open: 0, brow: 0.8, blink: 1 }; b = 0; }
            else if (tt < tClapEnd + 0.4) { j = K.P(K.pose.clap(tt - tClap, 1.4)); tilt = look(slot.x, xs0); ex = { open: 0, brow: 0.2, smile: 0, blink: 0.45 }; b = 0; lean = -0.04; }
            else j = K.dance(i, beat);
          } else {
            if (tt < tHit) j = K.dance(i, beat);
            else if (tt < tStar) { j = K.lerp(K.dance(i, tHit / spb), K.P(K.pose.shock(tt, i)), ev(tt, tHit, tHit + 0.3)); tilt = look(slot.x, tree.x + 0.2); ex = { open: 0.85, brow: 1 }; b = 0; lean = 0.05; }
            else { j = K.big(MOVE.sprinkler, beat - 31, i, 1.15); ex = { open: sing, smile: 0.5 }; }
          }
          ds.push(D(i, slot, j, { expr: ex, tilt, dx, bounce: b, lean, hf: i === helper && tt >= tHit + 0.2 && tt < tStar + 0.6 }));
        }
        const props = [];
        // the star flies off the tree and lands on the sprinkler's head
        let treeNoStar = false;
        if (tt > tHit + 0.35) {
          treeNoStar = true;
          if (tt < tStar) {
            const k3 = ev(tt, tHit + 0.35, tStar - 0.2);
            const x0 = tree.x + side * 0.42, y0 = tree.floor - 0.1, x1 = sx.x + (xTree - xs0), y1 = overHead(sx, 1.5);
            props.push({ kind: 'star', x: x0 + (x1 - x0) * k3, y: y0 + (y1 - y0) * k3 - Math.sin(k3 * Math.PI) * 0.2, rot: k3 * 12, size: 42 });
          } else props.push({ kind: 'star', on: S_, size: 48 });
        }
        // the landing: needles and snow puff up along the trunk; a few ornaments roll away
        if (after > 0 && after < 1.4) props.push({ kind: 'puff', x: tree.x + side * 0.28, y: tree.floor - 0.05, age: after, size: 1, spread: 0.4 });
        if (after > 0 && after < 2.2) {
          for (let o = 0; o < 4; o++) {
            const vx = side * (0.12 + o * 0.07), q = after;
            props.push({ kind: 'ornament', x: tree.x + side * (0.2 + o * 0.08) + vx * q, y: tree.floor - 0.02 - Math.abs(Math.sin(q * (7 + o))) * 0.03 * Math.exp(-q * 2), rgb: [[1, 0.22, 0.25], [0.3, 1, 0.45], [1, 0.82, 0.25], [0.35, 0.75, 1]][o % 4], r: 12 });
          }
        }
        const caps = [
          { text: ruleLine, y: 0.165, alpha: win(tt, 0.2, tLook) },
          { text: rule2, y: 0.245, size: 54, alpha: win(tt, 1.2, tLook + 1.5), style: 'sub' },
          { text: fill(heard), y: 0.165, alpha: win(tt, tLook + 1.6, tGo + 0.4) },
          { text: 'THE SPRINKLER', style: 'banner', size: 110, y: 0.27, rgb: cast[S_].rgb, alpha: win(tt, tGo, tHit - 0.3, 0.1), scale: slam(tt, tGo), rot: -0.05 },
          { text: 'TIMBER!', style: 'banner', size: 190, y: 0.25, rgb: [0.4, 1, 0.55], alpha: win(tt, tHit + 0.3, tQuiet + 1.0, 0.05), scale: slam(tt, tHit + 0.3), rot: 0.06 },
          { text: '…', style: 'banner', size: 150, y: 0.22, alpha: win(tt, tQuiet + 1.0, tStar, 0.1, 0.1) },
          { text: fill(score), y: 0.165, alpha: win(tt, tStar + 0.2, duration - END + 0.3) },
        ];
        const cam = camera([
          shot(slotOf[helper], {}, 1.1, win(tt, 0.3, tLook, 0.6, 0.5)),
          shot(sx, {}, 1.15, win(tt, tLook, tGo, 0.5, 0.5)),
          shot(sx, { dx: xTree - xs0 }, 1.12, win(tt, tStar + 0.4, tStar + 3.6, 0.5, 0.6)),
          shot(slotOf[helper], {}, 1.15, win(tt, tStar + 3.6, duration - END, 0.5, 0.5)),
        ], tt > tLandT && tt < tLandT + 0.35 ? 1 : 0);
        return {
          beat, dancers: ds, props, captions: caps,
          tree: { ...tree, angle, lift, noStar: treeNoStar, shed: fall > 0.6 ? 0.3 : 0 },
          mood: { ...party(tt, beat, tt > tStar ? 0.9 : 0.6), frozen: tt > tQuiet && tt < tStar, cheer: win(tt, tStar, tStar + 3, 0.2, 1), spotX: sx.x + (xTree - xs0) * ev(tt, tGo, tHit), spotOn: win(tt, tGo, duration, 0.4, 0.5), spotFloor: sx.floor },
          camera: cam,
          flash: tt > tLandT ? 0.3 * (1 - ev(tt, tLandT, tLandT + 0.25)) : 0,
          endCard: ev(tt, duration - END, duration),
        };
      },
    };
  },
};

// ---------------------------------------------------------------------------------------------------------------
// 4. THE QUIET ONE — a dance-off. Everyone shows off. The quiet one sips cocoa. Then the quiet one wins.
// ---------------------------------------------------------------------------------------------------------------
const quiet = {
  id: 'quiet', song: 'naughty', title: 'Never Underestimate the Quiet One',
  blurb: 'A dance-off. Everyone goes big. Someone is sipping cocoa.',
  roles: [{ key: 'a', label: 'Who’s the quiet one?' }],
  build({ cast, song, seed, roles, yourMove }) {
    const spb = song.spb, fb = song.info.firstBeat;
    const b0 = 59.5, duration = 26;
    const segments = [{ at: 0, from: fb + b0 * spb, dur: duration, fadeOut: 0.6 }];
    const K = kit(cast, seed, song, segments, yourMove);
    const n = cast.length, L = layout(n), Q = roles.a;
    const contenders = cast.map((_, i) => i).filter((i) => i !== Q);
    const slotOf = { [Q]: L[1] };
    const free = L.filter((_, k) => k !== 1); contenders.forEach((i, k) => { slotOf[i] = free[k]; });
    contenders.forEach((i) => { if (slotOf[i].floor < 0.8) K.back.add(i); });
    const t = (b) => (b - b0) * spb;
    // turns: each contender steps out and goes big for 6 beats (fewer contenders = longer turns)
    const turnBeats = contenders.length >= 3 ? 6 : 8;
    const tStart = t(63.5);
    const turns = contenders.map((i, k) => ({ i, a: tStart + k * turnBeats * spb, b: tStart + (k + 1) * turnBeats * spb, m: MOVE[K.showOff[k % K.showOff.length]], score: (6 + K.R.unit() * 2.4).toFixed(1) }));
    const tQ = turns[turns.length - 1].b + 0.2;
    // the quiet one: one last sip, sets the mug down on the floor, cracks her neck (both ways), steps out, destroys them
    const tSip = tQ + 0.3, tDown = tQ + 1.0, tSet = tQ + 1.55, tUp = tQ + 2.0, tCrack1 = tQ + 2.25, tCrack2 = tQ + 2.7, tQgo = tQ + 3.2;
    const tQend = tQgo + 8 * spb, tCrown = tQend - 0.1;
    const tPick = tCrown + 2.2;
    const winMove = K.signature && K.signature.id === 'yours' ? K.signature : MOVE.bigfinish;
    const qLine = K.R.pick(['{q}’s turn.', 'And now… {q}.', 'The crowd turns to {q}.']);
    const endLine = K.R.pick(['Never underestimate {q}.', '{q} has done this before.', 'Respect your elders. Especially {q}.']);
    const fill = (s) => s.replace('{q}', `{${Q}}`);
    const slotQ = slotOf[Q], xq = slotQ.x;
    const qAlive = alive(seed + 5, 0.4);
    // where the mug lands: under her right hand at the bottom of the squat
    const squat = (w) => ({ rootY: 0.82 * w, fold: 0.6 * w, lean: 0.35 * w, rArm: 0.3 + 0.18 * w, rFore: 2.0 - 1.72 * w });
    const handAt = rigJoints(Rig(squat(1))).rWrist;
    const mugX = xq + handAt.x * slotQ.u / 1080;
    const clapStart = tQend + 0.3, clapEnd = tCrown + 2.6, slowClaps = [];
    for (let c = clapStart; c < clapEnd; c += 1 / 1.3) slowClaps.push({ t: c, kind: 'clap', gain: 0.4 });
    const sfx = [{ t: tCrack1, kind: 'pop' }, { t: tCrack2, kind: 'pop' }, ...slowClaps];
    return {
      duration, segments, sfx,
      frame(tt) {
        const beat = K.S.beat(tt), sing = K.S.sing(tt);
        const ds = [];
        const current = turns.find((x) => tt >= x.a && tt < x.b);
        const steps = {};
        const w2 = (tr) => win(tt, tr.a - 0.25, tr.b, 0.35, 0.4);
        // Q's own step out, for everyone to look at
        const qw = win(tt, tUp + 0.6, tCrown + 1.8, 0.5, 0.6);
        const qStep = stepOut(slotQ, qw, 0.5);
        turns.forEach((tr, k) => {
          const i = tr.i, slot = slotOf[i];
          const w = win(tt, tr.a - 0.25, tr.b, 0.35, 0.4);
          const st = stepOut(slot, w, 0.7); steps[i] = st;
          let j, ex = { open: sing * 0.8 }, tilt = 0, b = 1, lean = 0;
          const watch = (x) => { tilt = look(slot.x, x); lean = 0.05 * dirTo(slot.x, x); };
          if (tt < tStart - 0.25) j = K.dance(i, beat, 0.8);
          else if (current && current.i === i) { j = K.big(tr.m, (tt - tr.a) / spb, i, 1.35); ex = { open: sing, smile: 0.7 }; }
          else if (tt < tQ) {
            // watching whoever is out there: heads turn, brows up; claps on the beat
            const on = current ? current : turns[Math.max(0, turns.findIndex((x) => x.a > tt) - 1)];
            const hx = on ? slotOf[on.i].x + (stepOut(slotOf[on.i], 1, 0.7).dx) : 0.5;
            j = K.P(K.pose.clap(beat / 2, 1, k)); watch(hx); b = 0;
            if (current && slot.floor < 0.8 && slotOf[current.i].floor < 0.8) { Object.assign(st, { dx: Math.sign(slot.x - 0.5) * 0.11 * w2(current) }); lean = 0; tilt *= 0.5; }
            ex = { open: current && tt > current.a + 1 ? 0.55 : 0.2, brow: 1, smile: 0.3 };
          } else if (tt < tQgo + 1.2) { j = K.lerp(K.still(i, tt), K.P(K.pose.cross(tt)), 0.5 * ev(tt, tQ, tQ + 0.4)); watch(xq + qStep.dx); ex = { open: 0, brow: 0.6, smile: 0.2 }; b = 0; }
          else if (tt < tQend) { j = K.lerp(K.still(i, tt), K.P(K.pose.shock(tt, k)), ev(tt, tQgo + 1.2, tQgo + 1.5)); watch(xq + qStep.dx); ex = { open: 0.95, brow: 1 }; b = 0; }
          else if (k === 0 && tt < clapEnd) { j = K.P(K.pose.clap(tt - clapStart, 1.3)); watch(xq + qStep.dx); ex = { open: 0.1, brow: 1 }; b = 0; }
          else { j = tt < tCrown + 2.6 ? K.P(K.pose.cheer(tt, k)) : K.dance(i, beat); watch(xq); ex = { open: tt < tCrown + 2.6 ? 0.8 : sing, brow: 0.6 }; b = tt < tCrown + 2.6 ? 0 : 1; }
          if (slot.floor < 0.8 && tt > tUp) { st.dx = (st.dx || 0) - Math.sign(xq - 0.5) * 0.07 * win(tt, tUp, tCrown + 2.5, 0.5, 0.8); lean *= 0.3; }
          ds.push(D(i, slot, j, { ...st, expr: ex, tilt, bounce: b, lean }));
        });
        // the quiet one
        {
          let j, ex = { open: 0, blink: 0.35 }, hold = 'mug', tilt = 0, b = 0;
          const sipNow = (Math.max(0, tt) % 4.2) > 3.2;
          const sipRig = (sip) => Rig({ ...qAlive(tt), rArm: sip ? 0.35 : 0.3, rFore: sip ? 3.35 : 2.0 });
          if (tt < tQ) { j = rigJoints(sipRig(sipNow)); const on = current ? slotOf[current.i].x + (steps[current.i]?.dx || 0) : 0.5; tilt = look(xq, on) * 0.4; }
          else if (tt < tDown) { j = rigJoints(sipRig(tt > tSip)); ex = { open: 0, blink: 0.5, brow: 0.2 }; }                                        // one last, long sip
          else if (tt < tUp) { const w = win(tt, tDown, tUp, 0.45, 0.4); j = rigJoints(Rig(squat(w))); hold = tt < tSet ? 'mug' : null; ex = { open: 0, smile: 0.2 }; }
          else if (tt < tQgo) {                                                                                   // the neck crack: left, right
            hold = null;
            const snap = (tc) => (tt > tc ? Math.exp(-(tt - tc) * 6) : 0) * (tt > tc ? 1 : 0);
            const ht = (tt > tCrack1 && tt < tCrack2 ? 0.38 * (1 - Math.exp(-(tt - tCrack1) * 40)) : 0) - (tt > tCrack2 ? 0.38 * (1 - Math.exp(-(tt - tCrack2) * 40)) * (1 - ev(tt, tCrack2 + 0.25, tQgo)) : 0);
            j = rigJoints(Rig({ headTilt: ht, shrug: 0.06 * (snap(tCrack1) + snap(tCrack2)), lArm: 0.2, lFore: 0.3, rArm: 0.2, rFore: 0.3 }));
            ex = { open: 0, blink: 0, brow: 0.9, smile: 0.35 };
          }
          else if (tt < tCrown + 1.6) { j = K.big(winMove, (tt - tQgo) / spb, Q, 1.45); hold = null; ex = { open: sing, smile: 0.55 }; b = 1; }
          else if (tt < tPick) { j = K.P(K.pose.cross(tt)); hold = null; ex = { open: 0, smile: 0.9, blink: 0.3 }; }
          else if (tt < tPick + 1.0) { const w = win(tt, tPick, tPick + 1.0, 0.45, 0.45); j = rigJoints(Rig(squat(w))); hold = tt > tPick + 0.5 ? 'mug' : null; ex = { open: 0, smile: 0.6 }; }
          else { j = rigJoints(sipRig((tt - tPick - 1.0) % 2.5 > 1.2)); ex = { open: 0, smile: 0.6, blink: 0.35 }; }
          ds.push(D(Q, slotQ, j, { ...qStep, expr: ex, tilt, hatOff: tt > tCrown + 0.7 ? 'gone' : null, hold, bounce: b, winner: tt > tCrown + 0.6 }));
        }
        const props = [];
        if (tt >= tSet && tt < tPick + 0.5) props.push({ kind: 'mug', x: mugX, y: slotQ.floor + 0.004, u: slotQ.u });
        // the judges' cards: over a back-row dancer's head; for the front row, in the open space between the front two
        const card = (i) => (slotOf[i].floor < 0.8 ? { on: i } : { on: i, x: 0.5, y: 0.585 });
        if (current) props.push({ kind: 'score', ...card(current.i), text: tt > current.b - 1.3 ? current.score : '…', scale: tt > current.b - 1.3 ? slam(tt, current.b - 1.3, 1.6) * 0.7 : 0.5, rgb: cast[current.i].rgb, rot: 0.06 });
        if (tt > tCrown - 0.6 && tt < tCrown + 0.7) props.push({ kind: 'score', ...card(Q), text: '11/10', scale: slam(tt, tCrown - 0.6, 1.6) * 0.85, rgb: [1, 0.84, 0.2], rot: -0.06 });
        if (tt > tCrown + 0.7) props.push({ kind: 'crown', on: Q, size: 96, lift: CROWN_LIFT, scale: slam(tt, tCrown + 0.7, 1.4) });
        const caps = [
          { text: 'THE HOLIDAY DANCE-OFF', style: 'banner', size: 104, y: 0.24, rgb: [1, 0.84, 0.2], alpha: win(tt, 0.1, tStart, 0.1), scale: slam(tt, 0.1) },
          { text: fill('{q} brought cocoa.'), y: 0.165, alpha: win(tt, tStart - 0.2, turns[0].b) },
          ...turns.slice(1).map((tr) => ({ text: `{${tr.i}} goes big.`, y: 0.165, alpha: win(tt, tr.a, tr.b) })),
          { text: fill(qLine), y: 0.165, alpha: win(tt, tQ, tDown + 0.1) },
          { text: fill('{q} puts the cocoa down.'), y: 0.165, alpha: win(tt, tDown + 0.1, tQgo + 0.3), style: 'sub' },
          { text: fill(endLine), y: 0.165, alpha: win(tt, tCrown + 0.8, duration - END + 0.3) },
        ];
        const perfShots = turns.map((tr, k) => shot(slotOf[tr.i], stepOut(slotOf[tr.i], 1, 0.7), 1.2, k === 0 ? 0 : win(tt, tr.a, tr.b, 0.4, 0.4), -0.08));
        const cam = camera([
          { ...shot(slotQ, {}, 1.12, win(tt, tStart, turns[0].b, 0.5, 0.4)), x: (xq + 0.5) / 2 },           // "{q} brought cocoa." (and the first show-off)
          ...perfShots,
          shot(slotQ, {}, 1.15, win(tt, tQ, tUp + 0.6, 0.4, 0.4)),
          { ...shot(slotQ, {}, 1.6, win(tt, tSet - 0.4, tUp + 0.3, 0.2, 0.3)), y: slotQ.floor - 0.12 },  // the mug on the floor
          shot(slotQ, qStep, 1.15, win(tt, tQgo - 0.2, tCrown + 2.5, 0.5, 0.6)),
        ]);
        return {
          beat, dancers: ds, props, captions: caps,
          mood: { ...party(tt, beat, tt > tQgo && tt < tCrown + 2 ? 1 : 0.55), cheer: win(tt, tQgo + 1.5, tCrown + 3, 0.3, 1), spotX: current ? slotOf[current.i].x + steps[current.i].dx : xq + qStep.dx, spotOn: tt > tStart ? 1 : 0, spotFloor: current ? slotOf[current.i].floor + steps[current.i].dfloor : slotQ.floor + qStep.dfloor,
            wash: 'gold', washAmount: 0.7 * win(tt, tCrown - 0.6, tCrown + 3, 0.2, 1) },
          camera: cam,
          endCard: ev(tt, duration - END, duration),
        };
      },
    };
  },
};

export const SCENES = [steal, freeze, sprinkler, quiet];
export const SCENE = Object.fromEntries(SCENES.map((s) => [s.id, s]));

/** Default roles for a scene from a seed (the user can change them). */
export function defaultRoles(scene, cast, seed) {
  const R = rng((seed ^ 0x5eed ^ hashSeed(scene.id)) >>> 0);
  const real = cast.map((c, i) => (c.cartoon ? -1 : i)).filter((i) => i >= 0);
  const pool = R.shuffle(real.length ? real : cast.map((_, i) => i));
  const all = R.shuffle(cast.map((_, i) => i));
  const roles = {};
  scene.roles.forEach((r, k) => { roles[r.key] = pool[k] ?? all.find((i) => !Object.values(roles).includes(i)); });
  return roles;
}
