// moves.js — the dance library: Steal My Move's 30 authored moves (CopycatParty/Party/SoloLadder.swift, keyframes copied
// verbatim) and the rig that turns them into joints (CopycatParty/Motion/SyntheticDance.swift: Rig, mix, skeleton, ss).
// Joints use the iOS contract (CopycatParty/Party/BodyRig.swift): body units, origin = the hips, 1.0 = neck to hip,
// x right, y down. Plus a few gag poses for the stories, written in the same keyframe language.
import { JOINTS, BODY_REST } from './livebody.js';

// ---- SyntheticDance: the skeleton ----
const shoulderHalf = 0.36, shoulderDrop = 0.05, hipHalf = 0.23;
const upperArm = 0.53, forearm = 0.47, thigh = 0.85, shin = 0.80, neckToNose = 0.47;
export const RIG_FLOOR = 1.65;

export function Rig(o = {}) {
  return { rootX: 0, rootY: 0, lean: 0, yaw: 0, fold: 0, headTilt: 0, shrug: 0, lArm: 0.14, lFore: 0.34, rArm: 0.14, rFore: 0.34,
    feetLift: 0, lFootLift: 0, rFootLift: 0, lFootOut: 0, rFootOut: 0, ...o };
}
const RIG_KEYS = Object.keys(Rig());
export function mixRig(a, b, f) { const r = {}; for (const k of RIG_KEYS) r[k] = a[k] + (b[k] - a[k]) * f; return r; }
export const ss = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };
export const bump = (x) => (x <= 0 || x >= 1 ? 0 : Math.sin(Math.PI * x) ** 2);

/** Rig → the 14 joints in body units around the standing hips (SyntheticDance.skeleton). */
export function skeleton(r) {
  const cy = Math.cos(r.yaw);
  const up = [Math.sin(r.lean), -Math.cos(r.lean)], right = [Math.cos(r.lean), Math.sin(r.lean)];
  const hip = [r.rootX, r.rootY];
  const torso = 1.0 - 0.15 * r.fold;
  const neck = [hip[0] + up[0] * torso, hip[1] + up[1] * torso];
  const hu = [Math.sin(r.lean + r.headTilt), -Math.cos(r.lean + r.headTilt)];
  const hl = neckToNose * (1 - 0.1 * r.fold);
  const out = { neck: { x: neck[0], y: neck[1] }, head: { x: neck[0] + hu[0] * hl, y: neck[1] + hu[1] * hl } };
  const arm = (side, a, b, s, e, w) => {
    const sh = [neck[0] + right[0] * (side * shoulderHalf * cy) - up[0] * (shoulderDrop - r.shrug), neck[1] + right[1] * (side * shoulderHalf * cy) - up[1] * (shoulderDrop - r.shrug)];
    const el = [sh[0] + right[0] * (side * Math.sin(a) * cy * upperArm) - up[0] * (Math.cos(a) * upperArm), sh[1] + right[1] * (side * Math.sin(a) * cy * upperArm) - up[1] * (Math.cos(a) * upperArm)];
    const wr = [el[0] + right[0] * (side * Math.sin(b) * cy * forearm) - up[0] * (Math.cos(b) * forearm), el[1] + right[1] * (side * Math.sin(b) * cy * forearm) - up[1] * (Math.cos(b) * forearm)];
    out[s] = { x: sh[0], y: sh[1] }; out[e] = { x: el[0], y: el[1] }; out[w] = { x: wr[0], y: wr[1] };
  };
  arm(-1, r.lArm, r.lFore, 'lShoulder', 'lElbow', 'lWrist');
  arm(+1, r.rArm, r.rFore, 'rShoulder', 'rElbow', 'rWrist');
  const leg = (side, lift, kick, h, k, a) => {
    const hj = [hip[0] + side * hipHalf * cy, hip[1]];
    const an = [side * (0.25 + kick) * cy, RIG_FLOOR - r.feetLift - lift];   // kick: a side kick (this site only; 0 in the app's moves)
    const reach = Math.hypot(an[0] - hj[0], an[1] - hj[1]);
    const bend = Math.max(0, Math.min(1, 1 - reach / (thigh + shin)));
    const kn = [an[0] + (hj[0] - an[0]) * (shin / (thigh + shin)), an[1] + (hj[1] - an[1]) * (shin / (thigh + shin))];
    if (bend > 0) {
      const deep = Math.min(1, bend * 2.5);
      const bentY = an[1] - shin * (1 - 0.12 * deep);
      kn[1] += (bentY - kn[1]) * Math.min(1, bend * 6);
      kn[0] += side * 0.22 * deep * cy;
    }
    kn[1] = Math.max(kn[1], hj[1] + 0.05);
    out[h] = { x: hj[0], y: hj[1] }; out[k] = { x: kn[0], y: kn[1] }; out[a] = { x: an[0], y: an[1] };
  };
  leg(-1, r.lFootLift, r.lFootOut, 'lHip', 'lKnee', 'lAnkle');
  leg(+1, r.rFootLift, r.rFootOut, 'rHip', 'rKnee', 'rAnkle');
  return out;
}

