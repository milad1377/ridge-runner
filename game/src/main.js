// Ridge Runner — the game loop. It owns the state machine (title, flying,
// crashed, landed, out of time), the camera mode, the pause and the mute,
// and it hands each frame to the renderer. A ?shot= URL stages one of the
// screenshot scenes and freezes it, so a screenshot is always the same frame.

import { STEP } from './config.js';
import { createWorld, resetWorld, stepWorld, EVENT_RING, EVENT_CRASH, EVENT_LANDED, EVENT_FUEL_EMPTY, SCREEN_TITLE, SCREEN_PLAY, SCREEN_CRASHED, SCREEN_LANDED, SCREEN_OVER } from './world.js';
import { createInput, updateInput, attachInput } from './input.js';
import { createAudio, unlockAudio, setEngine, playRing, playLanding, playCrash, setMuted } from './audio.js';
import { createRenderer, render } from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || 20261126) >>> 0;
const shotName = params.get('shot') || '';

const world = createWorld(seed);
const input = createInput();
const audio = createAudio();
const renderer = createRenderer(canvas);
attachInput(input, canvas);
renderer.resize();
window.addEventListener('resize', () => renderer.resize());

let mode = 'chase';
let paused = false;
let shotFrozen = false;

if (shotName) {
  const staged = stageShot(shotName, world, stepWorld);
  world.screen = staged.screen;
  mode = staged.mode;
  world.best = staged.best;
  shotFrozen = true;
}

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

let last = performance.now();
let acc = 0;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.1) dt = 0.1;

  // One-frame buttons, consumed here so they fire exactly once.
  if (input.cameraPressed) {
    mode = mode === 'chase' ? 'cockpit' : 'chase';
    input.cameraPressed = false;
  }
  if (input.mutePressed) {
    setMuted(audio, !audio.muted);
    input.mutePressed = false;
  }
  if (input.pausePressed) {
    if (world.screen === SCREEN_PLAY) paused = !paused;
    input.pausePressed = false;
  }
  if (input.restartPressed) {
    resetWorld(world);
    paused = false;
    input.restartPressed = false;
    announce('A fresh sortie. Press Space to fly.');
  }
  if (input.startPressed) {
    unlockAudio(audio);
    if (world.screen === SCREEN_TITLE) {
      world.screen = SCREEN_PLAY;
      announce('Flying. Follow the amber rings.');
    }
    input.startPressed = false;
  }

  if (!shotFrozen && !paused && world.screen === SCREEN_PLAY) {
    updateInput(input, canvas);
    acc += dt;
    while (acc >= STEP) {
      const events = stepWorld(world, input, STEP);
      if (events & EVENT_RING) {
        playRing(audio);
        announce(`Ring ${world.ringsHit} of 8 — ${world.score} points.`);
      }
      if (events & EVENT_FUEL_EMPTY) announce('Fuel empty — glide her down.');
      if (events & EVENT_CRASH) {
        playCrash(audio);
        world.best = Math.max(world.best, world.score);
        announce(`Crashed. ${world.message} Score ${world.score}.`);
      }
      if (events & EVENT_LANDED) {
        playLanding(audio);
        world.best = Math.max(world.best, world.score);
        announce(`Down safe. ${world.message} Score ${world.score}.`);
      }
      acc -= STEP;
    }
  }
  if (world.screen === SCREEN_OVER) world.best = Math.max(world.best, world.score);

  const p = world.plane;
  setEngine(audio, p.throttle, world.screen === SCREEN_PLAY && p.fuel > 0);
  render(renderer, world, mode);
}

announce('Ridge Runner. Press Space or click to fly.');
requestAnimationFrame(frame);
