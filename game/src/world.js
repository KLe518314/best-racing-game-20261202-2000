// Track model, car physics, AI rivals and race state. All original code.
import { TRACK_POINTS, TRACK, RACE, CAR, CARS, WORLD, BOOST_PADS } from './config.js';
import { makeRng } from './random.js';

// ---- closed Catmull-Rom centreline, sampled into a dense polyline ----
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildTrack() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const raw = [];
  const per = 48; // samples per segment
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let j = 0; j < per; j++) raw.push(catmullRom(p0, p1, p2, p3, j / per));
  }
  // Tangents, normals, curvature, cumulative length.
  const m = raw.length;
  const samples = raw.map((p, i) => {
    const q = raw[(i + 1) % m];
    const r = raw[(i - 1 + m) % m];
    let tx = q[0] - r[0];
    let ty = q[1] - r[1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    return { x: p[0], y: p[1], tx, ty, nx: -ty, ny: tx, curv: 0, dist: 0 };
  });
  let total = 0;
  for (let i = 0; i < m; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % m];
    total += Math.hypot(b.x - a.x, b.y - a.y);
    a.dist = total;
    const a2 = samples[(i + 2) % m];
    let dAng = Math.atan2(a2.ty, a2.tx) - Math.atan2(a.ty, a.tx);
    while (dAng > Math.PI) dAng -= 2 * Math.PI;
    while (dAng < -Math.PI) dAng += 2 * Math.PI;
    a.curv = Math.abs(dAng) / (Math.hypot(a2.x - a.x, a2.y - a.y) || 1);
  }
  // Rotate so sample 0 is the start/finish line on the main straight.
  let start = 0;
  let best = Infinity;
  samples.forEach((s, i) => {
    const d = Math.hypot(s.x - 700, s.y - 1770);
    if (d < best) { best = d; start = i; }
  });
  const rotated = samples.slice(start).concat(samples.slice(0, start));
  // Recompute cumulative distances cleanly after rotation.
  let run = 0;
  for (let i = 0; i < m; i++) {
    rotated[i].dist = run;
    const b = rotated[(i + 1) % m];
    run += Math.hypot(b.x - rotated[i].x, b.y - rotated[i].y);
  }
  return { samples: rotated, length: run, count: m };
}

export const TRACK_MODEL = buildTrack();

// Boost pad world positions, resolved from the centreline samples.
export const BOOST_PAD_SPOTS = BOOST_PADS.map((p) => {
  const m = TRACK_MODEL.samples.length;
  const s = TRACK_MODEL.samples[((p.sample % m) + m) % m];
  return {
    x: s.x + s.nx * p.lateral,
    y: s.y + s.ny * p.lateral,
    angle: Math.atan2(s.ty, s.tx),
  };
});

// Nearest centreline sample to (x, y), searching a window around a hint index.
export function nearestSample(x, y, hint) {
  const s = TRACK_MODEL.samples;
  const m = s.length;
  let bestI = hint;
  let bestD = Infinity;
  for (let k = -48; k <= 48; k++) {
    const i = (hint + k + m * 2) % m;
    const dx = s[i].x - x;
    const dy = s[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; bestI = i; }
  }
  // If the window lost the car (teleport / first call), scan everything.
  if (bestD > 400 * 400) {
    for (let i = 0; i < m; i++) {
      const dx = s[i].x - x;
      const dy = s[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; bestI = i; }
    }
  }
  return bestI;
}

// Signed lateral offset from the centreline at sample i (positive = left of travel).
export function lateralOffset(x, y, i) {
  const s = TRACK_MODEL.samples[i];
  return (x - s.x) * s.nx + (y - s.y) * s.ny;
}

// ---- cars ----
export class Car {
  constructor(spec, index) {
    this.spec = spec;
    this.index = index;
    this.isPlayer = index === 0;
    this.reset();
  }

