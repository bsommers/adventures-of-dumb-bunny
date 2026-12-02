// Player (Dumb Bunny) movement, hop, thump, damage, hiding. Pure functions over the plain-data state `s` (see game.js).
import { TUNING, WORLD } from '../core/defs.js';
import { thumpBoss } from './enemies.js';
import { hAt, waterAt, pushOut, hidingAt, burrowAt, zoneAt } from './world.js';

export const HOP_CLEAR = 0.7;      // hop height (m) above which ground attacks / cones pass underneath
const OUT = [0, 0];

export function createPlayer(W, x, y, hp) {
  return { x, y, h: hAt(x, y), jh: 0, vx: 0, vy: 0, vh: 0, heading: 0, hp, maxHp: hp, stamina: TUNING.staminaMax, glow: 0, inv: 0,
    hidden: false, airborne: false, carrying: null, state: 'idle', stateT: 0, zone: zoneAt(x, y), thumpCd: 0, burrowed: false, hiddenT: 0, sprinting: false };
}

export const vulnerable = (p) => p.state !== 'dead' && p.jh < HOP_CLEAR;

export function hurtPlayer(s, c, amount, by, ignoreInv = false) {
  const p = s.player;
  if (s.outcome || p.state === 'dead' || (p.inv > 0 && !ignoreInv)) return false;
  p.hp = Math.max(0, p.hp - amount); p.inv = TUNING.invuln; s.hits++;
  c.emit('hurt', { by, hp: p.hp });
  if (p.hp <= 0) { p.state = 'dead'; p.stateT = 0; s.outcome = { win: false, reason: 'dead' }; c.emit('lose', { t: s.t, hp: 0 }); }
  else { p.state = 'hurt'; p.stateT = 0; }
  return true;
}

export function setState(p, st) { if (p.state !== st) { p.state = st; p.stateT = 0; } }

/** Foot thump: stuns enemies in range; a Ferret facing you (within parryArc) parries instead. */
function doThump(s, c) {
  const p = s.player; let hits = 0;
  p.thumpCd = TUNING.thumpCooldown; setState(p, 'thump'); p.stateT = 0;
  for (const e of s.enemies) {
    const dx = e.x - p.x, dy = e.y - p.y;
    if (dx * dx + dy * dy > TUNING.thumpRadius * TUNING.thumpRadius || e.state === 'stunned') continue;
    if (e.kind === 'boss') { thumpBoss(s, c, e); continue; } // never stunned
    if (e.kind === 'ferret' && e.state !== 'recover' && e.state !== 'parry') {
      let da = Math.atan2(p.y - e.y, p.x - e.x) - e.heading; da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) <= TUNING.ferret.parryArc / 2) { e.state = 'parry'; e.stateT = 0; e.vx = e.vy = 0; c.emit('parry', { id: e.id }); continue; }
    }
    e.state = 'stunned'; e.stateT = 0; e.prev = null; e.alert = 0; hits++;
    c.emit('stun', { id: e.id, kind: e.kind });
  }
  c.emit('thump', { x: p.x, y: p.y, hits });
}

export function stepPlayer(s, c, input, dt) {
  const p = s.player, W = c.W;
  if (p.state === 'dead') return;
  let dx = Number.isFinite(input.dx) ? input.dx : 0, dy = Number.isFinite(input.dy) ? input.dy : 0;
  const len = Math.hypot(dx, dy); if (len > 1) { dx /= len; dy /= len; }
  if (p.glow > 0) { const w = Math.sin(s.t * 7) * 0.45, cs = Math.cos(w), sn = Math.sin(w); const nx = dx * cs - dy * sn; dy = dx * sn + dy * cs; dx = nx; } // wobbly
  p.inv = Math.max(0, p.inv - dt); p.glow = Math.max(0, p.glow - dt); p.thumpCd = Math.max(0, p.thumpCd - dt); p.stateT += dt;
  const moving = len > 0.05;
  const wantSprint = !!input.sprint && moving && p.stamina > 0 && !p.airborne;
  if (wantSprint) { p.stamina = Math.max(0, p.stamina - TUNING.staminaDrain * dt); } else p.stamina = Math.min(TUNING.staminaMax, p.stamina + TUNING.staminaRegen * dt * (moving ? 0.6 : 1));
  p.sprinting = wantSprint;
  let sp = wantSprint ? TUNING.sprintSpeed : TUNING.playerSpeed;
  if (!p.airborne && waterAt(p.x, p.y)) sp *= 0.5;
  if (p.carrying) sp *= 0.92;
  p.vx = dx * sp; p.vy = dy * sp;
  if (moving) p.heading = Math.atan2(dy, dx);
  let nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
  const lim = WORLD.half - 1.5; nx = Math.max(-lim, Math.min(lim, nx)); ny = Math.max(-lim, Math.min(lim, ny));
  pushOut(W, nx, ny, 0.35, OUT); p.x = OUT[0]; p.y = OUT[1];
  // hop
  if (input.jump && !p.airborne && p.state !== 'hurt') { p.airborne = true; p.vh = TUNING.hopVel; c.emit('hop', {}); setState(p, 'hop'); }
  if (p.airborne) {
    p.vh -= TUNING.gravity * dt; p.jh += p.vh * dt;
    if (p.jh <= 0) { p.jh = 0; p.vh = 0; p.airborne = false; c.emit('land', {}); }
  }
  if (input.thump && p.thumpCd <= 0 && !p.airborne) doThump(s, c);
  // hiding: inside a bush, or in a burrow hole
  const bur = !p.airborne && !!burrowAt(W, p.x, p.y, 1.5);
  const hid = !p.airborne && (bur || hidingAt(W, p.x, p.y) === 1);
  p.burrowed = bur;
  if (hid !== p.hidden) { p.hidden = hid; c.emit(hid ? 'hide' : 'unhide', {}); }
  p.hiddenT = hid ? p.hiddenT + dt : 0;
  p.h = hAt(p.x, p.y) + p.jh;
  p.zone = zoneAt(p.x, p.y);
  // state machine (hurt/thump/eat are short)
  if (p.state === 'hurt' && p.stateT > 0.4) p.state = 'idle';
  else if (p.state === 'thump' && p.stateT > 0.4) p.state = 'idle';
  else if (p.state === 'eat' && p.stateT > 0.25) p.state = 'idle';
  if (p.state === 'idle' || p.state === 'run' || p.state === 'sprint' || p.state === 'hop') {
    const next = p.airborne ? 'hop' : !moving ? 'idle' : wantSprint ? 'sprint' : 'run';
    if (next !== p.state) { p.state = next; p.stateT = 0; }
  }
}
