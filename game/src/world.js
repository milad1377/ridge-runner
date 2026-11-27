// Ridge Runner — the valley, the airstrip, the ring course and the flight
// model. One module owns the whole simulation: the ground under the plane,
// where the rings hang, and what a second of flying does to the plane.

import { WORLD, PLANE, GAME, STEP } from './config.js';
import { makeNoise, makeRng } from './random.js';

export const EVENT_RING = 1;
export const EVENT_CRASH = 2;
export const EVENT_LANDED = 4;
export const EVENT_OVER = 8;
export const EVENT_FUEL_EMPTY = 16;

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_CRASHED = 'crashed';
export const SCREEN_LANDED = 'landed';
export const SCREEN_OVER = 'over';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** The airstrip: a flat strip the valley is levelled around. */
export const RUNWAY = {
  x: 0,
  z: 60,
  /** Heading of the strip, radians; 0 is north, toward -z. */
  heading: 0,
  length: 520,
  width: 34,
  elevation: WORLD.fieldElevation,
};

/** Waypoints of the ring course, in order (x, z). Heights are set from the ground. */
const COURSE = [
  [0, -520],
  [-380, -980],
  [-720, -1420],
  [-320, -1750],
  [420, -1520],
  [920, -920],
  [1180, -220],
  [620, 320],
];

/** Build the heightmap for a seed: mountains at the sides, a valley floor, a lake, a flat strip. */
function buildHeights(seed) {
  const n = WORLD.cells;
  const size = WORLD.size;
  const half = size / 2;
  const fbm = makeNoise(seed);
  const heights = new Float32Array((n + 1) * (n + 1));
  const lakeX = 1250;
  const lakeZ = 850;
  for (let j = 0; j <= n; j += 1) {
    for (let i = 0; i <= n; i += 1) {
      const x = (i / n) * size - half;
      const z = (j / n) * size - half;
      const side = clamp(Math.abs(x) / 1500, 0, 1);
      const mountain = smoothstep(0.22, 1, side);
      const north = smoothstep(0.25, 1, clamp(-z / 1800, 0, 1));
      let h = WORLD.fieldElevation
        + mountain * 400
        + north * 170
        + fbm(x * 0.0011, z * 0.0011, 4) * 150 * (0.25 + mountain)
        + fbm(x * 0.005, z * 0.005, 3) * 22;
      // The lake: a bowl sunk below the waterline in the east.
      const lakeD = Math.hypot(x - lakeX, z - lakeZ);
      const lake = smoothstep(520, 320, lakeD);
      h = h * (1 - lake) + (WORLD.waterLevel - 12) * lake;
      // The strip: level ground around the runway, feathered at the edges.
      const dx = Math.abs(x - RUNWAY.x);
      const dz = Math.abs(z - RUNWAY.z);
      const strip = smoothstep(340, 180, Math.max(dx - RUNWAY.width / 2 - 90, dz - RUNWAY.length / 2 - 90));
      h = h * (1 - strip) + WORLD.fieldElevation * strip;
      heights[j * (n + 1) + i] = h;
    }
  }
  return heights;
}

function buildTrees(seed, heights) {
  const rng = makeRng(seed + 77);
  const trees = [];
  const n = WORLD.cells;
  const size = WORLD.size;
  const half = size / 2;
  for (let t = 0; t < 220; t += 1) {
    const x = (rng() * 2 - 1) * (half - 120);
    const z = (rng() * 2 - 1) * (half - 120);
    const h = heightAt(heights, x, z);
    if (h < WORLD.fieldElevation + 4 || h > 300) continue;
    if (Math.abs(x - RUNWAY.x) < 160 && Math.abs(z - RUNWAY.z) < 420) continue;
    if (Math.hypot(x - 1250, z - 850) < 560) continue;
    trees.push({ x, z, y: h, size: 9 + rng() * 9 });
    if (trees.length >= 150) break;
  }
  return trees;
}

export function heightAt(heights, x, z) {
  const n = WORLD.cells;
  const size = WORLD.size;
  const half = size / 2;
  const gx = clamp((x + half) / size, 0, 1) * n;
  const gz = clamp((z + half) / size, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(gx));
  const j = Math.min(n - 1, Math.floor(gz));
  const fx = gx - i;
  const fz = gz - j;
  const w = n + 1;
  const a = heights[j * w + i];
  const b = heights[j * w + i + 1];
  const c = heights[(j + 1) * w + i];
  const d = heights[(j + 1) * w + i + 1];
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fz);
}

