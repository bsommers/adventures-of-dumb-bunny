// Characters: Dumb Bunny (GLB, pivoted parts), Fox / Ferret / Raccoon (procedural), Perring Parkway Pete boss (GLB), carrots, cones, fx. See ARCHITECTURE.md.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TUNING } from '../core/defs.js';
import { headingToYaw, damp, dampAngle, clamp, squashStretch } from './util.js';
import { buildFox, animateFox } from './creatures/fox.js';
import { buildRaccoon, animateRaccoon } from './creatures/raccoon.js';
import { buildFerret, animateFerret } from './creatures/ferret.js';
import { buildBoss, animateBoss, loadBossModel, setBossModel } from './creatures/boss.js';
import { buildCarrot, buildCone } from './creatures/props.js';
import { ell, stdMat, pivot } from './creatures/kit.js';
import { createFx } from './fx.js';

export { buildFox, buildRaccoon, buildFerret, buildBoss, buildCarrot, buildCone, headingToYaw };

const BUNNY_H = 0.9;
const STAR_Y = { fox: 0.95, raccoon: 1.45, ferret: 1.55, boss: 2.5 };
const BUILD = { fox: [buildFox, animateFox], raccoon: [buildRaccoon, animateRaccoon], ferret: [buildFerret, animateFerret], boss: [buildBoss, animateBoss] };
const CARROT_COLOR = { good: 0xffa030, radioactive: 0x5bff2a, golden: 0xffe060 };

/** Parts needing a pivot: [name regex, 'top'|'bottom'] -> pivot at that end of the mesh's bbox. */
const PIVOTS = [[/Arm_R/, 'top', 'armR'], [/Arm_L/, 'top', 'armL'], [/Foot_R/, 'top', 'footR'], [/Foot_L/, 'top', 'footL'], [/Ear_R/, 'bottom', 'earR'], [/Ear_L/, 'bottom', 'earL'], [/Hood/, 'bottom', 'hood'], [/Face/, 'bottom', 'face']];

/** Wrap a loaded bunny scene into a rigged Group (pure, no renderer). Returns Group with userData.rig. */
export function rigBunny(src) {
  const model = new THREE.Group(); model.add(src);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const k = BUNNY_H / Math.max(1e-4, box.max.y - box.min.y);
  const root = new THREE.Group(); root.name = 'DumbBunny';
  const squash = new THREE.Group(); root.add(squash);   // scale about the feet
  const rig = { squash, mats: [], parts: {} };
  const holder = new THREE.Group(); holder.scale.setScalar(k); holder.position.y = -box.min.y * k; squash.add(holder);
  holder.add(model); holder.updateMatrixWorld(true);
  const meshes = []; model.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const seen = new Map();
  for (const m of meshes) {
    m.castShadow = true; m.receiveShadow = true;
    const ms = [].concat(m.material).map((mat) => { if (!seen.has(mat)) { const c = mat.clone(); if (!c.map && c.color) c.color.multiplyScalar(1.35); if ('sheen' in c && !c.map) { c.sheen = 0.6; c.sheenRoughness = 0.5; c.sheenColor?.setRGB(1, 0.92, 0.85); } seen.set(mat, c); rig.mats.push(c); } return seen.get(mat); });
    m.material = Array.isArray(m.material) ? ms : ms[0];
    for (const [re, end, key] of PIVOTS) {
      if (!re.test(m.name)) continue;
      const b = new THREE.Box3().setFromObject(m); // in holder-less model space (model at identity under holder -> scaled); recompute local
      const inv = holder.matrixWorld.clone().invert();
      b.applyMatrix4(inv);
      const p = new THREE.Vector3((b.min.x + b.max.x) / 2, end === 'top' ? b.max.y : b.min.y, (b.min.z + b.max.z) / 2);
      const pv = new THREE.Group(); pv.position.copy(p); holder.add(pv); pv.updateMatrixWorld(true);
      pv.attach(m); rig.parts[key] = pv; break;
    }
  }
  rig.holder = holder; rig.k = k;
  root.userData.rig = rig;
  return root;
}

