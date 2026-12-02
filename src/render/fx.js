// Particle FX: pooled instanced particles (dust, sparkles, radioactive motes), thump rings, stun stars. No per-frame allocation.
import * as THREE from 'three';
import { hash01 } from './util.js';

const MAXP = 600, MAXR = 6;

export function createFx(parent) {
  const root = new THREE.Group(); root.name = 'FX'; parent.add(root);
  // --- particles
  // Soft round camera-facing quads (a low-poly icosahedron read as hexagons): radial-alpha texture + billboarding in the vertex shader.
  const geo = new THREE.PlaneGeometry(2.4, 2.4);
  const TS = 32, tex = new Uint8Array(TS * TS * 4);
  for (let j = 0; j < TS; j++) for (let i = 0; i < TS; i++) {
    const d = Math.hypot(i + 0.5 - TS / 2, j + 0.5 - TS / 2) / (TS / 2), a = Math.max(0, 1 - d), k = (j * TS + i) * 4;
    tex[k] = tex[k + 1] = tex[k + 2] = 255; tex[k + 3] = Math.round(255 * Math.min(1, a * a * 1.8));
  }
  const soft = new THREE.DataTexture(tex, TS, TS, THREE.RGBAFormat); soft.needsUpdate = true; soft.magFilter = soft.minFilter = THREE.LinearFilter;
  const mat = new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false, toneMapped: false });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      mvPosition.xy += position.xy * length(instanceMatrix[0].xyz);
      gl_Position = projectionMatrix * mvPosition;`);
  };
  const inst = new THREE.InstancedMesh(geo, mat, MAXP);
  inst.frustumCulled = false; inst.count = 0; inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  inst.setColorAt(0, new THREE.Color(1, 1, 1));
  root.add(inst);
  const px = new Float32Array(MAXP * 3), pv = new Float32Array(MAXP * 3), life = new Float32Array(MAXP), maxLife = new Float32Array(MAXP);
  const size = new Float32Array(MAXP), grav = new Float32Array(MAXP), shrink = new Uint8Array(MAXP);
  const col = new Float32Array(MAXP * 3);
  let n = 0, seed = 1;
  const rnd = () => hash01(seed++);
  const dummy = new THREE.Object3D(), c = new THREE.Color();

  function emit(x, y, z, vx, vy, vz, l, s, r, g, b, gr) {
    const i = n < MAXP ? n++ : Math.floor(rnd() * MAXP); // overwrite random when full
    px[i * 3] = x; px[i * 3 + 1] = y; px[i * 3 + 2] = z; pv[i * 3] = vx; pv[i * 3 + 1] = vy; pv[i * 3 + 2] = vz;
    life[i] = maxLife[i] = l; size[i] = s; grav[i] = gr; col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
  }
  // positions are in THREE space (x, h, -y)
  function dust(x, h, y, count = 8, strength = 1) {
    for (let k = 0; k < count; k++) {
      const a = rnd() * 6.283, sp = (0.4 + rnd() * 0.9) * strength;
      emit(x + Math.cos(a) * 0.1, h + 0.04, -y + Math.sin(a) * 0.1, Math.cos(a) * sp, 0.3 + rnd() * 0.5, Math.sin(a) * sp, 0.45 + rnd() * 0.3, 0.05 + rnd() * 0.06, 0.78, 0.7, 0.55, -0.4);
    }
  }
  function sparkle(x, h, y, color = 0xffd040, count = 16) {
    c.set(color);
    for (let k = 0; k < count; k++) {
      const a = rnd() * 6.283, e = rnd() * 1.4 + 0.2, sp = 0.8 + rnd() * 1.6;
      emit(x, h + 0.5, -y, Math.cos(a) * sp * Math.cos(e), Math.sin(e) * sp + 1, Math.sin(a) * sp * Math.cos(e), 0.5 + rnd() * 0.4, 0.025 + rnd() * 0.035, c.r * 1.5, c.g * 1.5, c.b * 1.5, 3.5);
    }
  }
  function motes(x, h, y, color = 0x5bff2a) { // radioactive drifting particles; call a few times a second per carrot
    c.set(color);
    emit(x + (rnd() - 0.5) * 0.3, h + 0.15, -y + (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.1, 0.4 + rnd() * 0.3, (rnd() - 0.5) * 0.1, 1.0 + rnd() * 0.6, 0.02 + rnd() * 0.025, c.r * 1.6, c.g * 1.6, c.b * 1.6, 0);
  }
  // --- thump rings
  const ringGeo = new THREE.RingGeometry(0.85, 1, 48); ringGeo.rotateX(-Math.PI / 2);
  const rings = [];
  for (let i = 0; i < MAXR; i++) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    m.visible = false; m.renderOrder = 5; root.add(m); rings.push({ m, t: 1, max: 1, r: 1 });
  }
  let ri = 0;
  function ring(x, h, y, radius = 4, dur = 0.55, color = 0xfff0c0) {
    const r = rings[ri++ % MAXR]; r.t = 0; r.max = dur; r.r = radius; r.m.position.set(x, h + 0.06, -y); r.m.material.color.set(color); r.m.visible = true;
  }
  // --- stun stars (one set per enemy)
  const starGeo = new THREE.OctahedronGeometry(0.06, 0); starGeo.scale(1, 1, 0.5);
  const starMat = new THREE.MeshBasicMaterial({ color: 0xffe040, toneMapped: false });
  function createStars() {
    const g = new THREE.Group(); g.visible = false;
    for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(starGeo, starMat); g.add(s); }
    g.userData.t = 0; return g;
  }
  function updateStars(g, t, on) {
    g.visible = on; if (!on) return;
    for (let i = 0; i < 3; i++) {
      const a = t * 4 + i * 2.094; const s = g.children[i];
      s.position.set(Math.cos(a) * 0.28, Math.sin(t * 6 + i) * 0.03, Math.sin(a) * 0.28); s.rotation.y = a * 2; s.rotation.z = t * 5;
    }
  }

  function update(dt) {
    let w = 0;
    for (let i = 0; i < n; i++) {
      life[i] -= dt;
      if (life[i] <= 0) continue;
      pv[i * 3 + 1] -= grav[i] * dt;
      if (grav[i] < 0) { const d = Math.exp(-3 * dt); pv[i * 3] *= d; pv[i * 3 + 2] *= d; }
      px[i * 3] += pv[i * 3] * dt; px[i * 3 + 1] += pv[i * 3 + 1] * dt; px[i * 3 + 2] += pv[i * 3 + 2] * dt;
      const k = life[i] / maxLife[i];
      if (w !== i) { // compact in place
        for (let q = 0; q < 3; q++) { px[w * 3 + q] = px[i * 3 + q]; pv[w * 3 + q] = pv[i * 3 + q]; col[w * 3 + q] = col[i * 3 + q]; }
        life[w] = life[i]; maxLife[w] = maxLife[i]; size[w] = size[i]; grav[w] = grav[i];
      }
      dummy.position.set(px[w * 3], px[w * 3 + 1], px[w * 3 + 2]);
      const sc = size[w] * (grav[w] < 0 ? 1 + (1 - k) : Math.min(1, k * 2));
      dummy.scale.set(sc, sc, sc); dummy.updateMatrix(); inst.setMatrixAt(w, dummy.matrix);
      c.setRGB(col[w * 3], col[w * 3 + 1], col[w * 3 + 2]); inst.setColorAt(w, c);
      w++;
    }
    n = w; inst.count = w;
    inst.instanceMatrix.needsUpdate = true; if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    for (const r of rings) {
      if (!r.m.visible) continue;
      r.t += dt; const k = r.t / r.max;
      if (k >= 1) { r.m.visible = false; continue; }
      const s = r.r * (1 - Math.pow(1 - k, 3)) + 0.05; r.m.scale.set(s, 1, s); r.m.material.opacity = (1 - k) * 0.8;
    }
  }
  return { root, dust, sparkle, motes, ring, createStars, updateStars, update, get count() { return n; } };
}