function buildRings(heights) {
  const rings = [];
  for (let i = 0; i < COURSE.length; i += 1) {
    const [x, z] = COURSE[i];
    const ground = heightAt(heights, x, z);
    // The ring hangs above the ground, higher over the ridges, lower over the lake.
    const clearance = ground < WORLD.waterLevel + 10 ? 70 : 95;
    const y = ground + clearance;
    // The ring faces the way the course runs into it.
    const prev = i === 0 ? [RUNWAY.x, RUNWAY.z + 200] : COURSE[i - 1];
    const dx = x - prev[0];
    const dz = z - prev[1];
    const facing = Math.atan2(dx, -dz);
    rings.push({ x, y, z, radius: GAME.ringRadius, facing, hit: false, index: i });
  }
  return rings;
}

export function createWorld(seed) {
  const heights = buildHeights(seed);
  const world = {
    seed,
    heights,
    trees: buildTrees(seed, heights),
    rings: buildRings(heights),
    plane: null,
    screen: SCREEN_TITLE,
    score: 0,
    timeLeft: GAME.timeLimit,
    ringsHit: 0,
    message: '',
    best: 0,
    /** True once the plane has left the ground on this sortie. */
    airborne: false,
  };
  resetWorld(world);
  return world;
}

export function resetWorld(world) {
  world.plane = {
    x: RUNWAY.x,
    y: RUNWAY.elevation + 1.2,
    z: RUNWAY.z + 210,
    heading: RUNWAY.heading,
    pitch: 0,
    roll: 0,
    speed: 0,
    throttle: 0,
    fuel: PLANE.startFuel,
    verticalSpeed: 0,
    onGround: true,
  };
  for (const ring of world.rings) ring.hit = false;
  world.score = 0;
  world.timeLeft = GAME.timeLimit;
  world.ringsHit = 0;
  world.screen = SCREEN_TITLE;
  world.message = '';
  world.airborne = false;
}

/** The next ring still to fly through, or null when the course is done. */
export function nextRing(world) {
  for (const ring of world.rings) if (!ring.hit) return ring;
  return null;
}

/** Distance from the plane to the ground, in world units. */
export function groundClearance(world) {
  const p = world.plane;
  return p.y - heightAt(world.heights, p.x, p.z);
}

function ringCrossed(world, ring, prevPos) {
  const p = world.plane;
  // The ring's plane: its normal is the course direction through it.
  const nx = Math.sin(ring.facing);
  const nz = -Math.cos(ring.facing);
  const dNow = (p.x - ring.x) * nx + (p.z - ring.z) * nz;
  const dPrev = (prevPos.x - ring.x) * nx + (prevPos.z - ring.z) * nz;
  if (dNow === 0 || (dNow > 0) === (dPrev > 0)) return false;
  const dy = p.y - ring.y;
  const dx = p.x - ring.x;
  const dz = p.z - ring.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  return dist < ring.radius;
}

/**
 * Advance the simulation one fixed step. `input` is { pitch, roll, throttle,
 * brake } with each in [-1, 1] (throttle 0..1). Returns an event bitmask.
 */