/** The cartoon's legs are shorter than a real person's (BodyRig.rest stands at 1.15, the rig at 1.65): scale each leg
 *  about its hip so a foot on the floor lands on the cartoon's floor and a lifted foot stays lifted. */
export const CARTOON_FLOOR = 1.19;
export function cartoonLegs(j, floor = RIG_FLOOR) {
  const out = { ...j };
  for (const [h, k, a] of [['lHip', 'lKnee', 'lAnkle'], ['rHip', 'rKnee', 'rAnkle']]) {
    const hip = j[h]; if (!hip) continue;
    const s = (CARTOON_FLOOR - hip.y) / Math.max(0.3, floor - hip.y);
    for (const n of [k, a]) if (j[n]) out[n] = { x: hip.x + (j[n].x - hip.x) * (0.55 + 0.45 * s), y: hip.y + (j[n].y - hip.y) * s };
  }
  return out;
}

// ---- SoloLadder: the 30 moves (keyframes verbatim from SoloLadder.swift) ----
const A = {
  down: [0.14, 0.34], up: [2.85, 3.0], out: [1.57, 1.6], goal: [1.57, 3.0], scare: [1.57, 0.15], hip: [0.75, -0.6], vee: [2.25, 2.3],
  low: [0.95, 0.9], chest: [0.6, 3.9], roof: [2.3, 3.1], across: [-0.45, -0.7], point: [2.45, 2.5], head: [2.1, 4.4], flex: [1.57, 3.7],
  wing: [1.15, -1.98], wingUp: [1.75, -1.38], headR: [2.1, -1.88], pumpUp: [0.5, 2.6], pumpBack: [0.3, 0.9],
};
export const ARMS = A;
const k = (beat, l, r, o = {}) => ({ beat, l, r, lean: 0, x: 0, dip: 0, tilt: 0, lf: 0, rf: 0, lo: 0, ro: 0, yaw: 0, ease: 0.75, ...o });
const M = (id, name, tier, keys, jumps = []) => ({ id, name, tier, keys, jumps, beats: 8 });

