// Perring Parkway Pete: the boss. Skinned Meshy GLB (clips Walking/Running/Boxing_Practice) with an AnimationMixer;
// falls back to a scaled procedural raccoon if the GLB is missing. Builders return a Group with userData.animate(g, snap, t, dt).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { damp, clamp } from '../util.js';
import { buildRaccoon, animateRaccoon } from './raccoon.js';

export const BOSS_H = 1.9;          // metres, target standing height
export const BOSS_MODEL_URL = new URL('../../../assets/models/perring_parkway_pete.glb', import.meta.url).href;
// The GLB's native facing, as a yaw offset applied inside the group (sim heading -> +z forward). Verified by screenshot.
export const BOSS_YAW_OFFSET = 0;

let cached = null;
/** Start (once) loading the boss GLB; resolves to the gltf or null on failure. Never rejects. */
export function loadBossModel(url = BOSS_MODEL_URL) {
  cached ??= new GLTFLoader().loadAsync(url).catch((e) => { console.warn('[boss] GLB failed, using fallback', e); return null; });
  return cached;
}
let ready = null;
export function setBossModel(gltf) { ready = gltf; }

const CLIP = { walk: 'Walking', run: 'Running', box: 'Boxing_Practice' };

function pickClip(clips, name) {
  return clips.find((c) => c.name === name) || clips.find((c) => c.name.toLowerCase().includes(name.toLowerCase().slice(0, 4)));
}

/** Target [clip key, timeScale] for a boss snapshot. */
export function bossPose(e) {
  const sp = e.speed || 0;
  switch (e.state) {
    case 'stalk': return ['walk', clamp(0.5 + sp * 0.3, 0.6, 1.6)];
    case 'charge': return ['run', clamp(0.7 + sp * 0.08, 0.9, 1.8)];
    case 'windup': return ['box', 0.5];
    case 'punch': return ['box', 1.6];
    case 'taunt': return ['box', 0.35];
    case 'winded': return ['walk', 0.25];
    case 'hurt': return ['box', 0.2];
    case 'block': return ['box', 1.0];
    case 'defeated': return ['walk', 0];
    default: return ['walk', 0.6];
  }
}

export function buildBoss() {
  const gltf = ready;
  if (!gltf) {
    const g = buildRaccoon(); const k = BOSS_H / 0.95; g.scale.setScalar(k);
    const wrap = new THREE.Group(); wrap.add(g);
    wrap.userData.animate = (root, e, t, dt) => {
      const ee = e.state === 'charge' ? { ...e, state: 'chase' } : e.state === 'stalk' ? { ...e, state: 'patrol' } : { ...e, state: 'patrol', speed: 0 };
      animateRaccoon(g, ee, t, dt);
      const dead = e.state === 'defeated'; wrap.rotation.z = damp(wrap.rotation.z, dead ? 1.5 : 0, 5, dt);
    };
    return wrap;
  }
  const root = new THREE.Group(); root.name = 'PerringParkwayPete';
  const inner = new THREE.Group(); inner.rotation.y = BOSS_YAW_OFFSET; root.add(inner);
  const slump = new THREE.Group(); inner.add(slump);
  const model = skClone(gltf.scene); slump.add(model);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const k = BOSS_H / Math.max(1e-4, box.max.y - box.min.y);
  model.scale.multiplyScalar(k); model.position.y = -box.min.y * k;
  const mats = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    const ms = [].concat(o.material).map((m) => { const c = m.clone(); mats.push(c); return c; });
    o.material = Array.isArray(o.material) ? ms : ms[0];
  });
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const [key, nm] of Object.entries(CLIP)) { const c = pickClip(gltf.animations, nm); if (c) actions[key] = mixer.clipAction(c); }
  // red glow eyes (small emissive point, no shadow)
  const eye = new THREE.PointLight(0xff2010, 0.0, 3, 2); eye.castShadow = false; eye.position.set(0, BOSS_H * 0.88, 0.25); root.add(eye);
  const u = root.userData; u.cur = null; u.hurt = 0; u.dead = 0; u.fade = 1; u.slump = 0; u.mats = mats;
  u.animate = (g, e, t, dt) => {
    const [key, ts] = bossPose(e); const a = actions[key] || actions.walk;
    if (a && u.cur !== a) {
      a.reset().setEffectiveWeight(1).play(); if (u.cur) u.cur.crossFadeTo(a, 0.25, false); u.cur = a;
    }
    if (a) a.setEffectiveTimeScale(ts);
    mixer.update(dt);
    const st = e.state;
    u.hurt = st === 'hurt' ? 1 : damp(u.hurt, 0, 6, dt);
    u.dead = damp(u.dead, st === 'defeated' ? 1 : 0, 3.5, dt);
    u.slump = damp(u.slump, st === 'winded' ? 1 : 0, 6, dt);
    slump.rotation.x = u.slump * 0.35 + (st === 'charge' ? 0.18 : 0) + u.dead * -1.5; // forward slump / topple backwards
    slump.rotation.z = st === 'hurt' ? Math.sin(t * 40) * 0.05 : 0;
    const enr = e.enraged ? 1 : 0;
    eye.intensity = (0.8 + enr * 1.6) * (1 - u.dead);
    const fade = st === 'defeated' ? clamp(1 - Math.max(0, (e.stateT || 0) - 1.2) / 1.5, 0, 1) : 1;
    for (const m of mats) {
      if (m.emissive) { m.emissive.setRGB(u.hurt * 0.45 + enr * 0.18 * (0.6 + 0.4 * Math.sin(t * 8)), u.hurt * 0.02, u.hurt * 0.02); m.emissiveIntensity = 1; }
      const tr = fade < 1; if (m.transparent !== tr) { m.transparent = tr; m.depthWrite = !tr; m.needsUpdate = true; }
      m.opacity = fade;
    }
  };
  return root;
}
export function animateBoss(root, e, t, dt) { root.userData.animate(root, e, t, dt); }
