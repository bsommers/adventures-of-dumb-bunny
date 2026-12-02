// Touch controls: virtual joystick (left), hop / thump / sprint buttons (right). Screen-space output; main rotates it.
export function joyVector(ox, oy, x, y, radius = 52) {
  let dx = (x - ox) / radius, dy = -(y - oy) / radius; // screen up = +dy
  const m = Math.hypot(dx, dy);
  if (m > 1) { dx /= m; dy /= m; }
  if (m < 0.12) { dx = 0; dy = 0; }
  return { dx, dy };
}

export function createTouch(root) {
  const state = { dx: 0, dy: 0, sprint: false, jumpEdge: false, thumpEdge: false };
  const out = { dx: 0, dy: 0, jump: false, sprint: false, thump: false };
  const input = () => {
    out.dx = state.dx; out.dy = state.dy; out.sprint = state.sprint;
    out.jump = state.jumpEdge; out.thump = state.thumpEdge;
    state.jumpEdge = state.thumpEdge = false; // edge-triggered: consumed once read
    return out;
  };
  if (typeof document === 'undefined') return { el: null, input, show() {} };
  const el = document.createElement('div');
  el.className = 'touch';
  el.innerHTML = '<div class="joy"><div class="knob"></div></div><div class="tbtns">' +
    '<button class="tb sprint" type="button">RUN</button><button class="tb thump" type="button">THUMP</button>' +
    '<button class="tb hop" type="button">HOP</button></div>';
  root.appendChild(el);
  const joy = el.querySelector('.joy'), knob = el.querySelector('.knob');
  let jid = null, origin = null;
  const move = (e) => {
    const v = joyVector(origin.x, origin.y, e.clientX, e.clientY);
    state.dx = v.dx; state.dy = v.dy;
    knob.style.transform = `translate(${v.dx * 40}px,${-v.dy * 40}px)`;
  };
  joy.addEventListener('pointerdown', (e) => {
    e.preventDefault(); jid = e.pointerId; joy.setPointerCapture?.(jid);
    const r = joy.getBoundingClientRect(); origin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    move(e);
  });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === jid) move(e); });
  const end = (e) => {
    if (e.pointerId !== jid) return;
    jid = null; state.dx = state.dy = 0; knob.style.transform = '';
  };
  joy.addEventListener('pointerup', end); joy.addEventListener('pointercancel', end);
  const bind = (sel, down, up) => {
    const b = el.querySelector(sel);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.classList.add('on'); down(); });
    const u = () => { b.classList.remove('on'); up?.(); };
    b.addEventListener('pointerup', u); b.addEventListener('pointercancel', u); b.addEventListener('pointerleave', u);
  };
  bind('.hop', () => { state.jumpEdge = true; });
  bind('.thump', () => { state.thumpEdge = true; });
  bind('.sprint', () => { state.sprint = true; }, () => { state.sprint = false; });
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const show = (on) => { el.style.display = on ? '' : 'none'; };
  show(coarse || 'ontouchstart' in globalThis);
  // a first touch anywhere reveals the controls on hybrid devices
  globalThis.addEventListener?.('touchstart', () => show(true), { once: true, passive: true });
  return { el, input, show };
}
