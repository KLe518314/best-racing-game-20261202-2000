// APEX DRIFT — Sunset Grand Prix. Every tuning constant lives here so the
// rest of the game reads like a spec sheet instead of magic numbers.
export const CFG = {
  canvasWidth: 1280,
  canvasHeight: 720,
  worldWidth: 2600,
  worldHeight: 1900,

  // Track: a closed Catmull-Rom loop through these control points, in travel
  // order. The main straight runs along the bottom (y ~ 1440) with the
  // start/finish line near x = 1250; the loop then sweeps up the right side,
  // S-curves across the top, hairpins down the left and twists through the
  // infield back onto the straight.
  trackPoints: [
    [650, 1430], [1250, 1450], [1950, 1430], [2330, 1280],
    [2400, 950], [2250, 620], [1850, 480], [1500, 560],
    [1150, 430], [800, 520], [520, 700], [430, 1000],
    [650, 1180], [950, 1050], [1150, 1250],
  ],
  trackWidth: 230,
  trackSamples: 720,
  sectors: 8,
  totalLaps: 3,

  // Speeds are world units per second. One unit is about 0.11 m, so the
  // 545 u/s top speed reads as ~196 km/h on the HUD.
  kmhPerUnit: 0.36,
  topSpeed: 545,
  accel: 400,
  brakeDecel: 720,
  reverseTop: 130,
  drag: 0.22,
  grassDrag: 1.15,
  grassAccelMul: 0.45,
  grassTopMul: 0.55,
  steerRateLow: 2.7,   // rad/s at standstill
  steerRateHigh: 1.05, // rad/s at top speed
  gripNormal: 9.0,     // lateral velocity decay per second
  gripDrift: 2.1,      // grip while sliding hard
  driftSpeedKmh: 120,  // steering hard above this slides the rear out
  driftBleed: 0.22,    // extra forward-speed loss while sliding
  wallBounce: 0.45,    // lateral velocity kept after a wall hit
  wallSpeedKeep: 0.92,

  // Boost pads: two cyan chevrons on the main straight, placed by progress
  // along the loop (0 is the start line).
  boostPads: [
    { s: 0.03, cooldown: 3.0 },
    { s: 0.09, cooldown: 3.0 },
  ],
  boostTime: 1.2,
  boostTopMul: 1.35,
  boostAccelMul: 1.6,

  // Cars: rounded rectangles, 46 long by 24 wide.
  carLength: 46,
  carWidth: 24,
  gridGap: 0.008,      // progress between grid rows
  gridLateral: 42,     // lateral offset of each grid column

  // Race feel.
  countdownStep: 0.9,  // seconds per light
  slowmoScale: 0.35,
  slowmoTime: 1.8,
  wrongWayDelta: 0.02, // progress lost in one step counts as wrong way
  toastTime: 2.0,
  bestLapBannerTime: 3.0,
  finalLapBannerTime: 2.5,
  crowdWaveDist: 550,

  // Camera and HUD.
  cameraZoom: 0.62,
  minimap: { x: 1052, y: 566, w: 208, h: 134 },
  progressBar: { x: 390, y: 686, w: 500, h: 10 },

  // Title / results buttons (canvas coordinates).
  startButton: { x: 490, y: 468, w: 300, h: 64 },
  againButton: { x: 490, y: 596, w: 300, h: 56 },

  bestKey: 'apex-drift-best-race',
};

// The four drivers. Colours are the whole identity: orange ACE is the
// player, the other three are the AI field.
export const DRIVERS = [
  { name: 'ACE',  num: 7,  color: '#ff7a1a', dark: '#b34d00', player: true },
  { name: 'VEX',  num: 12, color: '#2f7bff', dark: '#174a94', player: false },
  { name: 'JUNO', num: 23, color: '#22c55e', dark: '#146c34', player: false },
  { name: 'ORLA', num: 44, color: '#a855f7', dark: '#6b21a8', player: false },
];

// AI personalities: base pace, how much they wobble off the centreline and
// how eagerly they chase the racing line through corners.
export const AI_TUNING = {
  VEX:  { pace: 0.985, wobble: 0.55, corner: 0.94 },
  JUNO: { pace: 0.955, wobble: 0.8,  corner: 0.90 },
  ORLA: { pace: 0.925, wobble: 1.0,  corner: 0.86 },
};
