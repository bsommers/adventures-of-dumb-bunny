// Enemy AI + projectiles: Parkway Pete (patrol/chase/throw cones), Parring (patrol/chase/lunge/parry/recover), The Fox
// (roam/stalk/hunt/pounce/rest). All pure functions over plain state `s`; context `c = {W, emit}`.
import { TUNING } from '../core/defs.js';
import { hAt, pushOut, rnd, samplePoint, zoneAt, roadX } from './world.js';
import { PARKWAY_BAND } from './terrain.js';
import { hurtPlayer, vulnerable } from './player.js';

const OUT = [0, 0];
const HIDE_D = { fox: 1.2, pete: 2, parring: 2 };
const TWO_PI = Math.PI * 2;

let _id = 0; // ids are per-game via s.nextId
export function createEnemy(s, kind, x, y, extra = {}) {
  const e = { id: s.nextId++, kind, x, y, h: hAt(x, y), heading: rnd(s) * TWO_PI, speed: 0, state: kind === 'fox' ? 'roam' : 'patrol', stateT: 0, alert: 0, stunned: false,
    home: { x, y }, wp: null, wpT: 0, cd: 1 + rnd(s), seeT: 99, last: null, aT: 1 + rnd(s), dir: rnd(s) < 0.5 ? -1 : 1, lx: 0, ly: 0, hitDone: false, ...extra };
  return e;
}

/** Spawn the enemies a chapter adds. `zone` = chapter zone id. */
export function spawnEnemies(s, spawns, zone) {
  const p = s.player;
  for (let i = 0; i < (spawns.pete || 0); i++) {
    const n = spawns.pete, y = n === 1 ? (rnd(s) * 2 - 1) * 80 : -90 + (180 * i) / (n - 1), lane = (rnd(s) * 2 - 1) * 5;
    const e = createEnemy(s, 'pete', roadX(y) + lane, y, { lane, y0: Math.max(-125, y - 40), y1: Math.min(125, y + 40) });
    s.enemies.push(e);
  }
  for (let i = 0; i < (spawns.parring || 0); i++) {
    const z = zone === 'parkway' ? 'parkway' : zone, q = samplePoint(s, z, p.x, p.y, 16);
    s.enemies.push(createEnemy(s, 'parring', q.x, q.y, { zoneId: zoneAt(q.x, q.y) }));
  }
  for (let i = 0; i < (spawns.fox || 0); i++) {
    const q = zone === 'denhill' ? samplePoint(s, 'denhill', p.x, p.y, 25) : samplePoint(s, zone === 'meadow' ? 'forest' : zone, p.x, p.y, 45);
    s.enemies.push(createEnemy(s, 'fox', q.x, q.y));
  }
}

function seesP(s, e, range) {
  const p = s.player; if (p.state === 'dead') return false;
  const dx = p.x - e.x, dy = p.y - e.y, d2 = dx * dx + dy * dy;
  if (d2 > range * range) return false;
  const hd = HIDE_D[e.kind]; return !p.hidden || d2 < hd * hd;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function turn(e, ang, dt) {
  let d = ang - e.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
  const m = 14 * dt; e.heading += Math.abs(d) < m ? d : Math.sign(d) * m;
}
/** Move toward (tx,ty) at spd; returns false if blocked by a zone/band lock. */
function moveTo(s, c, e, tx, ty, spd, dt, lock) {
  const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy);
  if (d < 1e-4) { e.speed = 0; return true; }
  const st = Math.min(d, spd * dt), ang = Math.atan2(dy, dx);
  let nx = e.x + (dx / d) * st, ny = e.y + (dy / d) * st;
  pushOut(c.W, nx, ny, 0.45, OUT); nx = OUT[0]; ny = OUT[1];
  const bs = c.W.burrows;
  for (let i = 0; i < bs.length; i++) { const b = bs[i], bx = nx - b.x, by = ny - b.y, bd = Math.hypot(bx, by); if (bd < 1.7) { const k = bd < 1e-6 ? 1 : 1.7 / bd; nx = b.x + (bd < 1e-6 ? 1.7 : bx * k); ny = b.y + (bd < 1e-6 ? 0 : by * k); } }
  if (lock) {
    if (lock === 'band') { const rx = roadX(ny), off = nx - rx, lim = PARKWAY_BAND - 1; if (off > lim) nx = rx + lim; else if (off < -lim) nx = rx - lim; }
    else if (zoneAt(nx, ny) !== lock) { e.speed = 0; return false; }
  }
  e.x = nx; e.y = ny; e.speed = spd; turn(e, ang, dt); return true;
}
function stand(e, dt, faceX, faceY) { e.speed = 0; if (faceX !== undefined) turn(e, Math.atan2(faceY - e.y, faceX - e.x), dt); }
function setState(e, st) { e.state = st; e.stateT = 0; }
function alertOn(s, c, e) { if (e.alert < 0.5) c.emit('alert', { id: e.id, kind: e.kind }); e.alert = 1; }

