// Ridge Runner — keyboard and mouse. The plane answers to both: the keys
// fly it precisely, the mouse steers it by feel, and either can start it.

/** A fresh input state. `pitch` and `roll` are -1..1, `throttle` 0..1. */
export function createInput() {
  return {
    pitch: 0,
    roll: 0,
    throttle: 0,
    brake: 0,
    keys: new Set(),
    mouseX: 0,
    mouseY: 0,
    mouseActive: false,
    /** Set for one frame when the player presses Space or clicks. */
    startPressed: false,
    /** Set for one frame when the player presses R. */
    restartPressed: false,
    /** Set for one frame when the player presses P. */
    pausePressed: false,
    /** Set for one frame when the player presses C. */
    cameraPressed: false,
    /** Set for one frame when the player presses M. */
    mutePressed: false,
  };
}

const KEY_PITCH_UP = new Set(['ArrowUp', 'KeyI']);
const KEY_PITCH_DOWN = new Set(['ArrowDown', 'KeyK']);
const KEY_ROLL_LEFT = new Set(['ArrowLeft', 'KeyA', 'KeyJ']);
const KEY_ROLL_RIGHT = new Set(['ArrowRight', 'KeyD', 'KeyL']);
const KEY_THROTTLE_UP = new Set(['KeyW', 'ShiftLeft', 'ShiftRight']);
const KEY_THROTTLE_DOWN = new Set(['KeyS', 'ControlLeft', 'ControlRight']);
const KEY_BRAKE = new Set(['Space']);

/** Read the keys into pitch/roll/throttle each frame; the mouse steers when it moves. */
export function updateInput(input, canvas) {
  const k = input.keys;
  let pitch = 0;
  let roll = 0;
  // Up lifts the nose (climb), Down drops it; Left banks left, Right right.
  if ([...KEY_PITCH_UP].some((c) => k.has(c))) pitch += 1;
  if ([...KEY_PITCH_DOWN].some((c) => k.has(c))) pitch -= 1;
  if ([...KEY_ROLL_LEFT].some((c) => k.has(c))) roll -= 1;
  if ([...KEY_ROLL_RIGHT].some((c) => k.has(c))) roll += 1;
  // The mouse steers when it has moved recently: its offset from centre is the stick.
  // Mouse up lifts the nose, mouse down drops it; mouse right banks right.
  if (input.mouseActive) {
    const rect = canvas.getBoundingClientRect();
    const nx = (input.mouseX - rect.left) / rect.width - 0.5;
    const ny = (input.mouseY - rect.top) / rect.height - 0.5;
    if (Math.abs(nx) > 0.04) roll = Math.max(-1, Math.min(1, nx * 3.2));
    if (Math.abs(ny) > 0.04) pitch = Math.max(-1, Math.min(1, -ny * 3.2));
  }
  input.pitch = pitch;
  input.roll = roll;
  let throttle = input.throttle;
  if ([...KEY_THROTTLE_UP].some((c) => k.has(c))) throttle = Math.min(1, throttle + 0.02);
  if ([...KEY_THROTTLE_DOWN].some((c) => k.has(c))) throttle = Math.max(0, throttle - 0.02);
  input.throttle = throttle;
  input.brake = [...KEY_BRAKE].some((c) => k.has(c)) ? 1 : 0;
}

export function attachInput(input, canvas) {
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    input.keys.add(e.code);
    if (e.code === 'Space' || e.code === 'Enter') input.startPressed = true;
    if (e.code === 'KeyR') input.restartPressed = true;
    if (e.code === 'KeyP' || e.code === 'Escape') input.pausePressed = true;
    if (e.code === 'KeyC') input.cameraPressed = true;
    if (e.code === 'KeyM') input.mutePressed = true;
  });
  window.addEventListener('keyup', (e) => input.keys.delete(e.code));
  window.addEventListener('blur', () => input.keys.clear());
  canvas.addEventListener('mousemove', (e) => {
    input.mouseX = e.clientX;
    input.mouseY = e.clientY;
    input.mouseActive = true;
  });
  canvas.addEventListener('mousedown', () => {
    input.startPressed = true;
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    input.throttle = Math.max(0, Math.min(1, input.throttle + (e.deltaY < 0 ? 0.08 : -0.08)));
  }, { passive: false });
  canvas.addEventListener('mouseleave', () => {
    input.mouseActive = false;
  });
}