/** Fallback bunny used if the GLB cannot load. */
export function buildFallbackBunny() {
  const g = new THREE.Group(); const pink = stdMat(0xe88aa8, { roughness: 0.8 }), olive = stdMat(0x7a7a3a);
  const sq = pivot(g); ell(pink, 0.3, 0.38, 0.27, 0, 0.4, 0, sq); ell(pink, 0.28, 0.25, 0.25, 0, 0.78, 0.0, sq);
  const earL = pivot(sq, -0.1, 0.9, 0), earR = pivot(sq, 0.1, 0.9, 0);
  ell(olive, 0.06, 0.2, 0.04, 0, 0.18, 0, earL); ell(olive, 0.06, 0.2, 0.04, 0, 0.18, 0, earR);
  const mk = (x, y) => { const p = pivot(sq, x, y, 0); ell(olive, 0.08, 0.14, 0.08, 0, -0.1, 0, p); return p; };
  g.userData.rig = { squash: sq, mats: [pink, olive], parts: { armL: mk(-0.33, 0.55), armR: mk(0.33, 0.55), footL: mk(-0.13, 0.12), footR: mk(0.13, 0.12), earL, earR } };
  return g;
}

export function animateBunny(root, p, t, dt, fx) {
  const u = root.userData, rig = u.rig, P = rig.parts;
  u.ph = (u.ph || 0); u.hurt = u.hurt || 0; u.glow = u.glow || 0; u.ear = u.ear || 0; u.dead = u.dead || 0; u.munch = u.munch || 0;
  const st = p.state, speed = Math.hypot(p.vx || 0, p.vy || 0);
  const run = st === 'run' || st === 'sprint';
  u.ph += dt * (run ? 6 + speed * 1.6 : 3);
  const s = Math.sin(u.ph);
  const swing = run ? clamp(0.45 + speed * 0.07, 0.4, 1.0) * s : 0;
  const air = p.airborne || st === 'hop';
  const set = (k, x, z = 0) => { if (P[k]) { P[k].rotation.x = x; P[k].rotation.z = z; } };
  const tuck = air ? 1 : 0;
  set('footL', swing * 1.0 - tuck * 0.9); set('footR', -swing * 1.0 - tuck * 0.9);
  let aL = -swing * 0.9, aR = swing * 0.9, aZ = 0;
  if (air) { aL = aR = -0.6 + clamp((p.vh || 0) * -0.05, -0.5, 0.5); aZ = 0.5; }
  const stT = p.stateT || 0;
  if (st === 'eat') { u.munch += dt * 18; aL = aR = -1.9 + Math.sin(u.munch) * 0.12; aZ = 0.1; }
  if (st === 'thump') { const k = clamp(stT / 0.35, 0, 1); aL = aR = k < 0.4 ? -2.6 : 0.3; aZ = 0.3; }
  if (st === 'hurt') { aL = aR = -1.2; aZ = 0.8; }
  set('armL', aL, aZ); set('armR', aR, -aZ);
  // ears: flop with velocity, bounce on hop
  const flop = run ? 0.25 + speed * 0.04 : 0;
  const earT = air ? clamp((p.vh || 0) * -0.08, -0.6, 0.6) + 0.2 : flop + Math.sin(t * 1.3) * 0.04;
  u.ear = damp(u.ear, earT, 12, dt);
  const wob = Math.sin(t * 9) * 0.1 * (run ? 1 : 0.3);
  set('earL', u.ear + wob * 0.5, 0.12 + wob * 0.3); set('earR', u.ear - wob * 0.5, -0.12 - wob * 0.3);
  if (P.face && st === 'eat') P.face.scale.y = 1 + Math.sin(u.munch) * 0.04; else if (P.face) P.face.scale.y = 1;
  // body: squash-stretch + lean + bob
  const { sy, sxz } = squashStretch(air, p.vh || 0);
  let sY = sy, sXZ = sxz, lean = run ? (st === 'sprint' ? 0.28 : 0.14) : 0, bob = run ? Math.abs(s) * 0.03 : 0, tilt = 0;
  if (st === 'thump') { const k = clamp(stT / 0.35, 0, 1); sY = k < 0.4 ? 1.12 : 0.78; sXZ = k < 0.4 ? 0.94 : 1.12; }
  if (st === 'eat') { sY = 1 + Math.sin(u.munch * 0.5) * 0.02; lean = 0.18; }
  if (!air && !run && st === 'idle') { sY = 1 + Math.sin(t * 2.2) * 0.012; sXZ = 1 - Math.sin(t * 2.2) * 0.006; }
  if (st === 'hurt') { tilt = Math.sin(stT * 40) * 0.12; lean = -0.25; }
  u.dead = damp(u.dead, st === 'dead' ? 1 : 0, 6, dt);
  rig.squash.scale.set(sXZ, sY, sXZ);
  rig.squash.rotation.x = lean; rig.squash.rotation.z = tilt + u.dead * 1.45 + (p.glow > 0 ? Math.sin(t * 7) * 0.05 : 0);
  rig.squash.position.y = bob + u.dead * 0.12;
  // materials: hurt flash (red), glow (green), hidden (translucent), invulnerability blink
  u.hurt = st === 'hurt' ? 1 : damp(u.hurt, 0, 6, dt);
  u.glow = damp(u.glow, p.glow > 0 ? 1 : 0, 6, dt);
  const blink = p.inv > 0 && Math.floor(t * 14) % 2 === 0;
  const op = p.hidden ? 0.4 : blink ? 0.55 : 1;
  for (const m of rig.mats) {
    if (m.emissive) {
      const g = u.glow * (0.6 + 0.25 * Math.sin(t * 6));
      m.emissive.setRGB(u.hurt * 0.9, u.hurt * 0.05 + g * 0.9, u.hurt * 0.05 + g * 0.1);
      m.emissiveIntensity = 1;
    }
    const tr = op < 1; if (m.transparent !== tr) { m.transparent = tr; m.depthWrite = !tr; m.needsUpdate = true; }
    m.opacity = op;
  }
}