function stepPete(s, c, e, dt, dm) {
  const P = TUNING.pete, p = s.player;
  const inBand = Math.abs(p.x - roadX(p.y)) < PARKWAY_BAND + 2;
  const see = inBand && seesP(s, e, P.sight * dm.sight);
  if (see) e.seeT = 0; else e.seeT += dt;
  if (e.state === 'stunned') { stand(e, dt); if (e.stateT > TUNING.stunTime) { setState(e, 'patrol'); e.stunned = false; } return; }
  if (e.state === 'patrol') {
    e.alert = Math.max(0, e.alert - dt * 0.5);
    e.y += 0; // patrol along the road centre +- lane
    const ny = e.y + e.dir * P.speed * dm.spd * dt;
    if (ny > e.y1) e.dir = -1; else if (ny < e.y0) e.dir = 1;
    moveTo(s, c, e, roadX(e.y + e.dir * 3) + e.lane, e.y + e.dir * 3, P.speed * dm.spd, dt, 'band');
    if (see) { setState(e, 'chase'); alertOn(s, c, e); e.aT = Math.min(e.aT, P.coneEvery * 0.4); }
    return;
  }
  const d = dist(e, p);
  if (e.state === 'chase') {
    if (e.seeT > 3.5) { setState(e, 'patrol'); return; }
    if (d > 9) moveTo(s, c, e, p.x, p.y, P.chaseSpeed * dm.spd, dt, 'band'); else stand(e, dt, p.x, p.y);
    e.aT -= dt;
    if (e.aT <= 0 && see && d < P.coneRange * 0.9 && d > 3) { setState(e, 'throw'); e.lx = p.x; e.ly = p.y; }
    return;
  }
  if (e.state === 'throw') {
    stand(e, dt, e.lx, e.ly);
    if (e.stateT >= 0.35) {
      const dx = e.lx - e.x, dy = e.ly - e.y, dd = Math.hypot(dx, dy) || 1, id = s.nextId++;
      s.projectiles.push({ id, kind: 'cone', x: e.x, y: e.y, h: e.h + 1.2, z: 1.2, vx: (dx / dd) * P.coneSpeed, vy: (dy / dd) * P.coneSpeed, vh: 3, alive: true, dist: 0 });
      c.emit('cone', { id }); e.aT = P.coneEvery * dm.every; setState(e, 'chase');
    }
  }
}

function stepParring(s, c, e, dt, dm) {
  const P = TUNING.parring, p = s.player;
  const see = seesP(s, e, P.sight * dm.sight);
  if (see) e.seeT = 0; else e.seeT += dt;
  e.cd = Math.max(0, e.cd - dt);
  const lock = e.zoneId === 'forest' ? null : e.zoneId; // forest is "everything else": never lock it
  if (e.state === 'stunned') { stand(e, dt); if (e.stateT > TUNING.stunTime) { setState(e, 'patrol'); e.stunned = false; } return; }
  if (e.state === 'parry') { stand(e, dt, p.x, p.y); if (e.stateT > 0.5) setState(e, 'recover'); return; }
  if (e.state === 'recover') { stand(e, dt); if (e.stateT > 0.9) setState(e, see ? 'chase' : 'patrol'); return; }
  if (e.state === 'patrol') {
    e.alert = Math.max(0, e.alert - dt * 0.5); e.wpT -= dt;
    if (!e.wp || e.wpT <= 0 || dist(e, e.wp) < 0.8) {
      const a = rnd(s) * TWO_PI, r = 3 + rnd(s) * 9; e.wp = { x: e.home.x + Math.cos(a) * r, y: e.home.y + Math.sin(a) * r }; e.wpT = 5 + rnd(s) * 4;
    }
    if (!moveTo(s, c, e, e.wp.x, e.wp.y, P.speed * dm.spd, dt, lock)) e.wpT = 0;
    if (see) { setState(e, 'chase'); alertOn(s, c, e); }
    return;
  }
  const d = dist(e, p);
  if (e.state === 'chase') {
    if (e.seeT > 4) { setState(e, 'patrol'); return; }
    moveTo(s, c, e, p.x, p.y, P.speed * 1.35 * dm.spd, dt, lock);
    if (see && e.cd <= 0 && d < P.lungeRange * 0.85 && vulnerable(p)) { setState(e, 'lunge'); e.hitDone = false; }
    return;
  }
  if (e.state === 'lunge') {
    const tele = 0.3;
    if (e.stateT < tele) { stand(e, dt, p.x, p.y); e.lx = Math.cos(e.heading); e.ly = Math.sin(e.heading); return; }
    const t = e.stateT - tele;
    if (t < P.lungeTime) {
      moveTo(s, c, e, e.x + e.lx, e.y + e.ly, P.lungeSpeed * dm.spd, dt, lock);
      if (!e.hitDone && vulnerable(p) && dist(e, p) < TUNING.hitRadius + 0.5) { e.hitDone = true; hurtPlayer(s, c, P.damage, 'parring'); }
    } else { e.cd = P.lungeCooldown; setState(e, 'recover'); }
  }
}

