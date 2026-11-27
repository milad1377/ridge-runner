// Ridge Runner — the screenshot scenes behind ?shot=start|play|cockpit|end.
// Each one plays the real rules forward from a fresh world for a fixed
// number of steps, steered by a simple autopilot, so the frame is what a
// short game really looks like and the same seed always gives the same frame.

import { STEP, GAME } from './config.js';
import { RUNWAY, SCREEN_TITLE, SCREEN_PLAY, SCREEN_LANDED, SCREEN_CRASHED, nextRing, resetWorld } from './world.js';

const PLAY_SECONDS = 24;

/** Steer toward a point: bank to turn, pitch to climb or sink, hold the speed. */
function steerTo(plane, target, speed) {
  const dx = target.x - plane.x;
  const dy = target.y - plane.y;
  const dz = target.z - plane.z;
  const distH = Math.hypot(dx, dz);
  const wantHeading = Math.atan2(dx, -dz);
  let headingErr = wantHeading - plane.heading;
  while (headingErr > Math.PI) headingErr -= Math.PI * 2;
  while (headingErr < -Math.PI) headingErr += Math.PI * 2;
  const wantPitch = Math.atan2(dy, Math.max(1, distH));
  const pitchErr = wantPitch - plane.pitch;
  return {
    roll: Math.max(-1, Math.min(1, headingErr * 1.6)),
    pitch: Math.max(-1, Math.min(1, pitchErr * 2.2)),
    throttle: plane.speed < speed ? 0.85 : plane.speed > speed + 12 ? 0.35 : 0.62,
    brake: 0,
  };
}

/** Land it: hold the strip's heading, a gentle descent, and the approach speed. */
function landAutopilot(plane) {
  // On the ground after the touchdown: cut the power and brake to a stop.
  if (plane.onGround) return { roll: 0, pitch: 0, throttle: 0, brake: 1 };
  let headingErr = 0 - plane.heading;
  while (headingErr > Math.PI) headingErr -= Math.PI * 2;
  while (headingErr < -Math.PI) headingErr += Math.PI * 2;
  const roll = Math.max(-1, Math.min(1, headingErr * 2));
  const wantPitch = -0.11;
  const pitch = Math.max(-1, Math.min(1, (wantPitch - plane.pitch) * 2.5));
  const throttle = plane.speed < 43 ? 0.65 : plane.speed > 48 ? 0.3 : 0.45;
  return { roll, pitch, throttle, brake: 0 };
}

/**
 * Set `world` to the named scene (start, play, cockpit or end) and return
 * the screen to draw and the camera mode. `stepWorld` is the world's step
 * function, passed in so this module stays free of an import cycle.
 */
export function stageShot(name, world, stepWorld) {
  resetWorld(world);
  if (name !== 'play' && name !== 'cockpit' && name !== 'end') {
    // Title: the plane sits on the strip, engine idling, ready to go.
    world.plane.throttle = 0.12;
    world.screen = SCREEN_TITLE;
    return { screen: SCREEN_TITLE, mode: 'chase', best: 0 };
  }
  if (name === 'end') {
    // Final approach: low, slow and lined up with the strip, then land it.
    const p = world.plane;
    p.x = RUNWAY.x;
    p.y = RUNWAY.elevation + 28;
    p.z = RUNWAY.z + 420;
    p.heading = RUNWAY.heading;
    p.pitch = -0.06;
    p.roll = 0;
    p.speed = 46;
    p.throttle = 0.42;
    p.fuel = 42;
    p.onGround = false;
    world.screen = SCREEN_PLAY;
    world.score = GAME.ringCount * 250;
    world.ringsHit = GAME.ringCount;
    for (const ring of world.rings) ring.hit = true;
    for (let i = 0; i < 40 * 60; i += 1) {
      if (world.screen !== SCREEN_PLAY) break;
      stepWorld(world, landAutopilot(p), STEP);
    }
    const landed = world.screen === SCREEN_LANDED;
    return { screen: landed ? SCREEN_LANDED : SCREEN_CRASHED, mode: 'chase', best: world.score };
  }
  // Play / cockpit: take off and fly the rings with the autopilot.
  world.screen = SCREEN_PLAY;
  const steps = Math.round(PLAY_SECONDS / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (world.screen !== SCREEN_PLAY) break;
    const ring = nextRing(world);
    if (!ring) break;
    const p = world.plane;
    // The take-off roll: full throttle until the wing is flying.
    const input = p.onGround && p.speed < 40
      ? { roll: 0, pitch: p.speed > 32 ? 0.5 : 0, throttle: 1, brake: 0 }
      : steerTo(p, ring, 68);
    stepWorld(world, input, STEP);
  }
  const crashed = world.screen !== SCREEN_PLAY;
  return {
    screen: crashed ? SCREEN_CRASHED : SCREEN_PLAY,
    mode: name === 'cockpit' ? 'cockpit' : 'chase',
    best: world.score,
  };
}
