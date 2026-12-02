// Staged screenshot scenes (?shot=start|play|battle|end&seed=N).
// The game runs its real rules with the autopilot driving every car, fast-forwarded
// in fixed steps (no rendering) until the scene is set, then one frame is drawn and
// window.__shotReady is set. Nothing here is faked: the shots are real gameplay.
import { TRACK_MODEL } from './world.js';
import { autopilotControl } from './world.js';
import { SHOTS } from './config.js';

const DT = 1 / 60;
const SILENT = { onLap: null, onFinish: null, onCountdown: null, onWall: null };

function ff(race, seconds, stopWhen) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    if (race.state !== 'racing') break;
    // Autopilot drives the player too during staging.
    race.update(DT, autopilotControl(race.player, DT), SILENT);
    if (stopWhen && stopWhen(race)) break;
  }
}

function nearestRivalDistance(race) {
  const p = race.player;
  let best = Infinity;
  for (const car of race.cars) {
    if (car.isPlayer) continue;
    best = Math.min(best, Math.hypot(car.x - p.x, car.y - p.y));
  }
  return best;
}

function inCorner(race) {
  const s = TRACK_MODEL.samples[race.player.sample];
  return s.curv > 0.0016;
}

// Runs the staging for the ?shot= in the URL. Returns true when a scene was staged.
export function stageShot(race) {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot || !SHOTS[shot]) return false;
  if (shot === 'start') {
    race.reset(true);
    return true;
  }
  // Racing scenes: skip the countdown, fast-forward with the autopilot.
  race.reset(false);
  race.state = 'racing';
  race.countdown = 0;
  if (shot === 'play') {
    ff(race, SHOTS.play.ffSeconds);
  } else if (shot === 'battle') {
    // Land on a corner with a rival right beside the player, or time out.
    ff(race, 70, (r) => r.raceTime > 20 && inCorner(r) && nearestRivalDistance(r) < 190);
  } else if (shot === 'end') {
    ff(race, SHOTS.end.ffSeconds, (r) => r.state === 'finished');
    if (race.state !== 'finished') {
      // Autopilot should finish 3 laps well inside the budget; if it did not,
      // the end shot cannot be staged honestly from this run.
      console.warn('end shot: autopilot did not finish in budget, state=', race.state);
    }
  }
  return true;
}