export const MOVES = [
  M('touchdown', 'Touchdown', 1, [k(1, A.up, A.up), k(3, A.down, A.down), k(5, A.up, A.up), k(7, A.down, A.down)]),
  M('cheer', 'The Cheer', 1, [k(1, A.hip, A.hip), k(3, A.vee, A.vee), k(5, A.hip, A.hip), k(7, A.vee, A.vee)]),
  M('airplane', 'Airplane', 1, [k(1, A.out, A.out, { lean: -0.25 }), k(3, A.out, A.out, { lean: 0.25 }), k(5, A.out, A.out, { lean: -0.25 }), k(7, A.out, A.out, { lean: 0.25 })]),
  M('hipshaker', 'Hip Shaker', 1, [k(1, A.hip, A.hip, { lean: 0.1, x: -0.26 }), k(3, A.hip, A.hip, { lean: -0.1, x: 0.26, ease: 1 }),
    k(5, A.hip, A.hip, { lean: 0.1, x: -0.26, ease: 1 }), k(7, A.hip, A.hip, { lean: -0.1, x: 0.26, ease: 1 })]),
  M('musclebeach', 'Muscle Beach', 1, [k(1, A.flex, A.flex), k(3, A.out, A.out), k(5, A.flex, A.flex, { dip: 0.18 }), k(7, A.vee, A.vee)]),
  M('raisetheroof', 'Raise the Roof', 2, [k(1, A.roof, A.roof, { ease: 0.6 }), k(2, A.goal, A.goal, { ease: 0.6 }), k(3, A.roof, A.roof, { ease: 0.6 }), k(4, A.goal, A.goal, { ease: 0.6 }),
    k(5, A.roof, A.roof, { ease: 0.6 }), k(6, A.goal, A.goal, { ease: 0.6 }), k(7, A.roof, A.roof, { ease: 0.6 })]),
  M('discopoint', 'Disco Point', 2, [k(1, A.hip, A.point, { lean: 0.15, x: 0.15 }), k(3, A.hip, A.across, { lean: -0.15, x: -0.15 }),
    k(5, A.hip, A.point, { lean: 0.15, x: 0.15 }), k(7, A.hip, A.across, { lean: -0.15, x: -0.15 })]),
  M('pharaoh', 'Walk Like a Pharaoh', 2, [k(1, A.goal, A.scare, { tilt: 0.15 }), k(3, A.scare, A.goal, { tilt: -0.15 }), k(5, A.goal, A.scare, { tilt: 0.15 }), k(7, A.scare, A.goal, { tilt: -0.15 })]),
  M('sprinkler', 'The Sprinkler', 2, [k(1, A.head, [1.57, 1.6], { ease: 0.9 }), k(2, A.head, [1.2, 1.2], { lean: 0.05, ease: 0.5 }), k(3, A.head, [0.85, 0.85], { lean: 0.1, ease: 0.5 }),
    k(4, A.head, [0.5, 0.5], { lean: 0.15, ease: 0.5 }), k(5, A.head, [1.57, 1.6], { ease: 0.75 }), k(6, A.head, [1.95, 1.95], { lean: -0.1, ease: 0.5 }),
    k(7, A.head, [1.57, 1.6], { ease: 0.5 })]),
  M('trafficcop', 'Traffic Cop', 2, [k(1, A.up, A.out), k(3, A.out, A.up), k(5, A.up, A.out), k(7, A.out, A.up)]),
  M('twist', 'The Twist', 3, [k(1, [0.7, 1.6], [0.3, 2.1], { lean: -0.12, x: 0.2, dip: 0.06 }), k(2, [0.3, 2.1], [0.7, 1.6], { lean: 0.12, x: -0.2, dip: 0.14 }),
    k(3, [0.7, 1.6], [0.3, 2.1], { lean: -0.12, x: 0.2, dip: 0.22 }), k(4, [0.3, 2.1], [0.7, 1.6], { lean: 0.12, x: -0.2, dip: 0.3 }),
    k(5, [0.7, 1.6], [0.3, 2.1], { lean: -0.12, x: 0.2, dip: 0.22 }), k(6, [0.3, 2.1], [0.7, 1.6], { lean: 0.12, x: -0.2, dip: 0.14 }),
    k(7, [0.7, 1.6], [0.3, 2.1], { lean: -0.12, x: 0.2, dip: 0.06 })]),
  M('robot', 'The Robot', 3, [k(1, A.scare, A.scare, { ease: 0.5 }), k(2, A.goal, A.scare, { ease: 0.5 }), k(3, A.goal, A.goal, { ease: 0.5 }), k(4, A.scare, A.goal, { ease: 0.5 }),
    k(5, A.scare, A.scare, { tilt: 0.2, ease: 0.5 }), k(6, A.out, A.scare, { lean: 0.15, ease: 0.5 }), k(7, A.out, A.out, { ease: 0.5 })]),
  M('chicken', 'Funky Chicken', 3, [k(1, A.wingUp, A.wingUp, { ease: 0.5 }), k(2, A.wing, A.wing, { ease: 0.5 }), k(3, A.wingUp, A.wingUp, { ease: 0.5 }), k(4, A.wing, A.wing, { ease: 0.5 }),
    k(5, A.wingUp, A.wingUp, { dip: 0.1, ease: 0.5 }), k(6, A.wing, A.wing, { dip: 0.2, ease: 0.5 }), k(7, A.wingUp, A.wingUp, { dip: 0.28, ease: 0.5 })]),
  M('mower', 'Start the Mower', 3, [k(1, A.hip, A.across, { lean: -0.2, dip: 0.2 }), k(2, A.hip, [1.3, -2.08], { lean: 0.12 }), k(3, A.hip, A.across, { lean: -0.2, dip: 0.2 }),
    k(4, A.hip, [1.3, -2.08], { lean: 0.12 }), k(5, A.hip, A.across, { lean: -0.2, dip: 0.2 }), k(6, A.hip, [1.3, -2.08], { lean: 0.12 }), k(7, A.low, A.low, { dip: 0.1 })]),
  M('shoppingcart', 'The Shopping Cart', 3, [k(1, A.chest, A.point), k(2, A.chest, A.chest, { dip: 0.08 }), k(3, A.point, A.chest), k(4, A.chest, A.chest, { dip: 0.08 }),
    k(5, A.chest, A.up), k(6, A.chest, A.chest, { dip: 0.08 }), k(7, A.up, A.chest)]),
  M('dab', 'Dab City', 4, [k(1, [2.3, 2.3], [-1.9, -2.2], { lean: -0.2, tilt: -0.3 }), k(2, A.hip, A.hip), k(3, [-1.9, -2.2], [2.3, 2.3], { lean: 0.2, tilt: 0.3 }),
    k(4, A.hip, A.hip), k(5, [2.3, 2.3], [-1.9, -2.2], { lean: -0.2, tilt: -0.3 }), k(6, A.hip, A.hip, { dip: 0.12 }), k(7, [-1.9, -2.2], [2.3, 2.3], { lean: 0.2, tilt: 0.3 })]),
  M('spell', 'Spell It Out', 4, [k(1, A.vee, A.vee), k(2, A.vee, A.vee, { dip: 0.14, ease: 0.5 }), k(3, [2.4, 4.6], [2.4, 4.6]), k(4, [2.4, 4.6], [2.4, 4.6], { dip: 0.14, ease: 0.5 }),
    k(5, [2.75, 3.9], [-0.4, 5.28], { lean: -0.2 }), k(6, [2.75, 3.9], [-0.4, 5.28], { lean: -0.2, dip: 0.14, ease: 0.5 }), k(7, [2.95, 3.45], [2.95, 3.45], { ease: 1 })]),
  M('swim', 'The Swim', 4, [k(1, A.up, [0.5, 0.6]), k(2, [0.5, 0.6], A.up), k(3, A.up, [0.5, 0.6]), k(4, [0.5, 0.6], A.up),
    k(5, [0.5, 3.6], A.up, { dip: 0.1 }), k(6, [0.5, 3.6], [2.6, 3.4], { dip: 0.22, tilt: 0.15 }), k(7, [0.5, 3.6], [2.85, 2.7], { dip: 0.32, tilt: -0.15 })]),
  M('stepclap', 'Step and Clap', 4, [k(1, A.out, A.out, { x: -0.28 }), k(2, A.chest, A.chest), k(3, A.out, A.out, { x: 0.28 }), k(4, A.chest, A.chest),
    k(5, A.up, A.up, { x: -0.28 }), k(6, A.chest, A.chest), k(7, A.up, A.up, { x: 0.28 })]),
  M('pinwheel', 'The Pinwheel', 4, [k(1, A.up, A.down, { lean: -0.08 }), k(2, A.out, A.out, { lean: 0.2 }), k(3, A.down, A.up, { lean: 0.08 }), k(4, A.out, A.out, { lean: -0.2 }),
    k(5, A.up, A.down, { lean: -0.08 }), k(6, A.out, A.out, { lean: 0.2 }), k(7, A.down, A.up, { lean: 0.08 })]),
  M('runningman', 'Running Man', 5, [k(1, A.pumpBack, A.pumpUp, { dip: 0.05, lf: 0.32, ease: 0.6 }), k(2, A.pumpUp, A.pumpBack, { dip: 0.05, rf: 0.32, ease: 0.6 }),
    k(3, A.pumpBack, A.pumpUp, { dip: 0.05, lf: 0.32, ease: 0.6 }), k(4, A.pumpUp, A.pumpBack, { dip: 0.05, rf: 0.32, ease: 0.6 }),
    k(5, A.pumpBack, A.pumpUp, { dip: 0.05, lf: 0.32, ease: 0.6 }), k(6, A.pumpUp, A.pumpBack, { dip: 0.05, rf: 0.32, ease: 0.6 }),
    k(7, A.pumpBack, A.pumpUp, { dip: 0.05, lf: 0.32, ease: 0.6 })]),
  M('jackattack', 'Jack Attack', 5, [k(1, A.up, A.up), k(2, A.down, A.down), k(3, A.up, A.up), k(4, A.down, A.down), k(5, A.up, A.up), k(6, A.down, A.down), k(7, A.vee, A.vee)],
    [0.55, 1.55, 2.55, 3.55, 4.55, 5.55]),
  M('bigswing', 'The Big Swing', 5, [k(1, [1.7, 1.9], [-1.3, -1.6], { lean: -0.15, x: 0.2, tilt: -0.2 }), k(2, [-1.3, -1.6], [1.7, 1.9], { lean: 0.15, x: -0.2, tilt: 0.2, ease: 0.9 }),
    k(3, [1.7, 1.9], [-1.3, -1.6], { lean: -0.15, x: 0.2, tilt: -0.2, ease: 0.9 }), k(4, [-1.3, -1.6], [1.7, 1.9], { lean: 0.15, x: -0.2, tilt: 0.2, ease: 0.9 }),
    k(5, A.low, A.low, { dip: 0.2 }), k(6, [1.7, 1.9], [-1.3, -1.6], { lean: -0.15, x: 0.2, tilt: -0.2 }), k(7, [-1.3, -1.6], [1.7, 1.9], { lean: 0.15, x: -0.2, tilt: 0.2, ease: 0.9 })]),
  M('strikeapose', 'Strike a Pose', 5, [k(1, A.head, A.hip, { lean: 0.1, tilt: 0.2, ease: 0.9 }), k(2, [2.4, 4.4], [0.9, -2.68], { ease: 0.5 }), k(3, A.out, A.headR, { lean: -0.15, ease: 0.5 }),
    k(4, A.across, [2.85, -3.28], { x: 0.15, ease: 0.6 }), k(5, [1.57, -2.58], A.hip, { dip: 0.15, ease: 0.6 }), k(6, [2.25, -3.98], A.vee, { tilt: -0.2, ease: 0.5 }),
    k(7, A.hip, A.point, { lean: 0.2, ease: 0.6 })]),
  M('wave', 'Electric Wave', 5, [k(1, [1.57, 2.4], A.out, { lean: -0.08, ease: 1 }), k(2, [2.0, 1.2], A.out, { ease: 1 }), k(3, A.out, A.out, { lean: 0.1, x: 0.1, tilt: -0.25, ease: 1 }),
    k(4, A.out, [2.0, 1.2], { ease: 1 }), k(5, A.out, [1.57, 2.4], { lean: 0.08, ease: 1 }), k(6, A.out, [2.0, 1.2], { ease: 1 }),
    k(7, A.out, A.out, { tilt: 0.25, ease: 1 })]),
  M('monstermash', 'Monster Mash', 6, [k(1, [1.3, 2.6], [-1.1, 3.78], { lean: -0.2, x: -0.2, tilt: -0.25 }), k(2, [-1.1, 3.78], [1.3, 2.6], { lean: 0.2, x: 0.2, tilt: 0.25, ease: 0.9 }),
    k(3, [1.3, 2.6], [-1.1, 3.78], { lean: -0.2, x: -0.2, dip: 0.15, tilt: -0.25, ease: 0.9 }), k(4, [-1.1, 3.78], [1.3, 2.6], { lean: 0.2, x: 0.2, dip: 0.15, tilt: 0.25, ease: 0.9 }),
    k(5, [1.4, 3.3], [1.4, 3.3]), k(6, [1.3, 2.6], [-1.1, 3.78], { lean: -0.2, x: -0.2, tilt: -0.25, lf: 0.25 }),
    k(7, [-1.1, 3.78], [1.3, 2.6], { lean: 0.2, x: 0.2, tilt: 0.25, rf: 0.25, ease: 0.9 })]),
  M('popstar', 'Pop Star', 6, [k(1, A.hip, A.point, { lean: 0.1 }), k(2, A.chest, A.chest, { dip: 0.25 }), k(3, A.vee, A.vee), k(4, A.point, A.hip, { lean: -0.2 }),
    k(5, A.head, A.headR, { x: 0.2, dip: 0.12 }), k(6, A.head, A.headR, { x: -0.2, dip: 0.12 }), k(7, A.up, [2.85, -3.28])], [0.5, 2.5, 6.5]),
  M('meltdown', 'Robot Meltdown', 6, [k(1, A.goal, A.scare, { lean: 0.15, ease: 0.5 }), k(2, A.scare, A.goal, { lean: -0.15, tilt: 0.2, ease: 0.5 }), k(3, A.out, A.goal, { dip: 0.15, ease: 0.5 }),
    k(4, A.scare, A.out, { dip: 0.15, tilt: -0.2, ease: 0.5 }), k(5, A.flex, A.scare, { lean: 0.2, lf: 0.2, ease: 0.6 }),
    k(6, A.scare, A.flex, { lean: -0.2, rf: 0.2, ease: 0.6 }), k(7, A.down, A.down, { dip: 0.3, tilt: 0.3, ease: 0.6 })]),
  M('inferno', 'Disco Inferno', 6, [k(1, A.hip, A.point, { lean: 0.15, x: 0.2 }), k(2, A.hip, A.across, { lean: -0.15, x: -0.2, dip: 0.1 }), k(3, A.point, A.hip, { lean: -0.15, x: -0.2 }),
    k(4, A.across, A.hip, { lean: 0.15, x: 0.2, dip: 0.1 }), k(5, A.chest, A.chest, { dip: 0.2 }), k(6, A.vee, A.vee),
    k(7, A.across, A.point, { lean: 0.2, lf: 0.2 })], [5.5]),
  M('bigfinish', 'The Big Finish', 6, [k(1, A.out, A.out, { x: -0.25, lf: 0.2 }), k(2, A.chest, A.chest, { dip: 0.25 }), k(3, A.up, A.up), k(4, A.head, A.out, { lean: 0.2, x: 0.2 }),
    k(5, A.out, A.head, { lean: -0.2, x: -0.2 }), k(6, [-0.3, -0.9], [-0.3, 5.38], { dip: 0.3 }), k(7, A.vee, A.vee, { tilt: 0.15 })], [2.5, 6.5]),
];

