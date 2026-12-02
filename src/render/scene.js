// Renderer, camera, sky dome, lights, fog, post (bloom). createScene(canvas, { quality }) -> see ARCHITECTURE.md "Render contract".
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const QUALITY = {
  low: { shadow: 1024, pixelRatio: 1, bloom: false, grass: 0.3, fogFar: 260 },
  med: { shadow: 2048, pixelRatio: 1.5, bloom: true, grass: 0.7, fogFar: 380 },
  high: { shadow: 2048, pixelRatio: 2, bloom: true, grass: 1, fogFar: 480 },
};
export const SKY = { horizon: 0xcfe3d8, zenith: 0x4f93d8, ground: 0x8aa58a };

function makeSky(sunDir) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uZenith: { value: new THREE.Color(SKY.zenith) }, uHorizon: { value: new THREE.Color(SKY.horizon) }, uSun: { value: sunDir.clone() },
      uTint: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `varying vec3 vDir; uniform vec3 uZenith, uHorizon, uSun, uTint;
      void main(){ float h = clamp(vDir.y, -0.2, 1.0); float t = pow(max(h,0.0), 0.55);
        vec3 c = mix(uHorizon, uZenith, t); c = mix(c, uHorizon*0.9, smoothstep(0.0,-0.2,vDir.y));
        float s = max(dot(normalize(vDir), uSun), 0.0);
        c += vec3(1.0,0.85,0.6) * (pow(s, 600.0) * 3.0 + pow(s, 12.0) * 0.18);
        // soft streaky clouds
        float cl = smoothstep(0.55, 0.9, sin(vDir.x*7.0 + sin(vDir.z*5.0)*1.5) * sin(vDir.z*9.0 + vDir.x*3.0) * 0.5 + 0.5) * smoothstep(0.02,0.35,vDir.y) * 0.22;
        c = mix(c, vec3(1.0), cl);
        gl_FragColor = vec4(c * uTint, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -10; return mesh;
}

export function createScene(canvas, { quality = 'med' } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY.horizon);
  scene.fog = new THREE.Fog(SKY.horizon, 40, 380);

  const camera = new THREE.PerspectiveCamera(62, (canvas.clientWidth || 16) / (canvas.clientHeight || 9), 0.1, 1600);
  camera.position.set(0, 4, 8);

  const sunDir = new THREE.Vector3(0.55, 0.62, 0.45).normalize(); // toward the sun (three space)
  const sky = makeSky(sunDir); scene.add(sky);
  const hemi = new THREE.HemisphereLight(0xbfdcff, 0x4d6a3a, 0.8); scene.add(hemi);
  // Image-based lighting: soft studio env for PBR speculars/sheen (photoreal look on cartoon shapes). Kept low so the sky/sun lead.
  try { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.35; pm.dispose(); } catch { /* no env */ }
  const sun = new THREE.DirectionalLight(0xfff0d2, 3.1);
  sun.castShadow = true; const sc = sun.shadow.camera; sc.left = -44; sc.right = 44; sc.top = 44; sc.bottom = -44; sc.near = 1; sc.far = 220;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; sun.shadow.radius = 3;
  scene.add(sun, sun.target);

  let composer = null, bloom = null, q = 'med', w = canvas.clientWidth || 1280, h = canvas.clientHeight || 720;
  const tmp = new THREE.Vector3(), SUN_DIST = 110;
  const listeners = [];

  const api = {
    renderer, scene, camera, sun, hemi, sky, fog: scene.fog, composer: null, quality: q, qualityListeners: listeners,
    render() { sky.position.copy(camera.position); if (composer) composer.render(); else renderer.render(scene, camera); },
    resize(nw, nh) {
      w = Math.max(1, nw | 0); h = Math.max(1, nh | 0); renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
    },
    /** Sim (x, y, h) -> keeps the shadow frustum centred on the player, snapped to shadow texels so shadows do not shimmer. */
    setShadowTarget(x, hgt, y) {
      const texel = (2 * sc.right) / sun.shadow.mapSize.x; // metres per shadow texel
      tmp.set(Math.round(x / texel) * texel, hgt, Math.round(-y / texel) * texel);
      sun.target.position.copy(tmp); sun.position.copy(tmp).addScaledVector(sunDir, SUN_DIST);
      sun.target.updateMatrixWorld();
    },
    setQuality(name) {
      const p = QUALITY[name] || QUALITY.med; q = QUALITY[name] ? name : 'med'; api.quality = q; api.qualitySpec = p;
      renderer.setPixelRatio(Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, p.pixelRatio));
      if (sun.shadow.mapSize.x !== p.shadow) { sun.shadow.mapSize.set(p.shadow, p.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
      scene.fog.far = p.fogFar;
      if (p.bloom) {
        if (!composer) {
          composer = new EffectComposer(renderer);
          composer.addPass(new RenderPass(scene, camera));
          bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.35, 0.6, 0.92); composer.addPass(bloom);
          composer.addPass(new OutputPass());
        }
        bloom.strength = q === 'high' ? 0.4 : 0.3; api.composer = composer;
      } else { api.composer = composer = null; }
      api.resize(w, h);
      for (const f of listeners) f(q, p);
    },
    dispose() { renderer.dispose(); },
  };
  api.setShadowTarget(0, 0, 0);
  api.setQuality(quality);
  return api;
}