  reset() {
    const s = TRACK_MODEL.samples;
    // Grid: two rows behind the start line, player 3rd (row 2, left).
    const row = this.index < 2 ? 0 : 1;
    const col = this.index % 2 === 0 ? -1 : 1;
    const back = 60 + row * 62;
    const idx = (s.length - Math.round(back / (TRACK_MODEL.length / s.length))) % s.length;
    const smp = s[idx];
    const lat = col * 38;
    this.x = smp.x + smp.nx * lat;
    this.y = smp.y + smp.ny * lat;
    this.angle = Math.atan2(smp.ty, smp.tx);
    this.vx = 0;
    this.vy = 0;
    this.speed = 0;
    this.sample = idx;
    this.lap = 0;
    this.lapProgress = 0; // units accumulated along the loop this lap
    this.totalProgress = 0;
    this.lapStartTime = 0;
    this.lapTimes = [];
    this.bestLap = null;
    this.finished = false;
    this.finishTime = null;
    this.wrongWay = false;
    this.sliding = 0;
    this.offTrack = false;
    this.boostTime = 0; // seconds of boost-pad speed remaining
    this.padCd = BOOST_PADS.map(() => 0); // per-pad retrigger cooldown
    this.overtaking = false;
    this.recentDelta = 0; // progress delta summed over the last window
    this.deltaWindow = 0;
  }

  forwardSpeed() {
    return this.vx * Math.cos(this.angle) + this.vy * Math.sin(this.angle);
  }