// ---- Party moves: this site only (not in the app). Big, silly, full body: kicks, spins, jumps, circles, drop-it-low. ----
const B = (id, name, keys, jumps = []) => ({ ...M(id, name, 9, keys, jumps), party: true });
export const PARTY_MOVES = [
  B('highkick', 'The High Kick', [k(1, A.vee, A.vee, { lf: 0.75, lo: 0.55, lean: 0.22, ease: 0.4 }), k(2, A.hip, A.hip, { dip: 0.12, ease: 0.4 }),
    k(3, A.vee, A.vee, { rf: 0.75, ro: 0.55, lean: -0.22, ease: 0.4 }), k(4, A.hip, A.hip, { dip: 0.12, ease: 0.4 }),
    k(5, A.out, A.out, { lf: 0.75, lo: 0.55, lean: 0.22, ease: 0.4 }), k(6, A.hip, A.hip, { dip: 0.12, ease: 0.4 }),
    k(7, A.out, A.out, { rf: 0.75, ro: 0.55, lean: -0.22, ease: 0.4 })]),
  B('spin', 'The Spin', [k(1, A.out, A.out, { dip: 0.1, ease: 0.5 }), k(2.5, A.up, A.up, { yaw: Math.PI * 2, ease: 1.4 }), k(3.5, A.vee, A.vee, { dip: 0.18, ease: 0.5 }),
    k(5, A.out, A.out, { dip: 0.1, ease: 0.6 }), k(6.5, A.up, A.up, { yaw: -Math.PI * 2, ease: 1.4 }), k(7.5, A.vee, A.vee, { dip: 0.18, ease: 0.5 })], [2.5, 6.5]),
  B('starjump', 'Star Jumps', [k(1, A.up, A.up, { lo: 0.45, ro: 0.45, ease: 0.35 }), k(2, A.down, A.down, { dip: 0.2, ease: 0.35 }), k(3, A.up, A.up, { lo: 0.45, ro: 0.45, ease: 0.35 }),
    k(4, A.down, A.down, { dip: 0.2, ease: 0.35 }), k(5, A.up, A.up, { lo: 0.45, ro: 0.45, ease: 0.35 }), k(6, A.down, A.down, { dip: 0.2, ease: 0.35 }),
    k(7, A.vee, A.vee, { lo: 0.45, ro: 0.45, ease: 0.35 })], [1, 3, 5, 7]),
  B('windmill', 'Arm Circles', [k(1, A.up, A.down, { lean: 0.12, ease: 0.5 }), k(1.5, A.out, A.out, { ease: 0.5 }), k(2, A.down, A.up, { lean: -0.12, ease: 0.5 }), k(2.5, A.out, A.out, { ease: 0.5 }),
    k(3, A.up, A.down, { lean: 0.12, ease: 0.5 }), k(3.5, A.out, A.out, { ease: 0.5 }), k(4, A.down, A.up, { lean: -0.12, ease: 0.5 }), k(4.5, A.out, A.out, { ease: 0.5 }),
    k(5, A.up, A.down, { lean: 0.12, ease: 0.5 }), k(5.5, A.out, A.out, { ease: 0.5 }), k(6, A.down, A.up, { lean: -0.12, ease: 0.5 }), k(6.5, A.out, A.out, { ease: 0.5 }),
    k(7, A.vee, A.vee, { ease: 0.5 })]),
  B('droplow', 'Drop It Low', [k(1, A.hip, A.hip, { x: -0.2, lean: 0.15 }), k(2, A.low, A.low, { dip: 0.45, x: 0.15, lean: -0.2 }), k(3, A.chest, A.chest, { dip: 0.55, x: -0.15, lean: 0.25 }),
    k(4, A.low, A.low, { dip: 0.45, x: 0.15, lean: -0.25 }), k(5, A.vee, A.vee, { dip: 0.1 }), k(6, A.hip, A.hip, { dip: 0.5, x: -0.25, lean: 0.3 }),
    k(7, A.up, A.up, { ease: 0.5 })], [7]),
  B('hipswing', 'Hip Swing', [k(1, A.hip, A.point, { x: -0.34, lean: 0.22, ease: 0.5 }), k(2, A.point, A.hip, { x: 0.34, lean: -0.22, ease: 0.5 }), k(3, A.hip, A.point, { x: -0.34, lean: 0.22, ease: 0.5 }),
    k(4, A.point, A.hip, { x: 0.34, lean: -0.22, ease: 0.5 }), k(5, A.head, A.hip, { x: -0.34, lean: 0.22, dip: 0.15, ease: 0.5 }), k(6, A.hip, A.headR, { x: 0.34, lean: -0.22, dip: 0.15, ease: 0.5 }),
    k(7, A.vee, A.vee, { ease: 0.5 })]),
  B('worm', 'The Floor Wave', [k(1, A.low, A.low, { dip: 0.55, lean: 0.35, ease: 0.5 }), k(2, A.out, A.out, { dip: 0.45, lean: -0.35, ease: 0.5 }), k(3, A.low, A.low, { dip: 0.6, lean: 0.4, ease: 0.5 }),
    k(4, A.out, A.out, { dip: 0.45, lean: -0.4, ease: 0.5 }), k(5, A.chest, A.chest, { dip: 0.6, lean: 0.3, ease: 0.5 }), k(6, A.vee, A.vee, { dip: 0.2, ease: 0.6 }),
    k(7, A.up, A.up, { ease: 0.5 })], [7]),
];
const PARTY = Object.fromEntries(PARTY_MOVES.map((m) => [m.id, m]));
export const MOVE = { ...Object.fromEntries(MOVES.map((m) => [m.id, m])), ...PARTY };

