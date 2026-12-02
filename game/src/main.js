// APEX DRIFT — Sunset Grand Prix. The entry point: canvas setup, the game
// loop, the state machine (title → countdown → race → results), and the
// debug hooks the playtest and the screenshot stager use.
import { CFG } from './config.js';
import { Input } from './input.js';
import { SoundEngine } from './audio.js';
import { createWorld, playerCar, resetRace, startCountdown, stepWorld } from './world.js';
import { draw } from './render.js';
import { stageShotFromUrl } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = CFG.canvasWidth;
canvas.height = CFG.canvasHeight;

const statusLine = document.getElementById('status');
const input = new Input(canvas);
const sound = new SoundEngine();

const seedParam = new URLSearchParams(window.location.search).get('seed');
const seed = seedParam ? Number(seedParam) || 7 : 7;
const world = createWorld(seed);
const shot = stageShotFromUrl(world);

// A live text summary of the race for screen readers, the playtest and the
// debug hook below. Updated every frame.
function updateStatus() {
  const player = playerCar(world);
  const speedKmh = Math.round(Math.hypot(player.vx, player.vy) * CFG.kmhPerUnit);
  const lap = Math.min(player.lap, CFG.totalLaps);
  let text = `APEX DRIFT ${world.phase} lap ${lap}/${CFG.totalLaps} position ${player.position} of ${world.cars.length} speed ${speedKmh} km/h`;
  if (world.phase === 'results' && world.results) {
    text += world.results.winnerIsPlayer ? ' you win' : ' race complete';
  }
  if (statusLine) statusLine.textContent = text;
}

// Hooks the tooling reads: __shotReady tells the screenshot script the
// staged frame is painted; __raceDebug reports the live race state.
window.__shotReady = false;
window.__raceDebug = () => {
  const player = playerCar(world);
  return {
    phase: world.phase,
    paused: world.paused,
    lap: player.lap,
    position: player.position,
    speedKmh: Math.round(Math.hypot(player.vx, player.vy) * CFG.kmhPerUnit),
    raceTimeMs: Math.round(world.raceTime * 1000),
    x: Math.round(player.x),
    y: Math.round(player.y),
    muted: world.muted,
    cars: world.cars.map((c) => ({
      name: c.driver.name,
      lap: c.lap,
      s: Math.round(c.s * 1000) / 1000,
      speedKmh: Math.round(Math.hypot(c.vx, c.vy) * CFG.kmhPerUnit),
      position: c.position,
    })),
  };
};

function handleMenus() {
  if (world.phase === 'title') {
    if (input.pressed('Enter') || input.clickedIn(CFG.startButton)) {
      sound.ensure();
      startCountdown(world);
    }
  } else if (world.phase === 'results') {
    if (input.pressed('KeyR') || input.clickedIn(CFG.againButton)) {
      sound.ensure();
      resetRace(world);
    }
  }
  if (input.pressed('KeyR') && (world.phase === 'race' || world.phase === 'countdown')) {
    resetRace(world);
  }
  if (input.pressed('KeyP') && (world.phase === 'race' || world.phase === 'countdown')) {
    world.paused = !world.paused;
  }
  if (input.pressed('KeyM')) {
    world.muted = !world.muted;
    sound.setMuted(world.muted);
  }
}

let last = performance.now();
let frames = 0;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (Number.isNaN(dt) || dt <= 0) dt = 1 / 60;

  // Any key or click is a user gesture: audio may start.
  if (input.pressedKeys.size > 0 || input.mouse.clicked) sound.ensure();
  handleMenus();

  if (!world.paused && !shot) {
    // Photo-finish slow motion stretches the finish moment.
    const scale = world.slowmoT > 0 ? CFG.slowmoScale : 1;
    stepWorld(world, input, dt * scale, sound);
  } else if (!world.paused && shot) {
    // Staged shots are posed, not played: keep the world still so the
    // frame the screenshot takes is the frame that was staged.
  }

  // Engine and skid follow the player while racing.
  if (world.phase === 'race' && !world.paused) {
    const player = playerCar(world);
    const speedNorm = Math.hypot(player.vx, player.vy) / CFG.topSpeed;
    sound.engine(speedNorm, player.slide, true);
  } else {
    sound.engine(0, 0, false);
  }

  draw(ctx, world);
  updateStatus();
  frames += 1;
  // In shot mode the first painted frames are the staged ones; flag the
  // second so the screenshot script can take the shot.
  if (shot && frames >= 2) window.__shotReady = true;
  input.endFrame();
}

requestAnimationFrame(frame);