  step(dt, ctrl, raceTime) {
    const fwd = this.forwardSpeed();
    const onGrass = this.offTrack;
    if (this.boostTime > 0) this.boostTime -= dt;
    const boosting = this.boostTime > 0;
    const maxSpd = (onGrass ? CAR.grassMaxSpeed : CAR.maxSpeed) * this.spec.skill * (boosting ? 1.35 : 1);
    // Steering: less bite at speed, none when nearly stopped.
    const spdN = Math.min(1, Math.abs(fwd) / CAR.maxSpeed);
    const steerAuthority = Math.min(1, Math.abs(fwd) / 60) * (1 - spdN * CAR.turnFalloff);
    this.angle += ctrl.steer * CAR.turnRate * steerAuthority * dt * (fwd < 0 ? -1 : 1);
    // Engine / brake along the heading.
    const fx = Math.cos(this.angle);
    const fy = Math.sin(this.angle);
    const accel = CAR.accel * (onGrass ? CAR.grassAccel : 1) * (boosting ? 1.6 : 1);
    if (ctrl.throttle > 0 && fwd < maxSpd) {
      this.vx += fx * accel * ctrl.throttle * dt;
      this.vy += fy * accel * ctrl.throttle * dt;
    } else if (ctrl.throttle < 0) {
      if (fwd > 5) {
        this.vx -= fx * CAR.brake * dt;
        this.vy -= fy * CAR.brake * dt;
      } else if (fwd > -CAR.reverseMax) {
        this.vx += fx * accel * 0.55 * dt;
        this.vy += fy * accel * 0.55 * dt;
      }
    }
    if (ctrl.brake > 0) {
      const b = Math.sign(fwd) * CAR.brake * dt;
      if (Math.abs(fwd) <= Math.abs(b)) { this.vx -= fx * fwd; this.vy -= fy * fwd; }
      else { this.vx -= fx * b; this.vy -= fy * b; }
    }
    // Grip: bleed off lateral velocity (drift feel). Grass slides more.
    const grip = onGrass ? CAR.gripGrass : CAR.gripAsphalt;
    const lat = -this.vx * Math.sin(this.angle) + this.vy * Math.cos(this.angle);
    const bleed = Math.exp(-grip * dt);
    const latAfter = lat * bleed;
    const fwdAfter = this.vx * fx + this.vy * fy;
    this.vx = fx * fwdAfter - Math.sin(this.angle) * latAfter;
    this.vy = fy * fwdAfter + Math.cos(this.angle) * latAfter;
    this.sliding = Math.min(1, Math.abs(lat) / 260);
    // Drag at the top end.
    const sp = Math.hypot(this.vx, this.vy);
    if (sp > maxSpd) {
      const k = maxSpd / sp;
      this.vx *= k;
      this.vy *= k;
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.speed = Math.hypot(this.vx, this.vy);
    // Track position, walls, grass.
    const prev = this.sample;
    this.sample = nearestSample(this.x, this.y, this.sample);
    const lat2 = lateralOffset(this.x, this.y, this.sample);
    this.offTrack = Math.abs(lat2) > TRACK.halfWidth;
    const limit = TRACK.halfWidth + TRACK.wallExtra;
    if (Math.abs(lat2) > limit) {
      // Tyre wall: clamp to the wall, kill the outward velocity, cut speed.
      const s = TRACK_MODEL.samples[this.sample];
      const over = Math.abs(lat2) - limit;
      const sign = Math.sign(lat2);
      this.x -= s.nx * sign * over;
      this.y -= s.ny * sign * over;
      const vn = this.vx * s.nx + this.vy * s.ny;
      if (vn * sign > 0) {
        this.vx -= s.nx * vn * (1 + CAR.wallBounce);
        this.vy -= s.ny * vn * (1 + CAR.wallBounce);
        this.vx *= CAR.wallSpeedCut;
        this.vy *= CAR.wallSpeedCut;
        this.wallHit = true;
      }
    }
    // Progress along the loop (signed, wraps at the seam).
    const m = TRACK_MODEL.samples.length;
    let d = this.sample - prev;
    if (d > m / 2) d -= m;
    if (d < -m / 2) d += m;
    const stepLen = (TRACK_MODEL.length / m) * d;
    this.lapProgress += stepLen;
    this.totalProgress += stepLen;
    this.recentDelta += stepLen;
    this.deltaWindow += dt;
    if (this.deltaWindow > 1.5) {
      this.wrongWay = this.recentDelta < -40 && this.speed > 60;
      this.recentDelta = 0;
      this.deltaWindow = 0;
    }
    // Lap completion.
    if (this.lapProgress >= TRACK_MODEL.length) {
      this.lapProgress -= TRACK_MODEL.length;
      this.lap++;
      const lapTime = raceTime - this.lapStartTime;
      this.lapStartTime = raceTime;
      this.lapTimes.push(lapTime);
      if (this.bestLap === null || lapTime < this.bestLap) this.bestLap = lapTime;
      if (this.lap >= RACE.laps && !this.finished) {
        this.finished = true;
        this.finishTime = raceTime;
      }
      return 'lap';
    }
    return null;
  }
}

// ---- autopilot: drives a car along the racing line ----
// player (optional): the player car, so a rival right behind them can take a
// wider line and set up an overtake instead of sitting in their slipstream.
export function autopilotControl(car, dt, player = null) {
  const s = TRACK_MODEL.samples;
  const m = s.length;
  const spd = car.speed;
  const look = Math.round(8 + spd * 0.055);
  let lateral = car.spec.offset;
  car.overtaking = false;
  if (player && !car.isPlayer && !player.finished) {
    const gap = player.totalProgress - car.totalProgress;
    if (gap > 0 && gap < 150) {
      // Right on the player's bumper: go wide, to the side the player is not on.
      const pLat = lateralOffset(player.x, player.y, player.sample);
      lateral = (pLat >= 0 ? -1 : 1) * 62;
      car.overtaking = true;
    }
  }
  const target = s[(car.sample + look) % m];
  const tx = target.x + target.nx * lateral - car.x;
  const ty = target.y + target.ny * lateral - car.y;
  const want = Math.atan2(ty, tx);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  // Slow for curvature ahead.
  let maxCurv = 0;
  for (let k = 4; k < 30; k++) maxCurv = Math.max(maxCurv, s[(car.sample + k) % m].curv);
  const factor = Math.max(0.36, Math.min(1, 1.3 - maxCurv * 150));
  const desired = CAR.maxSpeed * factor * car.spec.skill;
  const fwd = car.forwardSpeed();
  return {
    throttle: fwd < desired ? 1 : 0,
    brake: fwd > desired * 1.12 ? 1 : 0,
    steer: Math.max(-1, Math.min(1, diff * 2.4)),
  };
}

// ---- race state machine ----
export class Race {
  constructor(seed = 1) {
    this.rng = makeRng(seed);
    this.cars = CARS.map((spec, i) => new Car(spec, i));
    this.player = this.cars[0];
    this.state = 'title'; // title | countdown | racing | paused | finished
    this.raceTime = 0;
    this.countdown = 0;
    this.goBanner = 0;
    this.finishBanner = 0;
    this.finalBanner = 0;
    this.results = null;
    this.pausedFrom = null;
    this.bestTotal = null;
    try {
      const b = Number(localStorage.getItem('apexdrift-best'));
      if (Number.isFinite(b) && b > 0) this.bestTotal = b;
    } catch { /* storage unavailable */ }
    this.particles = [];
    this.skids = [];
    // v2 race juice: position toasts, best-lap banner, finish slow-motion.
    this.toastText = null;
    this.toastTimer = 0;
    this.toastUp = true;
    this.prevPos = null;
    this.bestLapBanner = 0;
    this.bestLapTime = null;
    this.slowmo = 0;
  }