/**
 * Party size (this site only): the same pose, bigger and sillier. Arm swings travel further (the elbow's bend kept),
 * leans, hip shifts, kicks and jumps grow; every beat adds a bounce, the hips sway, and the big head follows the body a
 * little late (bobblehead). `amt` 0 = the app's move as authored, 1 = party.
 */
export function partyRig(r, beat, seed = 0, amt = 1) {
  const o = { ...r };
  const arm = (a, f) => {
    const na = Math.max(-1.2, Math.min(3.05, 0.14 + (a - 0.14) * (1 + 0.32 * amt)));
    return [na, na + (f - a) * (1 + 0.1 * amt)];
  };
  [o.lArm, o.lFore] = arm(r.lArm, r.lFore);
  [o.rArm, o.rFore] = arm(r.rArm, r.rFore);
  const k2 = 1 + 0.7 * amt;
  o.lean = r.lean * k2; o.rootX = r.rootX * k2; o.lFootLift = r.lFootLift * k2; o.rFootLift = r.rFootLift * k2;
  o.lFootOut = r.lFootOut * (1 + 0.4 * amt); o.rFootOut = r.rFootOut * (1 + 0.4 * amt);
  o.feetLift = r.feetLift * (1 + 0.9 * amt); o.rootY = r.rootY * (1 + 0.5 * amt) - (r.feetLift * 0.9 * amt);
  const ph = Math.PI * beat;
  const bounce = 1 - Math.abs(Math.sin(ph));                       // 1 on the beat
  o.rootY += 0.11 * amt * bounce * bounce; o.fold += 0.06 * amt * bounce;
  o.rootX += 0.11 * amt * Math.sin(ph / 2 + seed);                  // hip sway, two beats each way
  o.lean -= 0.07 * amt * Math.sin(ph / 2 + seed);
  o.headTilt = r.headTilt * k2 + 0.17 * amt * Math.sin(ph / 2 + seed - 1.0) + 0.06 * amt * Math.sin(ph * 2 + seed);
  return o;
}


