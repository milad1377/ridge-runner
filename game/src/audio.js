// Ridge Runner — sound, synthesised, no files. A WebAudio engine hum that
// follows the throttle, a chime for a ring, a thud for a touchdown and a
// crunch for a crash. Silent until the player first interacts with the page.

export function createAudio() {
  return {
    ctx: null,
    engine: null,
    engineGain: null,
    muted: false,
    started: false,
  };
}

function ensure(audio) {
  if (audio.ctx) return true;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audio.ctx = new Ctx();
    // The engine: two detuned sawtooth oscillators through a low-pass filter.
    audio.engine = audio.ctx.createOscillator();
    const osc2 = audio.ctx.createOscillator();
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    audio.engineGain = audio.ctx.createGain();
    audio.engineGain.gain.value = 0;
    audio.engine.type = 'sawtooth';
    audio.engine.frequency.value = 55;
    osc2.type = 'sawtooth';
    osc2.frequency.value = 55.7;
    const g2 = audio.ctx.createGain();
    g2.gain.value = 0.5;
    audio.engine.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(audio.engineGain);
    audio.engineGain.connect(audio.ctx.destination);
    audio.engine.start();
    osc2.start();
    audio.osc2 = osc2;
    audio.filter = filter;
    audio.started = true;
    return true;
  } catch {
    return false;
  }
}

/** Call on the first user gesture; browsers refuse audio before one. */
export function unlockAudio(audio) {
  if (ensure(audio) && audio.ctx.state === 'suspended') audio.ctx.resume();
}

/** The hum follows the throttle (0..1) and whether the engine is running. */
export function setEngine(audio, throttle, running) {
  if (!audio.ctx || audio.muted) return;
  const t = audio.ctx.currentTime;
  const target = running ? 0.05 + throttle * 0.11 : 0;
  audio.engineGain.gain.setTargetAtTime(target, t, 0.1);
  audio.engine.frequency.setTargetAtTime(48 + throttle * 62, t, 0.1);
  if (audio.osc2) audio.osc2.frequency.setTargetAtTime(48.6 + throttle * 63, t, 0.1);
  if (audio.filter) audio.filter.frequency.setTargetAtTime(240 + throttle * 900, t, 0.15);
}

function blip(audio, freq, dur, type, gain) {
  if (!audio.ctx || audio.muted) return;
  const t = audio.ctx.currentTime;
  const osc = audio.ctx.createOscillator();
  const g = audio.ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g);
  g.connect(audio.ctx.destination);
  osc.start(t);
  osc.stop(t + dur);
}

export function playRing(audio) {
  blip(audio, 880, 0.5, 'sine', 0.16);
  setTimeout(() => blip(audio, 1318, 0.6, 'sine', 0.12), 90);
}

export function playLanding(audio) {
  blip(audio, 180, 0.25, 'triangle', 0.2);
  setTimeout(() => blip(audio, 120, 0.3, 'triangle', 0.15), 120);
}

export function playCrash(audio) {
  if (!audio.ctx || audio.muted) return;
  const t = audio.ctx.currentTime;
  const buffer = audio.ctx.createBuffer(1, audio.ctx.sampleRate * 0.5, audio.ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = audio.ctx.createBufferSource();
  src.buffer = buffer;
  const filter = audio.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 500;
  const g = audio.ctx.createGain();
  g.gain.value = 0.3;
  src.connect(filter);
  filter.connect(g);
  g.connect(audio.ctx.destination);
  src.start(t);
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.engineGain && audio.ctx) {
    audio.engineGain.gain.setTargetAtTime(muted ? 0 : 0.05, audio.ctx.currentTime, 0.05);
  }
}
