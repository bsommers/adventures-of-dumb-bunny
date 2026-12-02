// Fencing Ferret: a long-bodied fencing ferret in a white jacket with a mesh mask and a foil. Faces +z, ~1.05 m tall.
import * as THREE from 'three';
import { furMat, stdMat, ell, cone, cyl, pivot, eye } from './kit.js';
import { clamp, damp } from '../util.js';

export function buildFerret() {
  const root = new THREE.Group(); root.name = 'Ferret';
  const brown = furMat(0x8a6240), cream = furMat(0xf0dcb8), dark = furMat(0x33261c);
  const jacket = new THREE.MeshPhysicalMaterial({ color: 0xf6f6f2, roughness: 0.7, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffffff) });
  const red = stdMat(0xd01c2a, { roughness: 0.45 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, metalness: 1, roughness: 0.18 });
  const meshM = new THREE.MeshStandardMaterial({ color: 0x55575e, metalness: 0.7, roughness: 0.4, wireframe: true });
  const body = pivot(root, 0, 0.5, 0);
  ell(jacket, 0.22, 0.42, 0.2, 0, 0.18, 0, body);                // long torso
  ell(red, 0.225, 0.05, 0.205, 0, -0.02, 0, body);               // belt
  ell(brown, 0.2, 0.18, 0.2, 0, -0.14, -0.02, body);             // hips
  const head = pivot(body, 0, 0.7, 0.05);
  ell(brown, 0.2, 0.19, 0.22, 0, 0, 0.0, head);
  ell(cream, 0.13, 0.09, 0.17, 0, -0.03, 0.14, head);             // muzzle
  ell(dark, 0.04, 0.035, 0.035, 0, 0.0, 0.31, head);
  ell(dark, 0.19, 0.06, 0.12, 0, 0.04, 0.12, head);               // masked eye band
  const ears = [];
  for (const s of [-1, 1]) {
    const ep = pivot(head, s * 0.13, 0.17, -0.03);
    ell(brown, 0.07, 0.08, 0.04, 0, 0.03, 0, ep); ears.push(ep);
    const e = eye(head, s * 0.085, 0.045, 0.16, 0.06, 0x7a1010, 0.62); e.rotation.y = s * 0.2;
  }
  // fencing mask: wire dome over face + bib
  const mask = pivot(head, 0, 0.0, 0.07);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.255, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), meshM);
  dome.scale.set(0.9, 1.05, 1.15); dome.rotation.x = Math.PI * 0.42; mask.add(dome);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.012, 6, 20), stdMat(0xb8bcc4, { metalness: 0.9 }));
  rim.position.set(0, -0.02, 0.17); rim.scale.set(1, 1.1, 1); mask.add(rim);
  // arms: lead arm (right) holds foil
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = pivot(body, s * 0.24, 0.5, 0);
    ell(jacket, 0.065, 0.2, 0.065, 0, -0.14, 0, sh); ell(brown, 0.06, 0.06, 0.06, 0, -0.32, 0.02, sh);
    arms.push(sh);
  }
  const foil = pivot(arms[1], 0, -0.32, 0.04); foil.rotation.x = -Math.PI / 2; // points forward when arm hangs
  cyl(steel, 0.014, 0.9, 0, 0.45, 0, foil);
  ell(stdMat(0x999aa0, { metalness: 0.8 }), 0.06, 0.012, 0.06, 0, 0.02, 0, foil); // bell guard
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = pivot(body, s * 0.1, -0.18, 0);
    ell(brown, 0.075, 0.16, 0.075, 0, -0.14, 0, hip); ell(dark, 0.08, 0.05, 0.13, 0, -0.32, 0.04, hip);
    legs.push(hip);
  }
  const tail = pivot(body, 0, -0.1, -0.2); tail.rotation.x = 0.9;
  ell(brown, 0.06, 0.06, 0.4, 0, 0, -0.35, tail);
  root.userData.rig = { body, head, ears, arms, foil, legs, tail };
  root.userData.ph = 0; root.userData.stun = 0; root.userData.lunge = 0;
  root.userData.animate = animateFerret;
  return root;
}

export function animateFerret(root, snap, t, dt) {
  const u = root.userData, r = u.rig, st = snap.state, sp = snap.speed || 0;
  const moving = (st === 'patrol' || st === 'chase') && sp > 0.05;
  u.ph += dt * (3 + sp * 2);
  const s = Math.sin(u.ph), amp = moving ? clamp(0.3 + sp * 0.07, 0.25, 0.75) : 0;
  r.legs[0].rotation.x = s * amp; r.legs[1].rotation.x = -s * amp;
  u.stun = damp(u.stun, st === 'stunned' ? 1 : 0, 10, dt);
  const lungeT = st === 'lunge' ? clamp((snap.stateT || 0) / 0.25, 0, 1) : 0;
  u.lunge = damp(u.lunge, st === 'lunge' ? 1 : 0, 25, dt);
  r.body.position.y = 0.5 + (moving ? Math.abs(s) * 0.03 : 0) - u.lunge * 0.14 - u.stun * 0.04;
  r.body.position.z = u.lunge * 0.28;
  r.body.rotation.x = u.lunge * 0.55 + (st === 'chase' ? 0.12 : 0);
  r.body.rotation.z = u.stun * Math.sin(t * 12) * 0.14;
  r.head.rotation.y = st === 'patrol' ? Math.sin(t * 1.1) * 0.3 : st === 'stunned' ? Math.sin(t * 8) * 0.4 : 0;
  r.head.rotation.z = u.stun * Math.sin(t * 6) * 0.35;
  // arms: en-garde pose (lead arm forward, foil level); lunge extends; parry flicks the foil sideways
  let a1 = -1.15, a0 = 0.6 + (moving ? -s * 0.4 : 0), fz = 0, fy = 0;
  if (st === 'patrol') { a1 = -0.5 + (moving ? s * 0.4 : 0); }
  if (st === 'chase') a1 = -1.3 + Math.sin(t * 18) * 0.06; // foil twitch
  if (st === 'lunge') { a1 = -1.45 - lungeT * 0.1; a0 = 1.2; }
  if (st === 'parry') { a1 = -1.0; fz = Math.sin(clamp((snap.stateT || 0) / 0.3, 0, 1) * Math.PI * 3) * 0.8; fy = fz; }
  if (st === 'recover') { a1 = -0.3; a0 = 0.2; }
  if (st === 'stunned') { a1 = 0.8; a0 = 0.8; }
  r.arms[0].rotation.x = a0; r.arms[1].rotation.x = a1;
  r.foil.rotation.z = fz; r.foil.rotation.y = fy * 0.3;
  r.tail.rotation.y = Math.sin(t * 3 + u.ph * 0.4) * 0.35;
}
