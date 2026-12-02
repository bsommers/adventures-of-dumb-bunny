// Bot: deterministic look-ahead over clones. decide(g) -> {dx, dy, jump?, sprint?, thump?}. It never stalls: every candidate plan is scored on a
// CLONED game after `horizon` ticks, progress toward snapshot().goal is part of the score, so it keeps advancing and only detours around danger.
// (A force-sum bot, goal pull minus hazard push, parks at the equilibrium point and stalls; do not write that.)
// skill: 0 = beeline (ignores hazards: the "novice"), 1 = look-ahead + hop/thump/sprint/hide, 2+ = longer look-ahead.
// 0<skill<1 is humanised: with probability 1-skill a decision is a plain beeline (seeded, deterministic).
import { DT, TUNING } from '../core/defs.js';

const DIRS = (() => { const a = []; for (let i = 0; i < 12; i++) a.push([Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)]); a.push([0, 0]); return a; })();
const near = (v) => Math.round(v * 1e6) / 1e6;
const live = (g) => { const s = g.peek ? g.peek() : null; return s && s.mode === 'open' ? s : null; };

export function createBot({ skill = 1, seed = 1 } = {}) {
  let rs = (seed | 0) || 1; // tiny LCG, independent of the game's rng
  const rand = () => { rs = (Math.imul(rs, 1664525) + 1013904223) | 0; return (rs >>> 0) / 4294967296; };
  const horizon = skill <= 0 ? 0 : Math.round(14 * Math.min(skill, 4) ** 0.8) + 10; // ticks looked ahead per plan
  let hold = null;       // [input, ticksLeft]: commit to a chosen plan for a few ticks (stable, cheap)
  let lastPos = null, lastCheck = 0, unstick = null;
  let refuge = null;     // hiding spot being approached while the fox hunts

  const goalOf = (g) => { const s = live(g); if (s) return { p: s.player, goal: s.goal }; const n = g.snapshot(); return { p: n.player, goal: n.goal }; };
  const beeline = (g) => { const { p, goal } = goalOf(g); const d = Math.hypot(goal.x - p.x, goal.y - p.y) || 1; return { dx: (goal.x - p.x) / d, dy: (goal.y - p.y) / d }; };

  function score(g, plan, ticks, hp0, prog0) {
    const sim = g.clone(), s = live(sim);
    for (let i = 0; i < ticks && !sim.outcome; i++) {
      const inp = i === 0 ? plan : i < ticks / 3 ? { dx: plan.dx, dy: plan.dy, sprint: plan.sprint } : { ...beeline(sim), sprint: plan.sprint };
      sim.update(DT, inp);
    }
    if (sim.outcome?.win) return 1e6 - sim.t;
    if (sim.outcome) return -1e6;
    const p = s ? s.player : sim.snapshot().player, goal = s ? s.goal : sim.snapshot().goal, ch = s?.ch;
    const lost = hp0 - p.hp, prog = ch ? ch.progress - prog0 : 0;
    let v = -lost * 1000 + prog * 600 - Math.hypot(goal.x - p.x, goal.y - p.y);
    if (s) {
      for (const e of s.enemies) if (e.state === 'stunned') v += 8; // a stunned enemy is a tempo win
      if (p.stamina < 20) v -= 6;
      if (plan.thump) v -= 4;            // thump only when it buys something
      if (plan.jump) v -= 1;
    }
    return v;
  }

  function threats(s) {
    const p = s.player; let near = 0, fox = null, parr = false, cone = false, close = false;
    for (const e of s.enemies) {
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (e.kind === 'fox' && e.state !== 'stunned' && e.state !== 'rest' && e.state !== 'roam' && d < 40) fox = e;
      if (d < 12 && e.state !== 'stunned') near++;
      if (d < 7 && e.state !== 'stunned') close = true;
      if (e.kind === 'ferret' && d < 8 && e.state !== 'stunned') parr = true;
    }
    for (const q of s.projectiles) if (q.alive && Math.hypot(q.x - p.x, q.y - p.y) < 14) cone = true;
    return { near, fox, parr, cone, close };
  }

  function nearestRefuge(s, W) {
    const p = s.player; let best = null, bd = 144; // within 12 m
    for (const b of W.bushes) { const d = (b.x - p.x) ** 2 + (b.y - p.y) ** 2; if (d < bd) { bd = d; best = b; } }
    for (const b of W.burrows) { const d = (b.x - p.x) ** 2 + (b.y - p.y) ** 2; if (d < bd) { bd = d; best = b; } }
    return best;
  }

  return {
    skill,
    decide(g) {
      if (horizon === 0 || (skill < 1 && rand() > skill)) { hold = null; return beeline(g); }
      const s = live(g);
      // stuck detection (open world): no progress for 1.5 s -> commit to a random heading for 0.7 s
      if (s) {
        const p = s.player;
        if (s.t - lastCheck >= 1.5) { if (lastPos && Math.hypot(p.x - lastPos.x, p.y - lastPos.y) < 1.0 && !refuge) { const a = rand() * 6.2832; unstick = [{ dx: Math.cos(a), dy: Math.sin(a) }, 42]; } lastPos = { x: p.x, y: p.y }; lastCheck = s.t; }
        if (unstick && unstick[1] > 0) { unstick[1]--; return unstick[0]; }
      }
      if (s && s.ch.kind === 'boss' && !s.ch.done) { const r = bossPlan(s); if (r) return r; }
      if (s) { // hide from the hunting fox: go to the centre of a bush / burrow and wait it out
        const th = threats(s), p = s.player;
        if (th.fox && !(th.fox.state === 'pounce')) {
          const d = Math.hypot(th.fox.x - p.x, th.fox.y - p.y);
          if (d > 6 && (refuge || p.hidden || (d < 22 && (refuge = nearestRefuge(s, g.world))))) {
            if (!refuge) refuge = nearestRefuge(s, g.world);
            if (refuge) {
              const rd = Math.hypot(refuge.x - p.x, refuge.y - p.y);
              if (rd > 0.35) return { dx: (refuge.x - p.x) / rd, dy: (refuge.y - p.y) / rd, sprint: rd > 3 && p.stamina > 25 };
              return { dx: 0, dy: 0 };
            }
          }
        } else if (refuge && !th.fox) refuge = null;
        if (!th.fox) refuge = null;
      }
      if (hold && hold[1] > 0 && !(s && threatActive(s))) { hold[1]--; return hold[0]; }
      const b = beeline(g), s0 = s, hp0 = s0 ? s0.player.hp : g.snapshot().player.hp, prog0 = s0?.ch ? s0.ch.progress : 0;
      const plans = [{ dx: b.dx, dy: b.dy }];
      for (const [dx, dy] of DIRS) plans.push({ dx, dy });
      if (s0) {
        const th = threats(s0), p = s0.player;
        if (th.near || th.cone || th.fox || th.parr) {
          const more = [];
          for (const pl of plans.slice(0, 1 + 12)) more.push({ ...pl, sprint: p.stamina > 25 });
          for (const pl of [plans[0], plans[1], plans[4], plans[7], plans[10]]) { more.push({ ...pl, jump: true }); more.push({ ...pl, jump: true, sprint: p.stamina > 25 }); }
          plans.push(...more);
        }
        if (th.close && p.thumpCd <= 0) for (const pl of [plans[0], { dx: 0, dy: 0 }]) plans.push({ ...pl, thump: true });
      }
      let best = null, bestScore = -Infinity;
      for (const pl of plans) { // beeline first: wins ties, so equal plans keep making progress
        const v = near(score(g, pl, horizon, hp0, prog0));
        if (v > bestScore) { bestScore = v; best = pl; }
      }
      const out = { dx: best.dx, dy: best.dy };
      if (best.sprint) out.sprint = true;
      if (best.jump) out.jump = true;
      if (best.thump) out.thump = true;
      hold = [{ dx: out.dx, dy: out.dy, sprint: out.sprint }, best.jump || best.thump ? 1 : 3];
      return out;
    },
  };
  // Perring Parkway Pete: keep ~8 m away, run from the windup, sidestep + hop the charge, run in and thump while he is winded.
  function bossPlan(s) {
    const p = s.player, b = s.enemies.find((e) => e.kind === 'boss');
    if (!b || b.state === 'taunt' || b.state === 'defeated') return null;
    const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, B = TUNING.boss, sp = p.stamina > 12;
    const away = { dx: ux, dy: uy, sprint: sp };
    if (b.state === 'winded' || b.state === 'hurt') {
      if (b.state === 'winded' && p.thumpCd <= 0 && d < TUNING.thumpRadius - 0.7) return { dx: 0, dy: 0, thump: true };
      if (b.state === 'winded' && p.thumpCd <= B.winded + 0.3 && d > TUNING.thumpRadius - 1.2) return { dx: -ux, dy: -uy, sprint: sp };
      return b.state === 'hurt' ? away : { dx: 0, dy: 0 };
    }
    if (b.state === 'charge') {
      const cr = b.lx * dy - b.ly * dx, side = cr >= 0 ? 1 : -1, along = dx * b.lx + dy * b.ly;
      return { dx: -b.ly * side, dy: b.lx * side, sprint: sp, jump: !p.airborne && along > -1 && along < 7 };
    }
    if (b.state === 'punch') return { ...away, jump: !p.airborne && d < 3.2 && b.stateT > B.punchWindup * 0.5 };
    if (b.state === 'windup' || d < 6) return d > 15 ? { dx: 0, dy: 0 } : away;
    if (d > 9) return { dx: -ux, dy: -uy };
    return { dx: 0, dy: 0 };
  }
  function threatActive(s) { const t = threats(s); return t.near || t.cone || t.fox; }
}