export function stepWorld(world, input, dt = STEP) {
  const p = world.plane;
  let events = 0;
  if (world.screen !== SCREEN_PLAY) return events;

  const prevPos = { x: p.x, y: p.y, z: p.z };
  const prevThrottle = p.throttle;

  // Throttle: the lever follows the stick, and the tank empties as it burns.
  const wantThrottle = clamp(input.throttle, 0, 1);
  p.throttle += clamp(wantThrottle - p.throttle, -PLANE.throttleRate * dt, PLANE.throttleRate * dt);
  if (p.fuel <= 0) {
    p.throttle = 0;
    if (prevThrottle > 0) events |= EVENT_FUEL_EMPTY;
  }
  p.fuel = Math.max(0, p.fuel - PLANE.fuelBurn * p.throttle * dt);

  // Attitude: the stick banks and pitches, and the plane eases level hands-off.
  const rollAuthority = p.speed > PLANE.stallSpeed ? 1 : 0.45;
  p.roll += input.roll * PLANE.rollRate * rollAuthority * dt;
  p.roll = clamp(p.roll, -1.2, 1.2);
  p.roll -= p.roll * PLANE.rollDamping * dt * (input.roll === 0 ? 1 : 0.25);
  p.pitch += input.pitch * PLANE.pitchRate * rollAuthority * dt;
  p.pitch = clamp(p.pitch, -0.6, 0.6);
  p.pitch -= p.pitch * PLANE.pitchDamping * dt * (input.pitch === 0 ? 1 : 0.2);

  // Turning: a banked wing pulls the nose around, faster at speed.
  // Banking right (right wing down) turns the nose right: heading grows.
  p.heading += Math.sin(p.roll) * PLANE.turnRate * clamp(p.speed / PLANE.maxSpeed, 0.25, 1) * dt * 2.2;

  // Speed: the engine pulls toward the throttle's speed; climbing costs speed, diving gains it.
  // The airframe has momentum, so the speed eases there over a few seconds.
  const targetSpeed = p.throttle * PLANE.maxSpeed;
  const climbCost = Math.sin(p.pitch) * 26;
  p.speed += ((targetSpeed - climbCost) - p.speed) * clamp(0.35 * dt, 0, 1);
  p.speed = clamp(p.speed, 0, PLANE.maxSpeed * 1.15);
  if (input.brake > 0 && p.onGround) p.speed = Math.max(0, p.speed - 55 * dt);

  // Motion: forward along the nose, plus a sink when the wing is not flying.
  const cp = Math.cos(p.pitch);
  const fx = Math.sin(p.heading) * cp;
  const fy = Math.sin(p.pitch);
  const fz = -Math.cos(p.heading) * cp;
  p.x += fx * p.speed * dt;
  p.z += fz * p.speed * dt;
  let vy = fy * p.speed;
  if (p.speed < PLANE.stallSpeed && !p.onGround) vy -= (PLANE.stallSpeed - p.speed) * 0.55;
  p.verticalSpeed = vy;
  p.y += vy * dt;

  // The clock runs out.
  world.timeLeft -= dt;
  if (world.timeLeft <= 0) {
    world.timeLeft = 0;
    world.screen = SCREEN_OVER;
    world.message = 'Out of time — the sortie is over.';
    return events | EVENT_OVER;
  }

  // Rings: crossing the next ring's plane inside its circle scores.
  const ring = nextRing(world);
  if (ring && ringCrossed(world, ring, prevPos)) {
    ring.hit = true;
    world.ringsHit += 1;
    world.score += GAME.ringPoints;
    events |= EVENT_RING;
    if (world.ringsHit === GAME.ringCount) {
      world.message = 'Course complete — bring her home to the strip.';
    }
  }

  // The ground: a gentle touchdown on the strip is a landing, anything else is a crash.
  // A plane already rolling on the strip stays there until it is fast enough to lift off.
  const ground = heightAt(world.heights, p.x, p.z);
  const overRunway = Math.abs(p.x - RUNWAY.x) < RUNWAY.width / 2 + 6
    && Math.abs(p.z - RUNWAY.z) < RUNWAY.length / 2 + 10;
  if (p.y <= ground + 1.2) {
    p.y = ground + 1.2;
    if (p.onGround) {
      // Rolling: the strip holds the plane up, and a fast pull lifts it off.
      if (p.speed > 34 && p.pitch > 0.08) {
        p.onGround = false;
        world.airborne = true;
      } else {
        p.verticalSpeed = 0;
        // Rolling friction slows the plane unless the throttle holds it up.
        p.speed = Math.max(0, p.speed - 6 * dt);
        // Down safe: it flew, it is on the strip, and it has come to a stop.
        if (world.screen === SCREEN_PLAY && world.airborne && p.speed < 12 && overRunway) {
          world.screen = SCREEN_LANDED;
          const fuelBonus = Math.round(p.fuel * 2);
          const timeBonus = Math.round(world.timeLeft * 2);
          world.score += GAME.landingPoints + fuelBonus + timeBonus;
          world.message = `Down safe — landing ${GAME.landingPoints} + fuel ${fuelBonus} + time ${timeBonus}.`;
          events |= EVENT_LANDED;
        }
      }
    } else {
      // Touching down from the air: gentle and lined up is a landing.
      const gentle = overRunway
        && p.speed < 62
        && Math.abs(p.pitch) < 0.32
        && Math.abs(p.roll) < 0.45
        && p.verticalSpeed > -11;
      if (gentle) {
        p.onGround = true;
        p.speed = Math.max(0, p.speed - 40 * dt);
      } else {
        world.screen = SCREEN_CRASHED;
        world.message = p.speed < PLANE.stallSpeed && !overRunway
          ? 'Stalled into the ground.'
          : overRunway
            ? 'Too fast, too steep, or too sideways for the strip.'
            : 'Terrain — the mountain wins this one.';
        events |= EVENT_CRASH;
      }
    }
  } else {
    p.onGround = false;
    if (p.speed > 20) world.airborne = true;
  }

  // Out of the valley: turn the plane back gently instead of losing it.
  if (Math.abs(p.x) > WORLD.size / 2 - 60 || Math.abs(p.z) > WORLD.size / 2 - 60) {
    p.heading += Math.PI * dt * 0.4;
  }
  return events;
}