  reset(toTitle = false) {
    this.cars.forEach((c) => c.reset());
    this.raceTime = 0;
    this.countdown = RACE.countdownMs / 1000;
    this.goBanner = 0;
    this.finishBanner = 0;
    this.finalBanner = 0;
    this.results = null;
    this.particles = [];
    this.skids = [];
    this.toastText = null;
    this.toastTimer = 0;
    this.prevPos = null;
    this.bestLapBanner = 0;
    this.bestLapTime = null;
    this.slowmo = 0;
    this.state = toTitle ? 'title' : 'countdown';
  }

  startRace() {
    this.reset(false);
  }

  positions() {
    return [...this.cars].sort((a, b) => b.totalProgress - a.totalProgress);
  }

  playerPosition() {
    return this.positions().indexOf(this.player) + 1;
  }

  update(dt, playerCtrl, events) {
    // events: { onLap(car), onFinish(car), onCountdown(n), onWall() }
    if (this.state === 'countdown') {
      const prev = Math.ceil(this.countdown);
      this.countdown -= dt;
      const now = Math.ceil(this.countdown);
      if (now !== prev && now > 0 && events.onCountdown) events.onCountdown(now);
      if (this.countdown <= 0) {
        this.state = 'racing';
        this.goBanner = 0.9;
        if (events.onCountdown) events.onCountdown(0);
      }
      return;
    }
    if (this.state !== 'racing') return;
    this.raceTime += dt;
    if (this.goBanner > 0) this.goBanner -= dt;
    for (const car of this.cars) {
      const ctrl = car.isPlayer ? playerCtrl : autopilotControl(car, dt, this.player);
      const ev = car.step(dt, ctrl, this.raceTime);
      if (ev === 'lap') {
        // New best lap (only once a previous lap exists to beat).
        if (car.isPlayer && car.lapTimes.length > 1 && car.lapTimes[car.lapTimes.length - 1] <= car.bestLap) {
          this.bestLapBanner = 2.0;
          this.bestLapTime = car.bestLap;
        }
        if (events.onLap) events.onLap(car);
      }
      if (car.wallHit) {
        car.wallHit = false;
        this.spawnSparks(car);
        if (car.isPlayer && events.onWall) events.onWall();
      }
      if (car.finished && !car.counted) {
        car.counted = true;
        if (car.isPlayer) this.slowmo = 1.8; // photo-finish slow motion
        if (events.onFinish) events.onFinish(car);
      }
      // Skid marks + dust.
      if (car.sliding > 0.45 && car.speed > 220) this.addSkid(car);
      if (car.offTrack && car.speed > 120 && Math.random() < 0.35) this.spawnDust(car);
      // Tyre smoke while sliding hard.
      if (car.sliding > 0.55 && car.speed > 140 && Math.random() < 0.55) this.spawnSmoke(car);
      // Boost pads: +speed for 1.2s, per-pad retrigger cooldown.
      for (let i = 0; i < BOOST_PAD_SPOTS.length; i++) {
        if (car.padCd[i] > 0) car.padCd[i] -= dt;
        const pad = BOOST_PAD_SPOTS[i];
        if (car.padCd[i] <= 0 && Math.hypot(car.x - pad.x, car.y - pad.y) < 70) {
          car.boostTime = 1.2;
          car.padCd[i] = 3;
          this.spawnBoost(car);
          if (car.isPlayer && events.onBoost) events.onBoost();
        }
      }
    }
    // Position-change toast for the player.
    const pos = this.playerPosition();
    if (this.prevPos === null) this.prevPos = pos;
    else if (pos !== this.prevPos) {
      this.toastUp = pos < this.prevPos;
      const suf = pos === 1 ? 'ST' : pos === 2 ? 'ND' : pos === 3 ? 'RD' : 'TH';
      this.toastText = `${this.toastUp ? '▲ UP TO' : '▼ DOWN TO'} ${pos}${suf}`;
      this.toastTimer = 2.2;
      this.prevPos = pos;
    }
    if (this.toastTimer > 0) this.toastTimer -= dt;
    if (this.bestLapBanner > 0) this.bestLapBanner -= dt;
    this.collideCars();
    // Particles.
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    if (this.skids.length > 600) this.skids.splice(0, this.skids.length - 600);
    for (const s of this.skids) s.life -= dt;
    if (this.skids.length > 0 && this.skids[0].life <= 0) {
      this.skids = this.skids.filter((s) => s.life > 0);
    }
    if (this.particles.length > 240) this.particles.splice(0, this.particles.length - 240);
    // Player finished: let the field settle, then finalise results.
    if (this.player.finished && this.finishBanner <= 0) this.finishBanner = 1.4;
    if (this.finishBanner > 0) {
      this.finishBanner -= dt;
      if (this.finishBanner <= 0) this.finalise();
    }
  }

