// Shared builders for procedural creatures: fur materials, ellipsoids, expressive eyes.
import * as THREE from 'three';

const sphereGeo = new THREE.SphereGeometry(1, 20, 14);
const coneGeo = new THREE.ConeGeometry(1, 1, 16);
const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 14);

export function furMat(color, opts = {}) {
  return new THREE.MeshPhysicalMaterial({
    color, roughness: 0.82, metalness: 0, sheen: 1, sheenRoughness: 0.45,
    sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45), ...opts,
  });
}
export const stdMat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...opts });

/** Ellipsoid mesh with radii (rx, ry, rz) at (x,y,z). */
export function ell(mat, rx, ry, rz, x = 0, y = 0, z = 0, parent = null) {
  const m = new THREE.Mesh(sphereGeo, mat); m.scale.set(rx, ry, rz); m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true; if (parent) parent.add(m); return m;
}
/** Cone with base radius r, height h, pointing +y. */
export function cone(mat, r, h, x = 0, y = 0, z = 0, parent = null) {
  const m = new THREE.Mesh(coneGeo, mat); m.scale.set(r, h, r); m.position.set(x, y, z);
  m.castShadow = true; if (parent) parent.add(m); return m;
}
export function cyl(mat, rt, h, x = 0, y = 0, z = 0, parent = null) {
  const m = new THREE.Mesh(cylGeo, mat); m.scale.set(rt, h, rt); m.position.set(x, y, z);
  m.castShadow = true; if (parent) parent.add(m); return m;
}
export function pivot(parent, x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

const eyeWhite = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15 });
const eyeBlack = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.1 });
const eyeGlint = new THREE.MeshBasicMaterial({ color: 0xffffff });
/**
 * Big cartoon eye at local (x,y,z) on parent, looking +z. Iris colour configurable; specular highlight is a bright
 * unlit dot plus a small second one. Returns group with .userData.lid for blinking (scale.y).
 */
export function eye(parent, x, y, z, r, iris = 0x222222, irisScale = 0.62) {
  const g = pivot(parent, x, y, z);
  ell(eyeWhite, r, r * 1.08, r * 0.7, 0, 0, 0, g);
  const ir = ell(stdMat(iris, { roughness: 0.2 }), r * irisScale, r * irisScale * 1.05, r * 0.3, 0, 0, r * 0.52, g);
  ell(eyeBlack, r * irisScale * 0.5, r * irisScale * 0.55, r * 0.2, 0, 0, r * 0.62, g);
  ell(eyeGlint, r * 0.2, r * 0.2, r * 0.1, r * 0.2, r * 0.25, r * 0.78, g);
  ell(eyeGlint, r * 0.09, r * 0.09, r * 0.06, -r * 0.18, -r * 0.18, r * 0.8, g);
  g.userData.iris = ir;
  return g;
}

/** Merge-free dispose helper for tests/exporters. */
export function disposeGroup(g) {
  g.traverse((o) => { if (o.material) { for (const m of [].concat(o.material)) m.dispose(); } });
}