const jumpHeight = 0.16, jumpHalfBeats = 0.42;

/** The move's rig `u` beats after its start, laid over `base` (SoloLadder.rig). `size` under 1 = only hinted at. */
export function ladderRig(m, u, base = Rig(), size = 1) {
  const end = m.beats;
  if (!(u > 0 && u < end + 0.5)) return base;
  const pose = (kk) => {
    const r = { ...base };
    r.lArm = kk.l[0]; r.lFore = kk.l[1]; r.rArm = kk.r[0]; r.rFore = kk.r[1];
    r.lean += kk.lean; r.rootX += kk.x; r.rootY += kk.dip; r.headTilt += kk.tilt;
    r.lFootLift = kk.lf; r.rFootLift = kk.rf; r.lFootOut = kk.lo; r.rFootOut = kk.ro; r.yaw = kk.yaw;
    if (kk.dip > 0.12) r.fold = kk.dip;
    return r;
  };
  let from = base, fromBeat = 0, r = null;
  for (const kk of m.keys) {
    if (u >= kk.beat) { from = pose(kk); fromBeat = kk.beat; continue; }
    const travel = Math.max(0.05, Math.min(kk.ease, kk.beat - fromBeat));
    r = mixRig(from, pose(kk), ss((u - (kk.beat - travel)) / travel));
    break;
  }
  let out = r ?? (() => { const travel = Math.max(0.05, Math.min(0.8, end - fromBeat)); return mixRig(from, base, ss((u - (end - travel)) / travel)); })();
  for (const j of m.jumps) {
    const d = (u - j) / jumpHalfBeats;
    if (Math.abs(d) < 1) { out = { ...out, feetLift: out.feetLift + jumpHeight * (1 - d * d), rootY: out.rootY - jumpHeight * (1 - d * d) }; }
  }
  return size === 1 ? out : mixRig(base, out, size);
}