  collideCars() {
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) {
        const a = this.cars[i];
        const b = this.cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = CAR.radius * 1.55;
        if (d > 0.01 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          const av = a.vx * nx + a.vy * ny;
          const bv = b.vx * nx + b.vy * ny;
          const swap = (av + bv) / 2;
          a.vx += nx * (swap - av) * 0.6;
          a.vy += ny * (swap - av) * 0.6;
          b.vx += nx * (swap - bv) * 0.6;
          b.vy += ny * (swap - bv) * 0.6;
        }
      }
    }
  }

  addSkid(car) {
    const bx = car.x - Math.cos(car.angle) * 16;
    const by = car.y - Math.sin(car.angle) * 16;
    const px = -Math.sin(car.angle);
    const py = Math.cos(car.angle);
    this.skids.push({ x: bx + px * 9, y: by + py * 9, a: car.angle, life: 9 });
    this.skids.push({ x: bx - px * 9, y: by - py * 9, a: car.angle, life: 9 });
  }

  spawnDust(car) {
    this.particles.push({
      x: car.x - Math.cos(car.angle) * 18 + (Math.random() - 0.5) * 20,
      y: car.y - Math.sin(car.angle) * 18 + (Math.random() - 0.5) * 20,
      vx: -car.vx * 0.15 + (Math.random() - 0.5) * 40,
      vy: -car.vy * 0.15 + (Math.random() - 0.5) * 40,
      life: 0.7, kind: 'dust',
    });
  }

  spawnSmoke(car) {
    const bx = car.x - Math.cos(car.angle) * 18;
    const by = car.y - Math.sin(car.angle) * 18;
    this.particles.push({
      x: bx + (Math.random() - 0.5) * 14,
      y: by + (Math.random() - 0.5) * 14,
      vx: (Math.random() - 0.5) * 30,
      vy: (Math.random() - 0.5) * 30,
      life: 0.9, kind: 'smoke',
    });
  }

  spawnBoost(car) {
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 80 + Math.random() * 220;
      this.particles.push({
        x: car.x, y: car.y,
        vx: Math.cos(a) * sp - car.vx * 0.3,
        vy: Math.sin(a) * sp - car.vy * 0.3,
        life: 0.5, kind: 'boost',
      });
    }
  }

  spawnSparks(car) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 120 + Math.random() * 260;
      this.particles.push({
        x: car.x, y: car.y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.35, kind: 'spark',
      });
    }
  }

  finalise() {
    const order = this.positions();
    this.results = order.map((car, i) => {
      let total = car.finishTime;
      if (total === null) {
        // Projected finish from current pace (honest estimate, shown as ~time).
        const remaining = (RACE.laps - car.lap) * TRACK_MODEL.length - car.lapProgress;
        const avg = car.totalProgress / Math.max(0.1, this.raceTime);
        total = this.raceTime + remaining / Math.max(60, avg);
      }
      return {
        pos: i + 1,
        name: car.spec.name,
        number: car.spec.number,
        color: car.spec.color,
        isPlayer: car.isPlayer,
        total,
        bestLap: car.bestLap,
        finished: car.finished,
      };
    });
    const playerResult = this.results.find((r) => r.isPlayer);
    if (playerResult && playerResult.finished) {
      if (this.bestTotal === null || playerResult.total < this.bestTotal) {
        this.bestTotal = playerResult.total;
        try { localStorage.setItem('apexdrift-best', String(playerResult.total)); } catch { /* ignore */ }
      }
    }
    this.state = 'finished';
  }
}

export { WORLD };
