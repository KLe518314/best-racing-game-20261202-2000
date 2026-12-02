// APEX DRIFT — game loop, camera, state machine, wiring. Entry point of game/.
import { Race, autopilotControl } from './world.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || '1') || 1;

const renderer = new Renderer(canvas);
const input = new Input(canvas);
const audio = new AudioEngine();
input.onGesture = () => audio.ensure();

const race = new Race(seed);
const view = { camera: { x: 700, y: 1770 }, scale: 1, mouse: input.mouse, startButton: null, restartButton: null };

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  view.scale = canvas.height / 640;
}
window.addEventListener('resize', resize);
resize();

function inButton(b) {
  if (!b) return false;
  const m = input.mouse;
  return m.x >= b.x && m.x <= b.x + b.w && m.y >= b.y && m.y <= b.y + b.h;
}

const events = {
  onLap: (car) => {
    if (car.isPlayer) audio.lapChime();
  },
  onFinish: (car) => {
    if (car.isPlayer) audio.fanfare();
  },
  onCountdown: (n) => audio.countdownBeep(n === 0),
  onWall: () => audio.thud(),
  onBoost: () => audio.boost(),
};

function updateCamera() {
  const p = race.player;
  const w2 = canvas.width / view.scale / 2;
  const h2 = canvas.height / view.scale / 2;
  view.camera.x = Math.max(w2, Math.min(3200 - w2, p.x));
  view.camera.y = Math.max(h2, Math.min(2100 - h2, p.y));
  // Title screen: hold the camera on the start/finish straight, grid below the menu.
  if (race.state === 'title') {
    view.camera.x = 700;
    view.camera.y = 1580;
  }
}

function handleMenus() {
  if (input.wasPressed('m', 'M')) {
    const muted = audio.toggleMute();
    statusEl.textContent = muted ? 'Muted' : 'Sound on';
  }
  if (race.state === 'title') {
    if (input.wasPressed('Enter') || (input.mouse.clicked && inButton(view.startButton))) {
      audio.ensure();
      race.startRace();
    }
  } else if (race.state === 'racing') {
    if (input.wasPressed('p', 'P', 'Escape')) {
      race.pausedFrom = 'racing';
      race.state = 'paused';
    }
    if (input.wasPressed('r', 'R')) race.startRace();
  } else if (race.state === 'paused') {
    if (input.wasPressed('p', 'P', 'Escape', 'Enter')) race.state = race.pausedFrom || 'racing';
  } else if (race.state === 'finished') {
    if (input.wasPressed('r', 'R', 'Enter') || (input.mouse.clicked && inButton(view.restartButton))) {
      audio.ensure();
      race.startRace();
    }
  }
}

const FIXED = 1 / 60;
let acc = 0;
let last = performance.now();
let shotStaged = false;
let shotRendered = false;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.1) dt = 0.1;
  view.time = now / 1000;

  if (!shotStaged) {
    shotStaged = true;
    if (stageShot(race)) {
      updateCamera();
      renderer.draw(race, view);
      window.__shotReady = true;
      shotRendered = true;
      return; // staged scenes render once and hold still
    }
  }
  if (shotRendered) return;

  handleMenus();
  if (race.state === 'racing' || race.state === 'countdown') {
    // Photo-finish slow motion: the world runs at 0.35x while it lasts.
    let timeScale = 1;
    if (race.slowmo > 0) {
      timeScale = 0.35;
      race.slowmo -= dt;
    }
    acc += dt * timeScale;
    let n = 0;
    while (acc >= FIXED && n < 5) {
      const ctrl = race.state === 'racing' ? input.drive() : { throttle: 0, brake: 0, steer: 0 };
      race.update(FIXED, ctrl, events);
      acc -= FIXED;
      n++;
    }
    if (n === 5) acc = 0;
  }
  // Engine sound follows the player.
  const p = race.player;
  audio.setEngine(
    Math.min(1, Math.abs(p.forwardSpeed()) / 545),
    p.sliding,
    race.state === 'racing',
  );
  updateCamera();
  renderer.draw(race, view);
  // Screen-reader status line.
  if (race.state === 'racing') {
    statusEl.textContent = `Lap ${Math.min(p.lap + 1, 3)} of 3, position ${race.playerPosition()} of 4, ${Math.round(Math.abs(p.forwardSpeed()) * 0.36)} kilometres per hour.`;
  }
  input.endFrame();
}

requestAnimationFrame(frame);
