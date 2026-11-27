// Ridge Runner — tunables for the world, the plane and the game.
// One place for every number a designer would reach for, so the rest of
// the code reads as intent instead of magic constants.

export const WORLD = {
  /** World is a square, WORLD_SIZE units on a side, centred on the airstrip. */
  size: 4096,
  /** Heightmap cells on a side. */
  cells: 96,
  /** Highest mountain peak, in world units (1 unit is about a metre). */
  maxHeight: 620,
  /** Water level: anything below it is the lake. */
  waterLevel: 26,
  /** The airstrip's flat ground elevation. */
  fieldElevation: 52,
};

export const PLANE = {
  /** Top speed at full throttle, units per second (about 200 knots). */
  maxSpeed: 105,
  /** Below this the wing stops flying and the plane sinks. */
  stallSpeed: 26,
  /** How fast the throttle lever moves, per second. */
  throttleRate: 0.55,
  /** How fast the plane banks, radians per second at full stick. */
  rollRate: 1.9,
  /** How fast the nose moves, radians per second at full stick. */
  pitchRate: 1.15,
  /** How strongly a bank turns the nose, radians per second per radian of bank. */
  turnRate: 0.55,
  /** The nose eases back toward level flight when the stick is centred. */
  pitchDamping: 0.55,
  /** The wings ease back toward level when the stick is centred. */
  rollDamping: 1.1,
  /** Fuel in percent; the engine drinks this much per second at full throttle. */
  fuelBurn: 0.45,
  /** Extra fuel the tank holds at the start of a sortie. */
  startFuel: 100,
};

export const GAME = {
  /** Rings on the course, in order. */
  ringCount: 8,
  /** A ring's radius, in world units. */
  ringRadius: 42,
  /** Points for flying cleanly through a ring. */
  ringPoints: 250,
  /** Bonus for putting the plane down on the runway. */
  landingPoints: 500,
  /** Seconds on the clock for a sortie. */
  timeLimit: 240,
  /** The chase camera sits this far behind the plane. */
  cameraDistance: 20,
  /** ...and this high above it. */
  cameraHeight: 6.5,
  /** How far the eye can see, in world units. */
  viewDistance: 2400,
  /** Field of view, in radians. */
  fov: 1.05,
};

export const STEP = 1 / 60;