function stepFox(s, c, e, dt, dm) {
  const F = TUNING.fox, p = s.player, H = c.W.half;
  const sightR = F.sight * dm.sight * (p.glow > 0 ? 3 : 1);
  const see = seesP(s, e, sightR);
  if (see) { e.seeT = 0; e.last = { x: p.x, y: p.y }; } else e.seeT += dt;
  e.cd = Math.max(0, e.cd - dt);
  const d = dist(e, p);
  if (e.state === 'stunned') { stand(e, dt); if (e.stateT > TUNING.stunTime) { setState(e, 'roam'); e.stunned = false; e.alert = 0.3; } return; }
  if (e.state === 'rest') { stand(e, dt); if (e.stateT > e.restFor) { setState(e, 'roam'); e.alert = 0; } return; }
  if (e.state === 'roam') {
    e.alert = Math.max(0, e.alert - dt * 0.5); e.wpT -= dt;
    const scent = p.state !== 'dead' && d < F.smell && p.hiddenT < F.giveUp;
    if (scent && !p.hidden) { e.wp = { x: p.x, y: p.y }; e.wpT = 0.5; }
    else if (!e.wp || e.wpT <= 0 || dist(e, e.wp) < 1.5) { e.wp = { x: (rnd(s) * 2 - 1) * (H - 20), y: (rnd(s) * 2 - 1) * (H - 20) }; e.wpT = 10; }
    if (!moveTo(s, c, e, e.wp.x, e.wp.y, F.speed * dm.spd, dt, null)) e.wpT = 0;
    if (see) { setState(e, 'stalk'); alertOn(s, c, e); }
    return;
  }
  if (e.state === 'stalk') {
    e.alert = Math.min(1, e.alert + dt);
    if (e.seeT > 2) { setState(e, 'roam'); return; }
    moveTo(s, c, e, (e.last ?? p).x, (e.last ?? p).y, F.speed * 1.25 * dm.spd, dt, null);
    if (e.stateT > 0.9 || d < F.pounceRange * 1.5) { setState(e, 'hunt'); c.emit('fox-howl', { id: e.id }); }
    return;
  }
  if (e.state === 'hunt') {
    e.alert = 1;
    const lost = p.state === 'dead' || (p.hiddenT > F.giveUp) || (!see && e.seeT > F.giveUp) || d > F.smell * 1.5;
    if (lost) { setState(e, 'roam'); e.alert = 0.2; e.last = null; return; }
    const tgt = see ? p : (e.last ?? p);
    if (dist(e, tgt) > 0.8) moveTo(s, c, e, tgt.x, tgt.y, F.huntSpeed * dm.spd, dt, null); else stand(e, dt);
    if (see && e.cd <= 0 && d < F.pounceRange && vulnerable(p)) { setState(e, 'pounce'); e.hitDone = false; e.cd = 0.5; }
    return;
  }
  if (e.state === 'pounce') {
    const wind = 0.35;
    if (e.stateT < wind) { stand(e, dt, p.x, p.y); e.lx = Math.cos(e.heading); e.ly = Math.sin(e.heading); return; }
    const t = e.stateT - wind;
    if (t < 0.4) {
      moveTo(s, c, e, e.x + e.lx, e.y + e.ly, F.pounceSpeed * dm.spd, dt, null);
      if (!e.hitDone && vulnerable(p) && dist(e, p) < TUNING.hitRadius + 0.6) { e.hitDone = true; hurtPlayer(s, c, F.damage, 'fox'); }
    } else { e.restFor = e.hitDone ? F.restTime : F.restTime * 0.4; setState(e, 'rest'); }
  }
}

export function stepEnemies(s, c, dt) {
  const dm = s.dm;
  for (let i = 0; i < s.enemies.length; i++) {
    const e = s.enemies[i];
    e.stateT += dt;
    e.stunned = e.state === 'stunned';
    if (e.kind === 'pete') stepPete(s, c, e, dt, dm); else if (e.kind === 'parring') stepParring(s, c, e, dt, dm); else stepFox(s, c, e, dt, dm);
    e.stunned = e.state === 'stunned';
    e.h = hAt(e.x, e.y);
  }
}

const CONE_G = 18, CONE_BOUNCE = 0.45;
export function stepProjectiles(s, c, dt) {
  const p = s.player, ps = s.projectiles;
  for (let i = ps.length - 1; i >= 0; i--) {
    const q = ps[i];
    if (!q.alive) { ps.splice(i, 1); continue; }
    q.x += q.vx * dt; q.y += q.vy * dt; q.dist += TUNING.pete.coneSpeed * dt;
    q.vh -= CONE_G * dt; q.z += q.vh * dt;
    if (q.z <= 0) { q.z = 0; q.vh = -q.vh * CONE_BOUNCE; if (q.vh < 1.2) q.vh = 0; }
    q.h = hAt(q.x, q.y) + q.z;
    if (q.dist > TUNING.pete.coneRange || c.W._blocked(q.x, q.y, 0.15)) { q.alive = false; continue; }
    if (vulnerable(p) && p.state !== 'dead' && q.z < 1.1 && Math.hypot(q.x - p.x, q.y - p.y) < TUNING.hitRadius + 0.25) {
      if (hurtPlayer(s, c, TUNING.pete.damage, 'pete')) q.alive = false;
    }
  }
}
