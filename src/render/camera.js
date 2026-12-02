// Third-person orbit camera rig. Pure math (no three import): `camera` only needs position.set(x,y,z) and lookAt(x,y,z).
// Sim (x, y, h) -> three (x, h, -y). `yaw` = sim heading of camera "forward" (W moves along (cos yaw, sin yaw)).
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createCameraRig(camera, domElement, opts = {}) {
  const rig = {
    yaw: opts.yaw ?? Math.PI / 2, pitch: opts.pitch ?? 0.42, dist: opts.dist ?? 5.5,
    minDist: 2.5, maxDist: 18, minPitch: 0.05, maxPitch: 1.35, sensitivity: 0.0058, invertY: false, lookHeight: 1.1,
    follow: 14, ready: false, locked: false, update, lock, dispose, snap: () => { rig.ready = false; },
  };
  let tx = 0, ty = 0, th = 0, drag = null;

  function look(dx, dy) {
    rig.yaw -= dx * rig.sensitivity;            // drag right -> turn clockwise (forward swings toward the right-hand side)
    rig.pitch = clamp(rig.pitch + (rig.invertY ? -dy : dy) * rig.sensitivity, rig.minPitch, rig.maxPitch);
  }
  const onDown = (e) => {
    if (e.pointerType === 'touch' && domElement.clientWidth && e.clientX < domElement.clientWidth / 2) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try { domElement.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
  };
  const onMove = (e) => {
    if (rig.locked) { look(e.movementX || 0, e.movementY || 0); return; }
    if (!drag || drag.id !== e.pointerId) return;
    look(e.clientX - drag.x, e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY;
  };
  const onUp = (e) => { if (drag && drag.id === e.pointerId) drag = null; };
  const onWheel = (e) => { rig.dist = clamp(rig.dist * Math.exp((e.deltaY || 0) * 0.0012), rig.minDist, rig.maxDist); if (e.preventDefault) e.preventDefault(); };
  const onLockChange = () => { rig.locked = typeof document !== 'undefined' && document.pointerLockElement === domElement; };
  const onCtx = (e) => e.preventDefault && e.preventDefault();

  if (domElement && domElement.addEventListener) {
    domElement.addEventListener('pointerdown', onDown); domElement.addEventListener('pointermove', onMove);
    domElement.addEventListener('pointerup', onUp); domElement.addEventListener('pointercancel', onUp);
    domElement.addEventListener('wheel', onWheel, { passive: false }); domElement.addEventListener('contextmenu', onCtx);
    if (typeof document !== 'undefined') document.addEventListener('pointerlockchange', onLockChange);
  }
  function lock() { try { domElement.requestPointerLock?.(); } catch { /* ignore */ } }
  function dispose() {
    if (!domElement || !domElement.removeEventListener) return;
    domElement.removeEventListener('pointerdown', onDown); domElement.removeEventListener('pointermove', onMove);
    domElement.removeEventListener('pointerup', onUp); domElement.removeEventListener('pointercancel', onUp);
    domElement.removeEventListener('wheel', onWheel); domElement.removeEventListener('contextmenu', onCtx);
    if (typeof document !== 'undefined') document.removeEventListener('pointerlockchange', onLockChange);
  }

  function update(dt, target, heightAt) {
    if (!rig.ready) { tx = target.x; ty = target.y; th = target.h; rig.ready = true; }
    else { const k = 1 - Math.exp(-rig.follow * Math.max(0, dt)); tx += (target.x - tx) * k; ty += (target.y - ty) * k; th += (target.h - th) * k; }
    const cp = Math.cos(rig.pitch), sp = Math.sin(rig.pitch), fx = Math.cos(rig.yaw), fy = Math.sin(rig.yaw);
    // sim-plane camera position, then lift above the terrain
    const cx = tx - fx * rig.dist * cp, cy = ty - fy * rig.dist * cp;
    let ch = th + rig.lookHeight + rig.dist * sp;
    if (heightAt) {
      const floor = heightAt(cx, cy) + 0.5;
      // also check halfway along the boom so hills between us and the bunny do not clip the view
      const mx = (cx + tx) / 2, my = (cy + ty) / 2;
      ch = Math.max(ch, floor, heightAt(mx, my) + 0.4);
    }
    camera.position.set(cx, ch, -cy);
    camera.lookAt(tx, th + rig.lookHeight, -ty);
    if (camera.updateMatrixWorld) camera.updateMatrixWorld();
    return rig;
  }
  return rig;
}