/** A body that is alive even when it does nothing (SyntheticDance.alive), seeded. */
export function alive(seed, amount = 1) {
  let s = seed >>> 0;
  const R = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const W = (hz) => {
    const f0 = hz * (0.85 + 0.3 * R()), f1 = hz * 1.93 * (0.9 + 0.2 * R()), f2 = hz * 3.17 * (0.9 + 0.2 * R());
    const p0 = R() * 2 * Math.PI, p1 = R() * 2 * Math.PI, p2 = R() * 2 * Math.PI;
    return (t) => (Math.sin(2 * Math.PI * f0 * t + p0) + 0.5 * Math.sin(2 * Math.PI * f1 * t + p1) + 0.25 * Math.sin(2 * Math.PI * f2 * t + p2)) / 1.75;
  };
  const sway = W(0.28), bob = W(0.5), ln = W(0.24), hd = W(0.35), la = W(0.45), lf = W(0.6), ra = W(0.41), rf = W(0.66);
  return (t) => {
    const r = Rig();
    r.rootX = 0.07 * amount * sway(t);
    r.rootY = 0.012 * amount * bob(t);
    r.lean = 0.035 * amount * ln(t) - 0.3 * r.rootX;
    r.headTilt = 0.10 * amount * hd(t);
    r.lArm = 0.14 + 0.09 * amount * la(t); r.lFore = r.lArm + 0.2 + 0.12 * amount * lf(t);
    r.rArm = 0.14 + 0.09 * amount * ra(t); r.rFore = r.rArm + 0.2 + 0.12 * amount * rf(t);
    return r;
  };
}

