// Shared definitions: the contract every module imports (see ARCHITECTURE.md). Keep DT/ART/TUNING names: tools depend on them.
// Coordinates: the sim is a 2D ground plane (x = east, y = north) plus a height h from terrain.heightAt(x, y).
// The renderer maps sim (x, y, h) -> three.js (x, h, -y). Units are metres. Headings are radians, 0 = +x (east), CCW positive.
export const DT = 1 / 60;
export const ART = [];

export const WORLD = Object.freeze({
  seed: 1010,          // terrain/layout seed: the world is the same for every game seed
  half: 160,           // playable square is [-half, half] on x and y; a mountain rim rises past `rimStart`
  rimStart: 140,
  waterLevel: -0.35,   // marsh ponds: h below this is water (bunny wades slowly; no drowning)
});

export const TUNING = Object.freeze({
  playerSpeed: 5,        // walk m/s (the generic botplay tests rely on this name)
  sprintSpeed: 8.5,
  staminaMax: 100, staminaDrain: 28, staminaRegen: 18,   // per second
  playerHp: 5,
  hopVel: 6.5, gravity: 18,          // hop = jump; airborne bunny cannot be touched by ground enemies below h+0.9
  thumpRadius: 4.5, thumpCooldown: 3, stunTime: 3,       // foot thump stuns enemies in range (a Fencing Ferret parries from the front)
  hitRadius: 0.6, goalRadius: 0.7, carrotRadius: 0.9,
  invuln: 1.2,
  glowTime: 8,           // radioactive carrot: -1 hp, glowing (fox sees you from 3x range) and wobbly controls for glowTime s
  hideRadiusBonus: 0.0,  // inside a bush/tall grass you are `hidden`: fox/raccoon/ferret lose track unless within 2 m
  // enemies
  raccoon: { speed: 3.2, chaseSpeed: 4.6, sight: 14, coneEvery: 2.2, coneSpeed: 11, coneRange: 18, damage: 1 },
  ferret: { speed: 3.0, lungeSpeed: 12, lungeTime: 0.35, lungeRange: 5, lungeCooldown: 2.5, sight: 12, parryArc: 1.6, damage: 1 },
  fox: { speed: 4.2, huntSpeed: 7.6, pounceRange: 4, pounceSpeed: 13, sight: 18, smell: 40, damage: 2, giveUp: 9, restTime: 6 },
  // Perring Parkway Pete, the big boss (ch6). Only a thump while he is `winded` (after a missed charge) hurts him.
  boss: { hp: 3, arenaR: 26, wakeRange: 22, speed: 2.6, windup: 0.7, chargeSpeed: 13, chargeTime: 1.1, chargeRange: 16,
          winded: 2.2, punchRange: 1.9, punchWindup: 0.45, punchCooldown: 1.6, hurtTime: 0.7, damage: 1, enrageHp: 1, enrageMul: 1.25 },
});

// Fixed world layout (sim + render + minimap share it). Zone centres/radii in sim coords.
export const ZONES = Object.freeze([
  { id: 'meadow', name: 'Mowed Meadow', x: 0, y: 0, r: 34 },
  { id: 'denhill', name: "Fox Den Hill", x: 10, y: 112, r: 32 },
  { id: 'marsh', name: 'Glowbog Marsh', x: -88, y: -72, r: 44 },
  { id: 'parkway', name: 'The Parkway', x: 82, y: 0, r: 0 },   // a band along roadX(y); see terrain.js
  { id: 'forest', name: 'Bramblewood Forest', x: 0, y: 0, r: 0 }, // everything else
]);

// Chapters: the open world's quest chain. A level JSON names the chapters it plays (botplay plays one; the browser campaign plays all).
// objective kinds: 'carrots' (eat `count` good carrots inside zone), 'reach' (stand at x,y), 'golden' (grab the golden carrot at x,y and
// bring it back to the burrow at 0,0), 'boss' (defeat Perring Parkway Pete in his arena at x,y). spawns: what the chapter adds to the world when it starts.
export const CHAPTERS = Object.freeze([
  { id: 'ch1', title: 'Breakfast in the Mowed Meadow', zone: 'meadow', objective: { kind: 'carrots', count: 8 },
    spawns: { good: 14, radioactive: 7, ferret: 1, raccoon: 0, fox: 0 }, hint: 'Eat 8 good carrots. The glowing green ones are radioactive!' },
  { id: 'ch2', title: 'Into Bramblewood', zone: 'forest', objective: { kind: 'carrots', count: 6 },
    spawns: { good: 12, radioactive: 8, ferret: 2, raccoon: 0, fox: 1 }, hint: 'The Fox has your scent. Hide in bushes, thump to stun.' },
  { id: 'ch3', title: 'Perring Parkway', zone: 'parkway', objective: { kind: 'carrots', count: 6 },
    spawns: { good: 10, radioactive: 6, ferret: 1, raccoon: 3, fox: 1 }, hint: 'Pete’s raccoon gang throws traffic cones. Hop over them!' },
  { id: 'ch4', title: 'The Glowbog', zone: 'marsh', objective: { kind: 'carrots', count: 5 },
    spawns: { good: 7, radioactive: 16, ferret: 2, raccoon: 0, fox: 1 }, hint: 'Almost everything here glows. Look closely.' },
  { id: 'ch5', title: 'The Golden Carrot', zone: 'denhill', objective: { kind: 'golden', x: 10, y: 122, homeX: 0, homeY: 0 },
    spawns: { good: 6, radioactive: 6, ferret: 2, raccoon: 1, fox: 1 }, hint: 'Steal the Golden Carrot from the Fox Den and run home!' },
  { id: 'ch6', title: 'Showdown on Perring Parkway', zone: 'parkway', objective: { kind: 'boss', x: 69.3, y: -30 },
    spawns: { good: 4, radioactive: 2, ferret: 0, raccoon: 2, fox: 0 },
    hint: 'Perring Parkway Pete wants your carrots. Dodge his charge, then thump him while he is winded!' },
]);

export const ENEMY_NAMES = Object.freeze({ raccoon: 'Parkway Raccoon', ferret: 'Fencing Ferret', fox: 'The Fox', boss: 'Perring Parkway Pete' });
