// The Fox: sleek orange cartoon fox, white tail tip + chest, amber eyes. Faces +z, ~0.55 m at shoulder, 1.2 m long.
import * as THREE from 'three';
import { furMat, stdMat, ell, cone, pivot, eye } from './kit.js';
import { clamp, damp } from '../util.js';

export function buildFox() {
  const root = new THREE.Group(); root.name = 'Fox';
  const orange = furMat(0xe8661a), white = furMat(0xfff4e6), dark = furMat(0x2b1a12);
  const body = pivot(root, 0, 0.5, 0); // hips-to-shoulder rig root (crouch/pitch)
  ell(orange, 0.24, 0.23, 0.5, 0, 0, 0, body);               // torso
  ell(orange, 0.26, 0.24, 0.26, 0, 0.0, 0.3, body);          // chest/shoulder mass
  ell(white, 0.17, 0.17, 0.2, 0, -0.07, 0.42, body);         // white chest
  ell(orange, 0.23, 0.22, 0.24, 0, 0, -0.32, body);          // haunch
  // head
  const neck = pivot(body, 0, 0.1, 0.5);
  const head = pivot(neck, 0, 0.1, 0.12);
  ell(orange, 0.23, 0.2, 0.22, 0, 0, 0, head);
  ell(white, 0.2, 0.1, 0.18, 0, -0.1, 0.06, head);           // cheeks
  const snout = ell(orange, 0.1, 0.085, 0.22, 0, -0.04, 0.24, head);
  ell(white, 0.085, 0.05, 0.16, 0, -0.1, 0.25, head);
  ell(dark, 0.04, 0.035, 0.035, 0, -0.005, 0.45, head);      // nose
  const ears = [];
  for (const s of [-1, 1]) {
    const ep = pivot(head, s * 0.13, 0.16, -0.04); ep.rotation.z = -s * 0.2;
    cone(orange, 0.1, 0.3, 0, 0.13, 0, ep); cone(dark, 0.065, 0.2, 0, 0.12, 0.03, ep);
    ears.push(ep);
    const e = eye(head, s * 0.11, 0.05, 0.17, 0.065, 0xffa000, 0.7); e.rotation.y = s * 0.28; e.userData.s = s;
    // angry brow wedge
    const brow = ell(orange, 0.075, 0.025, 0.05, s * 0.115, 0.125, 0.19, head); brow.rotation.z = s * -0.35;
  }
  // legs
  const legs = [];
  for (const [lx, lz] of [[-0.14, 0.34], [0.14, 0.34], [-0.14, -0.34], [0.14, -0.34]]) {
    const hip = pivot(body, lx, -0.08, lz);
    ell(orange, 0.07, 0.2, 0.075, 0, -0.17, 0, hip);
    ell(dark, 0.07, 0.07, 0.1, 0, -0.38, 0.03, hip);
    legs.push(hip);
  }
  // tail
  const tail = pivot(body, 0, 0.05, -0.5);
  const tl = pivot(tail, 0, 0, 0); tl.rotation.x = -0.9;
  ell(orange, 0.13, 0.13, 0.4, 0, 0, -0.32, tl);
  ell(white, 0.12, 0.12, 0.16, 0, 0, -0.66, tl);
  root.userData.rig = { body, neck, head, ears, legs, tail: tl };
  root.userData.ph = 0; root.userData.crouch = 0; root.userData.lieT = 0; root.userData.lean = 0; root.userData.stun = 0;
  root.userData.animate = animateFox;
  return root;
}

/** snap = enemy snapshot entry {state,stateT,speed,alert,stunned}; t = absolute seconds. */
export function animateFox(root, snap, t, dt) {
  const u = root.userData, r = u.rig, st = snap.state;
  const sp = snap.speed || 0;
  const gallop = st === 'hunt' || st === 'pounce';
  u.ph += dt * (2 + sp * (gallop ? 1.9 : 2.6));
  const moving = st !== 'rest' && st !== 'stunned' && sp > 0.05;
  const amp = moving ? clamp(0.25 + sp * 0.12, 0.2, gallop ? 1.0 : 0.6) : 0;
  const swing = Math.sin(u.ph) * amp;
  // gallop: front pair in phase, rear pair in phase (bound); walk: diagonal pairs
  const off = gallop ? [0, 0.35, 2.4, 2.75] : [0, Math.PI, Math.PI, 0];
  let crouchT = st === 'stalk' ? 0.5 : st === 'rest' ? 0.85 : st === 'pounce' ? 0.0 : 0.0;
  u.crouch = damp(u.crouch, crouchT, 8, dt);
  const stunT = st === 'stunned' ? 1 : 0; u.stun = damp(u.stun, stunT, 10, dt);
  for (let i = 0; i < 4; i++) {
    const l = r.legs[i];
    l.rotation.x = moving ? Math.sin(u.ph + off[i]) * amp : 0;
    if (st === 'pounce') l.rotation.x = i < 2 ? -0.9 : 0.9;           // front reach, rear push
    if (st === 'rest') l.rotation.x = (i < 2 ? -1 : 1) * 1.2 * u.crouch; // tucked
  }
  const bob = moving ? Math.abs(Math.sin(u.ph)) * 0.04 * (gallop ? 2 : 1) : 0;
  r.body.position.y = 0.5 - u.crouch * (st === 'rest' ? 0.3 : 0.18) + bob + (st === 'pounce' ? 0.12 : 0);
  const pitch = st === 'pounce' ? -0.35 : st === 'stalk' ? 0.12 : gallop ? Math.sin(u.ph) * 0.06 : 0;
  r.body.rotation.x = damp(r.body.rotation.x, pitch, 14, dt);
  r.body.rotation.z = u.stun * Math.sin(t * 14) * 0.12;
  // head: lowered when stalking, up high when roaming, alert tilt
  const hx = st === 'stalk' ? 0.35 : st === 'rest' ? 0.7 : st === 'pounce' ? -0.2 : 0.0;
  r.neck.rotation.x = damp(r.neck.rotation.x, hx - (1 - (snap.alert || 0)) * 0.0, 8, dt);
  r.head.rotation.y = st === 'roam' ? Math.sin(t * 0.8) * 0.4 : st === 'stunned' ? Math.sin(t * 9) * 0.35 : 0;
  r.head.rotation.z = u.stun * Math.sin(t * 7) * 0.4;
  const earBack = gallop || st === 'pounce' ? 1.0 : st === 'stalk' ? 0.5 : 0;
  r.ears[0].rotation.x = r.ears[1].rotation.x = damp(r.ears[0].rotation.x, -earBack * 0.9 + (st === 'roam' ? Math.sin(t * 3) * 0.05 : 0), 10, dt);
  r.tail.rotation.x = -0.9 + (gallop ? 0.7 : st === 'stalk' ? 0.8 : 0) ;
  r.tail.rotation.y = Math.sin(t * (st === 'rest' ? 1.5 : 4) + u.ph * 0.2) * (st === 'rest' ? 0.25 : 0.35);
  // lunge stretch during pounce
  const sz = st === 'pounce' ? 1.12 : 1;
  root.scale.set(1 / Math.sqrt(sz), 1 / Math.sqrt(sz), sz);
}
