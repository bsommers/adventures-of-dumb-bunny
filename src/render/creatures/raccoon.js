// Parkway Raccoon: chubby raccoon in a hi-vis vest, bandit mask, ringed tail. Faces +z, ~0.95 m tall.
import * as THREE from 'three';
import { furMat, stdMat, ell, cone, cyl, pivot, eye } from './kit.js';
import { clamp, damp } from '../util.js';

export function buildRaccoon() {
  const root = new THREE.Group(); root.name = 'ParkwayRaccoon';
  const grey = furMat(0x7d7f86), light = furMat(0xd8d6d0), dark = furMat(0x1e1f24);
  const vest = new THREE.MeshPhysicalMaterial({ color: 0xc8ff1a, roughness: 0.55, emissive: 0x4a6a00, emissiveIntensity: 0.35, sheen: 0.4 });
  const tape = new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.25, metalness: 0.4, emissive: 0x555555 });
  const body = pivot(root, 0, 0.42, 0);
  ell(grey, 0.34, 0.36, 0.3, 0, 0.12, 0, body);                    // fat belly
  ell(light, 0.22, 0.24, 0.12, 0, 0.08, 0.2, body);                // tummy
  const vm = ell(vest, 0.36, 0.3, 0.32, 0, 0.17, 0, body);         // vest wrapped around
  for (const y of [0.1, 0.27]) { const b = ell(tape, 0.375, 0.025, 0.335, 0, y, 0, body); b.castShadow = false; }
  // head
  const head = pivot(body, 0, 0.68, 0.05);
  ell(grey, 0.3, 0.26, 0.27, 0, 0, 0, head);
  ell(light, 0.2, 0.12, 0.16, 0, -0.1, 0.12, head);
  ell(light, 0.12, 0.12, 0.1, 0, 0.08, 0.21, head);                // forehead blaze
  ell(dark, 0.29, 0.085, 0.17, 0, 0.03, 0.15, head);               // bandit mask
  ell(light, 0.12, 0.09, 0.16, 0, -0.05, 0.27, head);              // muzzle
  ell(dark, 0.05, 0.04, 0.04, 0, -0.01, 0.4, head);                // nose
  const ears = [];
  for (const s of [-1, 1]) {
    const ep = pivot(head, s * 0.2, 0.2, 0); ep.rotation.z = -s * 0.3;
    ell(grey, 0.09, 0.1, 0.05, 0, 0.04, 0, ep); ell(light, 0.05, 0.06, 0.03, 0, 0.04, 0.03, ep);
    ears.push(ep);
    const e = eye(head, s * 0.115, 0.04, 0.2, 0.06, 0x3a2410, 0.6); e.rotation.y = s * 0.25;
  }
  // arms (throwing arm = right)
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = pivot(body, s * 0.36, 0.38, 0);
    ell(grey, 0.09, 0.22, 0.09, 0, -0.17, 0, sh); ell(dark, 0.1, 0.09, 0.1, 0, -0.38, 0.02, sh);
    arms.push(sh);
  }
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = pivot(body, s * 0.17, -0.1, 0.0);
    ell(grey, 0.11, 0.17, 0.11, 0, -0.1, 0, hip); ell(dark, 0.12, 0.07, 0.17, 0, -0.26, 0.05, hip);
    legs.push(hip);
  }
  // ringed tail
  const tail = pivot(body, 0, 0.05, -0.28);
  const tl = pivot(tail, 0, 0, 0); tl.rotation.x = -0.6;
  for (let i = 0; i < 5; i++) ell(i % 2 ? dark : grey, 0.12 - i * 0.006, 0.12 - i * 0.006, 0.1, 0, 0, -0.1 - i * 0.14, tl);
  // held cone (visible while 'throw' wind-up)
  const held = pivot(arms[1], 0, -0.4, 0.1);
  const hc = cone(new THREE.MeshStandardMaterial({ color: 0xff6a00, roughness: 0.5 }), 0.1, 0.24, 0, 0.12, 0, held); hc.rotation.x = 0; held.visible = false;
  root.userData.rig = { body, head, ears, arms, legs, tail: tl, held };
  root.userData.ph = 0; root.userData.stun = 0;
  root.userData.animate = animateRaccoon;
  return root;
}

export function animateRaccoon(root, snap, t, dt) {
  const u = root.userData, r = u.rig, st = snap.state, sp = snap.speed || 0;
  const moving = (st === 'patrol' || st === 'chase') && sp > 0.05;
  u.ph += dt * (3 + sp * 2.2);
  const amp = moving ? clamp(0.35 + sp * 0.08, 0.3, 0.8) : 0;
  const s = Math.sin(u.ph);
  r.legs[0].rotation.x = s * amp; r.legs[1].rotation.x = -s * amp;
  u.stun = damp(u.stun, st === 'stunned' ? 1 : 0, 10, dt);
  r.body.position.y = 0.42 + (moving ? Math.abs(s) * 0.05 : 0) - u.stun * 0.05;
  r.body.rotation.z = (moving ? s * 0.08 : 0) + u.stun * Math.sin(t * 12) * 0.14; // waddle / dizzy
  r.body.rotation.x = st === 'chase' ? 0.15 : 0;
  r.head.rotation.y = st === 'patrol' ? Math.sin(t * 0.9) * 0.35 : st === 'stunned' ? Math.sin(t * 8) * 0.4 : 0;
  r.head.rotation.z = u.stun * Math.sin(t * 6) * 0.35;
  let a0 = moving ? -s * amp * 1.1 : 0, a1 = moving ? s * amp * 1.1 : 0;
  let az = 0;
  r.held.visible = st === 'throw';
  if (st === 'throw') { // wind-up then whip: stateT ~0..0.8
    const k = clamp(snap.stateT / 0.5, 0, 1);
    a1 = k < 0.7 ? -2.6 * (k / 0.7) : -2.6 + 3.8 * ((k - 0.7) / 0.3); // raise, then swing forward
    a0 = -0.3; r.body.rotation.x = k < 0.7 ? -0.2 : 0.25;
  }
  if (st === 'chase') { a0 = -1.4 + s * 0.3; a1 = -1.4 - s * 0.3; az = 0.2; } // arms up angry
  if (st === 'stunned') { a0 = 2.4; a1 = 2.4; az = 0.6; }
  r.arms[0].rotation.x = a0; r.arms[1].rotation.x = a1;
  r.arms[0].rotation.z = az; r.arms[1].rotation.z = -az;
  r.tail.rotation.y = Math.sin(t * 3 + u.ph * 0.3) * 0.3;
}
