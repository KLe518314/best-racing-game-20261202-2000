// Screenshot staging: the game reads ?shot= and ?seed= from the URL and
// poses itself deterministically. An autopilot (the same controller the AI
// rivals use, with a speed cap per shot) drives the player car for a short
// simulated burst so the frame shows a live race, not a parked car.
import { CFG } from './config.js';
import { autopilotControl, racePositions, stepWorld } from './world.js';

const STEP = 1 / 60;

function placeCar(world, car, s, lap, kmh) {
  const spot = world.track.pointAt(s);
  const speed = kmh / CFG.kmhPerUnit;
  car.x = spot.x + spot.nx * car.lateral;
  car.y = spot.y + spot.ny * car.lateral;
  car.angle = spot.angle;
  car.vx = spot.tx * speed;
  car.vy = spot.ty * speed;
  car.s = s;
  car.sPrev = s;
  car.nearIdx = spot.index;
  car.sPrevCross = s;
  car.lap = lap;
  car.lapStartT = (world.raceTime - 0.2) * 1000;
  car.nextSector = (Math.floor(s * CFG.sectors) + 1) % CFG.sectors;
  car.allSectors = car.nextSector === 0;
  car.finished = false;
  car.finishTime = null;
}

function setRace(world, raceSeconds) {
  world.phase = 'race';
  world.raceTime = raceSeconds;
  world.countdownT = 0;
  world.slowmoT = 0;
}

// Drive every car for `seconds` of simulated time. The player follows the
// autopilot with a speed cap so the shot lands at the speed the brief asks
// for; rivals use their normal AI.
function simulate(world, seconds, playerTargetKmh) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    const player = world.cars[0];
    const ctrl = autopilotControl(player, world, STEP);
    const kmh = Math.hypot(player.vx, player.vy) * CFG.kmhPerUnit;
    if (kmh > playerTargetKmh + 22) {
      ctrl.throttle = 0;
      ctrl.brake = true;
    } else if (kmh > playerTargetKmh) {
      ctrl.throttle = 0;
    }
    const fakeInput = {
      throttle: ctrl.throttle > 0,
      brake: ctrl.brake,
      reverse: false,
      steer: ctrl.steer,
    };
    stepWorld(world, fakeInput, STEP, null);
    if (world.phase !== 'race') break;
  }
  racePositions(world);
}

function stageStart(world) {
  // Title screen, cars on the grid, gantry showing all three red lights.
  // The default world already is exactly this; nothing to move.
  world.phase = 'title';
}

function stagePlay(world) {
  // Mid-race on the S-curves: lap 2 of 3, the player leading, about
  // 110 km/h, minimap on screen.
  setRace(world, 15.4);
  const spots = [
    { s: 0.47, lap: 2, kmh: 112 },
    { s: 0.435, lap: 2, kmh: 108 },
    { s: 0.418, lap: 2, kmh: 105 },
    { s: 0.4, lap: 2, kmh: 102 },
  ];
  world.cars.forEach((car, i) => {
    car.lateral = [-20, 30, -45, 15][i];
    placeCar(world, car, spots[i].s, spots[i].lap, spots[i].kmh);
    car.bestLap = 15200 + i * 260;
  });
  world.cars[0].bestLap = 15200;
  simulate(world, 0.9, 110);
}

function stageBattle(world) {
  // Close dice at the hairpin, about 155 km/h, the grandstand crowd in
  // frame behind the fight. The camera pulls back for this one shot.
  // Cars start on the approach so the capture catches them still fast,
  // diving into the hairpin.
  setRace(world, 30.8);
  const spots = [
    { s: 0.665, lap: 2, kmh: 158 },
    { s: 0.671, lap: 2, kmh: 156 },
    { s: 0.659, lap: 2, kmh: 154 },
    { s: 0.653, lap: 2, kmh: 150 },
  ];
  world.cars.forEach((car, i) => {
    car.lateral = [10, -35, 40, -10][i];
    placeCar(world, car, spots[i].s, spots[i].lap, spots[i].kmh);
    car.bestLap = 14900 + i * 300;
  });
  simulate(world, 0.8, 155);
  world.shotCam = { x: 1150, y: 1180, zoom: 0.5 };
}

function stageEnd(world) {
  // Results table after the finish: the player first by a close gap of
  // about 0.4 s, boost pads and the crowd behind the table.
  setRace(world, 45.83);
  const finish = [
    { s: 0.012, total: 45830, best: 14980 },
    { s: 0.998, total: 46230, best: 15040 },
    { s: 0.991, total: 47680, best: 15260 },
    { s: 0.984, total: 49010, best: 15410 },
  ];
  world.cars.forEach((car, i) => {
    car.lateral = [-15, 25, -40, 5][i];
    const spot = world.track.pointAt(finish[i].s);
    car.x = spot.x + spot.nx * car.lateral;
    car.y = spot.y + spot.ny * car.lateral;
    car.angle = spot.angle;
    car.vx = 0;
    car.vy = 0;
    car.s = finish[i].s;
    car.sPrev = finish[i].s;
    car.nearIdx = spot.index;
    car.sPrevCross = finish[i].s;
    car.lap = CFG.totalLaps + 1;
    car.finished = true;
    car.finishTime = finish[i].total;
    car.bestLap = finish[i].best;
    car.lastLap = finish[i].best;
  });
  racePositions(world);
  world.results = {
    rows: world.cars.map((car) => ({
      name: car.driver.name,
      num: car.driver.num,
      color: car.driver.color,
      player: car.driver.player,
      position: car.position,
      bestLap: car.bestLap,
      total: car.finishTime,
      gap: car.finishTime - 45830,
    })),
    winnerIsPlayer: true,
    winnerTime: 45830,
  };
  world.phase = 'results';
  world.raceTime = 45.83;
  world.bestRace = 45830;
}

// Read the shot from the URL and pose the world. Returns the shot name, or
// null when the page is being played normally.
export function stageShotFromUrl(world) {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return null;
  if (shot === 'start') stageStart(world);
  else if (shot === 'play') stagePlay(world);
  else if (shot === 'battle') stageBattle(world);
  else if (shot === 'end') stageEnd(world);
  else return null;
  return shot;
}
