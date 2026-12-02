// Minimap: canvas, static background (zones + road) cached offscreen, dynamic layer drawn per update.
import { WORLD, ZONES } from '../core/defs.js';
import { roadX } from '../sim/terrain.js';

export const MINI_RANGE = 40; // enemies within this many metres are shown

/** world (x,y) -> canvas px, square map covering [-half, half]. */
export function toMap(x, y, size, half = WORLD.half) {
  return [((x + half) / (2 * half)) * size, ((half - y) / (2 * half)) * size];
}

export function enemiesNear(snap, range = MINI_RANGE) {
  const p = snap?.player;
  if (!p || !snap.enemies) return [];
  return snap.enemies.filter((e) => Math.hypot(e.x - p.x, e.y - p.y) <= range);
}

const ZCOL = { meadow: '#9be36b', denhill: '#c9a46a', marsh: '#6fbf8f' };
const ECOL = { fox: '#ff7a1a', raccoon: '#4aa3ff', ferret: '#c06bff', boss: '#ff2020' };

function makeCanvas(size) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

export function createMinimap(size = 140) {
  const canvas = makeCanvas(size);
  if (!canvas) return { canvas: null, draw() {} };
  canvas.className = 'mini-canvas';
  const ctx = canvas.getContext('2d');
  const bg = makeCanvas(size);
  const b = bg.getContext('2d');
  b.fillStyle = '#4f9d4a'; b.fillRect(0, 0, size, size);
  const k = size / (2 * WORLD.half);
  for (const z of ZONES) {
    if (!z.r) continue;
    const [cx, cy] = toMap(z.x, z.y, size);
    b.fillStyle = ZCOL[z.id] ?? '#7bc96a';
    b.beginPath(); b.arc(cx, cy, z.r * k, 0, Math.PI * 2); b.fill();
  }
  b.strokeStyle = '#8a8f98'; b.lineWidth = Math.max(3, 8 * k); b.beginPath();
  for (let y = -WORLD.half; y <= WORLD.half; y += 4) {
    const [px, py] = toMap(roadX(y), y, size);
    if (y === -WORLD.half) b.moveTo(px, py); else b.lineTo(px, py);
  }
  b.stroke();

  function draw(snap) {
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(bg, 0, 0);
    if (!snap?.player) return;
    for (const e of enemiesNear(snap)) {
      const [x, y] = toMap(e.x, e.y, size);
      ctx.fillStyle = ECOL[e.kind] ?? '#f33';
      ctx.strokeStyle = '#2a1a0a'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, e.kind === 'boss' ? 7 : 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (snap.boss && snap.boss.state !== 'defeated') {
      const be = snap.enemies?.find((e) => e.kind === 'boss');
      if (be && Math.hypot(be.x - snap.player.x, be.y - snap.player.y) > MINI_RANGE) { // boss beyond range: still pin him
        const [x, y] = toMap(be.x, be.y, size);
        ctx.fillStyle = '#ff2020'; ctx.strokeStyle = '#2a1a0a'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    if (snap.goal) {
      const [gx, gy] = toMap(snap.goal.x, snap.goal.y, size);
      ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#2a1a0a'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(gx, gy - 6); ctx.lineTo(gx + 5, gy); ctx.lineTo(gx, gy + 6); ctx.lineTo(gx - 5, gy);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    const p = snap.player;
    const [px, py] = toMap(p.x, p.y, size);
    ctx.save(); ctx.translate(px, py); ctx.rotate(-p.heading);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2a1a0a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-5, 5); ctx.lineTo(-3, 0); ctx.lineTo(-5, -5); ctx.closePath();
    ctx.fill(); ctx.stroke(); ctx.restore();
  }
  return { canvas, draw };
}