/**
 * Load the bunny and set up all dynamic characters. ctx = createScene() result ({scene}); also works with a bare {scene}.
 * Returns { update(dt, snap), root, fx }.
 */
export async function createCharacters(ctx, { modelUrl = 'assets/models/dumb_bunny_repaired.glb' } = {}) {
  const scene = ctx.scene;
  const root = new THREE.Group(); root.name = 'Characters'; scene.add(root);
  const fx = createFx(root);
  let bunny;
  const bossP = loadBossModel().then(setBossModel);
  try {
    const gltf = await new GLTFLoader().loadAsync(modelUrl);
    bunny = rigBunny(gltf.scene);
  } catch (e) {
    console.warn('[chars] bunny GLB failed, using fallback', e);
    bunny = buildFallbackBunny();
  }
  await bossP;
  root.add(bunny);
  // radioactive light budget: fixed count so shaders never recompile
  const lights = []; for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0x4cff2a, 0, 6, 2); l.castShadow = false; root.add(l); lights.push(l); }
  const enemies = new Map(), carrots = new Map(), cones = new Map();
  const goldenMat = null; void goldenMat;
  let t = 0, prev = { airborne: false, state: 'idle', hp: 0, taken: new Map(), stun: new Map() }, dustT = 0, moteT = 0;

  function getEnemy(e) {
    let o = enemies.get(e.id);
    if (!o) {
      const b = BUILD[e.kind]; if (!b) return null;
      const g = b[0](); const stars = fx.createStars(); stars.position.y = STAR_Y[e.kind] || 1; g.add(stars);
      root.add(g); o = { g, anim: b[1], stars, yaw: headingToYaw(e.heading || 0), kind: e.kind, seen: 0 }; enemies.set(e.id, o);
    }
    return o;
  }
  function getCarrot(c) {
    let o = carrots.get(c.id);
    if (!o) { const g = buildCarrot(c.kind); root.add(g); o = { g, ph: c.id * 1.7 }; carrots.set(c.id, o); }
    return o;
  }
  const frame = { n: 0 };

  function update(dt, snap) {
    if (!snap || !snap.player) return;
    t += dt; frame.n++;
    const p = snap.player;
    // --- bunny
    bunny.position.set(p.x, p.h, -p.y);
    bunny.rotation.y = dampAngle(bunny.rotation.y, headingToYaw(p.heading || 0), 18, dt);
    animateBunny(bunny, p, t, dt, fx);
    // events from snapshot diffs
    if (prev.airborne && !p.airborne) { fx.dust(p.x, p.h, p.y, 10, 1.2); }
    if (p.state === 'thump' && prev.state !== 'thump') { fx.ring(p.x, p.h, p.y, TUNING.thumpRadius); fx.dust(p.x, p.h, p.y, 18, 2.2); }
    if (p.state === 'hurt' && prev.state !== 'hurt') fx.sparkle(p.x, p.h, p.y, 0xff3030, 12);
    if ((p.state === 'run' || p.state === 'sprint') && !p.airborne) { dustT -= dt; if (dustT <= 0) { dustT = p.state === 'sprint' ? 0.07 : 0.16; fx.dust(p.x, p.h, p.y, 1, 0.6); } }
    prev.airborne = p.airborne; prev.state = p.state;
    // --- enemies
    for (const o of enemies.values()) o.seen = 0;
    const es = snap.enemies || [];
    for (let i = 0; i < es.length; i++) {
      const e = es[i], o = getEnemy(e); if (!o) continue;
      o.seen = 1;
      const near = (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < 140 * 140; o.g.visible = near; if (!near) continue;
      o.g.position.set(e.x, e.h, -e.y);
      o.yaw = dampAngle(o.yaw, headingToYaw(e.heading || 0), e.state === 'pounce' || e.state === 'lunge' ? 40 : 10, dt);
      o.g.rotation.y = o.yaw;
      o.anim(o.g, e, t, dt);
      const stun = e.state === 'stunned' || e.stunned; fx.updateStars(o.stars, t, !!stun);
      const wasStun = prev.stun.get(e.id); if (stun && !wasStun) fx.sparkle(e.x, e.h + 0.3, e.y, 0xffe040, 10);
      prev.stun.set(e.id, !!stun);
      if (e.state === 'pounce' || e.state === 'lunge') { if (frame.n % 3 === 0) fx.dust(e.x, e.h, e.y, 1, 0.8); }
    }
    for (const [id, o] of enemies) if (!o.seen) { root.remove(o.g); enemies.delete(id); }
    // --- carrots (nearest radioactive ones get lights/motes)
    const cs = snap.carrots || [];
    let li = 0; for (const l of lights) l.intensity = damp(l.intensity, 0, 10, dt);
    moteT -= dt; const doMote = moteT <= 0; if (doMote) moteT = 0.12;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i], o = getCarrot(c);
      const was = prev.taken.get(c.id);
      if (c.taken && was === false) fx.sparkle(c.x, c.h, c.y, CARROT_COLOR[c.kind] || 0xffc040, c.kind === 'golden' ? 30 : 16);
      prev.taken.set(c.id, c.taken);
      const d2 = (c.x - p.x) ** 2 + (c.y - p.y) ** 2;
      o.g.visible = !c.taken && d2 < 110 * 110; if (!o.g.visible) continue;
      o.g.position.set(c.x, c.h + 0.1 + Math.sin(t * 2 + o.ph) * 0.04, -c.y);
      o.g.userData.spin.rotation.y = t * 1.2 + o.ph;
      if (c.kind === 'golden') o.g.rotation.y = 0;
      if (c.kind === 'radioactive' && d2 < 30 * 30) {
        if (doMote) fx.motes(c.x, c.h, c.y);
        if (li < lights.length) { const l = lights[li++]; l.position.set(c.x, c.h + 0.6, -c.y); l.intensity = 2.5 + Math.sin(t * 5 + o.ph) * 0.8; }
      }
    }
    // --- cones
    for (const o of cones.values()) o.seen = 0;
    const ps = snap.projectiles || [];
    for (let i = 0; i < ps.length; i++) {
      const pr = ps[i]; if (!pr.alive) continue;
      let o = cones.get(pr.id); if (!o) { o = { g: buildCone() }; root.add(o.g); cones.set(pr.id, o); }
      o.seen = 1; o.g.visible = true; o.g.position.set(pr.x, pr.h + 0.3, -pr.y);
      o.g.rotation.set(t * 9 + pr.id, t * 13, t * 7);
    }
    for (const [id, o] of cones) if (!o.seen) { root.remove(o.g); cones.delete(id); }
    fx.update(dt);
  }
  return { update, root, fx, bunny, enemies };
}
