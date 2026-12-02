// APEX DRIFT — Sunset Grand Prix. Configuration: track, physics, colours, race rules.
// All original. No external assets; everything is drawn and synthesised in code.

export const GAME_NAME = 'APEX DRIFT';
export const GAME_SUBTITLE = 'SUNSET GRAND PRIX';
export const TRACK_NAME = 'EMBER LOOP';

// World bounds (top-down, y down). The track lives inside this rectangle.
export const WORLD = { w: 3200, h: 2100 };

// Closed-loop centreline control points of the Ember Loop circuit.
// Main straight along the bottom, a fast sweeper right, a hairpin top-right,
// an S-curve across the top, and a twisty infield run back down the left.
export const TRACK_POINTS = [
  [400, 1750], [1000, 1780], [1600, 1720], [2150, 1560], [2580, 1280],
  [2830, 900], [2760, 520], [2380, 330], [1920, 420], [1520, 280],
  [1120, 380], [720, 330], [380, 620], [300, 1080], [330, 1500],
];

export const TRACK = {
  halfWidth: 92, // asphalt half-width (units)
  wallExtra: 46, // tyre-wall band beyond the asphalt edge
  samples: 720, // centreline samples around the loop
};

export const RACE = {
  laps: 3,
  rivals: 3,
  countdownMs: 3000,
};

// Arcade physics (units, seconds).
export const CAR = {
  length: 46,
  width: 24,
  radius: 26, // collision circle
  accel: 400,
  brake: 760,
  reverseMax: 190,
  maxSpeed: 545, // ~196 km/h on the speedo
  grassMaxSpeed: 250,
  grassAccel: 0.45,
  turnRate: 2.75, // rad/s at low speed
  turnFalloff: 0.55, // steering lost at top speed
  gripAsphalt: 8.0, // lateral-velocity damping per second
  gripGrass: 2.4,
  wallBounce: 0.35,
  wallSpeedCut: 0.82,
};

// Speedo conversion: 1 unit/s = 0.36 km/h.
export const KMH = 0.36;

// The four cars on the grid. Player is first.
export const CARS = [
  { name: 'ACE', number: '7', color: '#ff7a1a', dark: '#c85a08', skill: 1.0, offset: 0 },
  { name: 'VEX', number: '12', color: '#2f7bff', dark: '#1d56c4', skill: 0.965, offset: -38 },
  { name: 'JUNO', number: '23', color: '#22c55e', dark: '#15803d', skill: 0.945, offset: 34 },
  { name: 'ORLA', number: '44', color: '#a855f7', dark: '#7e22ce', skill: 0.925, offset: -14 },
];

// Boost pads on the main straight: centreline sample index + lateral offset.
// The player crosses both on every lap, right after the start line.
export const BOOST_PADS = [
  { sample: 45, lateral: -38 },
  { sample: 105, lateral: 38 },
];

// Staged screenshot scenes (?shot=start|play|battle|end&seed=N).
export const SHOTS = {
  start: { label: 'start' },
  play: { label: 'play', ffSeconds: 26 },
  battle: { label: 'battle', ffSeconds: 46 },
  end: { label: 'end', ffSeconds: 220 },
};
