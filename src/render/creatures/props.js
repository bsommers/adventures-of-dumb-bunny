// Carrots (good / radioactive / golden) and the traffic cone.
import * as THREE from 'three';
import { stdMat, ell, cone, cyl, pivot } from './kit.js';

export function buildCarrot(kind = 'good') {
  const g = new THREE.Group(); g.name = 'Carrot_' + kind;
  const gold = kind === 'golden', rad = kind === 'radioactive';
  const body = gold
    ? new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 0.55, roughness: 0.3, emissive: 0xb07a10, emissiveIntensity: 0.6 })
    : rad
      ? new THREE.MeshStandardMaterial({ color: 0x4f8a20, roughness: 0.5, emissive: 0x39ff14, emissiveIntensity: 0.55 })
      : new THREE.MeshPhysicalMaterial({ color: 0xff7a14, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  const leaf = gold ? body : stdMat(rad ? 0x9be84a : 0x2f9e3a, rad ? { emissive: 0x2a8a10, emissiveIntensity: 0.8 } : {});
  const s = gold ? 1.25 : 1;
  const tilt = pivot(g, 0, 0, 0); tilt.rotation.z = 0.35;       // carrot lies tilted, tip down
  const c = cone(body, 0.09 * s, 0.4 * s, 0, 0.0, 0, tilt); c.rotation.z = Math.PI; c.position.y = 0.3 * s;  // tip down
  ell(body, 0.092 * s, 0.03 * s, 0.092 * s, 0, 0.5 * s, 0, tilt);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const l = ell(leaf, 0.035 * s, 0.16 * s, 0.02 * s, Math.cos(a) * 0.03 * s, 0.62 * s, Math.sin(a) * 0.03 * s, tilt);
    l.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
  }
  // ridges
  for (const y of [0.22, 0.34, 0.44]) ell(body, 0.07 * s * (0.7 + y), 0.008, 0.07 * s * (0.7 + y), 0, y * s, 0, tilt).castShadow = false;
  g.userData.kind = kind; g.userData.spin = tilt;
  return g;
}

export function buildCone() {
  const g = new THREE.Group(); g.name = 'TrafficCone';
  const orange = new THREE.MeshStandardMaterial({ color: 0xff5f0a, roughness: 0.55 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.4, emissive: 0x333333 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.34), new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8 }));
  base.position.y = 0.015; base.castShadow = true; g.add(base);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.14, 0.42, 16), orange); body.position.y = 0.24; body.castShadow = true; g.add(body);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.098, 0.1, 16), white); band.position.y = 0.26; g.add(band);
  g.userData.spin = g;
  return g;
}