/** On-the-beat groove for a dancer who is "just dancing" between moves: bounce, sway, arms pumping a little. */
export function groove(beat, seed = 0, amp = 1) {
  const ph = beat * Math.PI, sw = Math.sin(beat * Math.PI / 2 + seed);
  const bounce = Math.abs(Math.sin(ph)) * 0.07 * amp;
  return Rig({ rootX: sw * 0.08 * amp, rootY: bounce, lean: -sw * 0.06 * amp, headTilt: Math.sin(beat * Math.PI / 2 + seed + 0.6) * 0.12 * amp,
    lArm: 0.5 + 0.25 * amp * Math.max(0, Math.sin(ph + seed)), lFore: 2.0 + 0.4 * Math.sin(ph + seed), rArm: 0.5 + 0.25 * amp * Math.max(0, -Math.sin(ph + seed)), rFore: 2.0 - 0.4 * Math.sin(ph + seed),
    fold: bounce * 0.5 });
}

/** Rig → joints with cartoon legs. */
export function rigJoints(r) { return cartoonLegs(skeleton(r)); }

export function lerpJoints(a, b, f) {
  const o = {};
  for (const n of JOINTS) { const p = a[n] ?? BODY_REST[n], q = b[n] ?? BODY_REST[n]; o[n] = { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f }; }
  return o;
}
export function mirrorJoints(j) {
  const o = {};
  for (const n of JOINTS) { const p = j[n]; if (!p) continue; const m = n[0] === 'l' ? 'r' + n.slice(1) : n[0] === 'r' ? 'l' + n.slice(1) : n; o[m] = { x: -p.x, y: p.y }; }
  return o;
}

// ---- A recorded move (MoveClip from MoveRecorder) played on the beat ----
/** The clip's pose at `phase` (0 = start, 1 = end = start again): MoveClip.pose(at:) with linear interpolation. */
export function clipPose(clip, phase) {
  const f = clip.frames;
  if (!f.length) return {};
  const t = (phase - Math.floor(phase)) * clip.duration;
  if (t <= f[0].t) return f[0].joints;
  const last = f[f.length - 1];
  if (t >= last.t) return last.joints;
  let lo = 0, hi = f.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (f[m].t <= t) lo = m; else hi = m; }
  const a = f[lo], b = f[hi], w = (t - a.t) / Math.max(1e-9, b.t - a.t);
  const o = {};
  for (const n of Object.keys(a.joints)) { const p = a.joints[n], q = b.joints[n] ?? p; o[n] = { x: p.x + (q.x - p.x) * w, y: p.y + (q.y - p.y) * w }; }
  return o;
}

/** A recorded clip as a "move": `beats` beats long, joints with cartoon legs, missing joints from the rest pose. */
export function clipMove(clip, beats = 8) {
  // the clip's floor: where its feet usually are (legs out of frame = the rest pose's)
  const ys = clip.frames.flatMap((f) => [f.joints.lAnkle?.y, f.joints.rAnkle?.y]).filter((v) => v != null).sort((a, b) => a - b);
  const floor = ys.length ? ys[Math.floor(ys.length * 0.6)] : null;
  const amp = 1.45, mean = {};
  for (const n of JOINTS) {
    let x = 0, y = 0, c = 0;
    for (const f of clip.frames) { const p = f.joints[n]; if (p) { x += p.x; y += p.y; c++; } }
    if (c) mean[n] = { x: x / c, y: y / c };
  }
  return {
    id: 'yours', name: 'Your Move', beats, clip,
    joints(u) {
      const raw = clipPose(clip, u / beats);
      const j = {};
      // party size: each joint's travel around its own average place (relative to the hips) grows by `amp`, so a
      // shy real move reads big on a cartoon
      for (const n of JOINTS) { const p = raw[n]; const c = mean[n]; j[n] = p ? (c ? { x: c.x + (p.x - c.x) * amp, y: c.y + (p.y - c.y) * amp } : p) : BODY_REST[n]; }
      return floor ? cartoonLegs(j, Math.max(0.9, floor)) : j;
    },
  };
}

/** Joints for any move at beat `u` inside it (ladder moves through the rig, recorded ones from the clip). */
export function moveJoints(m, u, base = Rig()) {
  if (m.joints) return m.joints(u);
  return rigJoints(ladderRig(m, u, base));
}
