// The world: the Ember Loop track (a closed Catmull-Rom spline), the four
// cars and their arcade drift physics, lap/sector race logic, AI rivals,
// boost pads, particles and the grandstand crowd.
import { CFG, DRIVERS, AI_TUNING } from './config.js';
import { makeRng } from './random.js';

const TAU = Math.PI * 2;

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}

// ---------------------------------------------------------------- track ---

// One Catmull-Rom segment, closed loop: p0..p3 are consecutive control
// points, t in [0, 1].
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Sample the closed spline into evenly spaced points with tangents, normals
// and curvature, and precompute the arc-length table so any progress value
// maps to a point on the loop.
export function buildTrack() {
  const pts = CFG.trackPoints;
  const n = pts.length;
  const per = Math.floor(CFG.trackSamples / n);
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let k = 0; k < per; k++) {
      raw.push(catmullRom(p0, p1, p2, p3, k / per));
    }
  }
  const count = raw.length;
  let samples = [];
  const cum = [0];
  for (let i = 0; i < count; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % count];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    cum.push(cum[i] + len);
    samples.push({ x: a[0], y: a[1], tx: dx / len, ty: dy / len });
  }
  // Rotate the loop so progress 0 is the start/finish line on the main
  // straight (near x = 1250), not the first control point: the grid, the
  // gantry and the EMBER LOOP paint all sit on the straight that way.
  let startIdx = 0;
  let startD = Infinity;
  for (let i = 0; i < count; i++) {
    const dx = samples[i].x - 1250;
    const dy = samples[i].y - 1450;
    const d = dx * dx + dy * dy;
    if (d < startD) {
      startD = d;
      startIdx = i;
    }
  }
  samples = samples.slice(startIdx).concat(samples.slice(0, startIdx));
  cum.length = 0;
  cum.push(0);
  for (let i = 0; i < count; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    cum.push(cum[i] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const length = cum[count];
  // Left normals and signed curvature (positive = turning toward the left
  // normal) from neighbouring tangents.
  for (let i = 0; i < count; i++) {
    const s = samples[i];
    s.nx = -s.ty;
    s.ny = s.tx;
    const prev = samples[(i - 1 + count) % count];
    const next = samples[(i + 1) % count];
    s.curv = (next.tx - prev.tx) * s.ny - (next.ty - prev.ty) * s.nx;
    s.angle = Math.atan2(s.ty, s.tx);
  }

  function pointAt(s) {
    let f = ((s % 1) + 1) % 1;
    const dist = f * length;
    // Binary search the arc-length table.
    let lo = 0;
    let hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < dist) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.max(0, lo - 1);
    const segLen = cum[i + 1] - cum[i] || 1;
    const t = clamp((dist - cum[i]) / segLen, 0, 1);
    const a = samples[i];
    const b = samples[(i + 1) % count];
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      angle: a.angle,
      tx: a.tx, ty: a.ty, nx: a.nx, ny: a.ny,
      index: i,
    };
  }

  // Nearest sample to a point, with progress and lateral offset. With a
  // hint (the sample the car was nearest last frame) only a window around
  // it is searched: on the S-curves the track folds back within a
  // car-length of itself, and a global scan would snap the car onto the
  // parallel leg going the other way. Without a hint the whole loop is
  // scanned (decor placement, first sighting).
  function nearest(x, y, hint) {
    let best = 0;
    let bestD = Infinity;
    if (hint == null) {
      for (let i = 0; i < count; i++) {
        const dx = samples[i].x - x;
        const dy = samples[i].y - y;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    } else {
      const span = 48;
      for (let k = -span; k <= span; k++) {
        const i = (hint + k + count * 2) % count;
        const dx = samples[i].x - x;
        const dy = samples[i].y - y;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    }
    const s0 = samples[best];
    // Arc-length progress, so it agrees with pointAt: the distance of the
    // nearest sample plus the car's projection along the tangent, clamped
    // to half a segment so the value never jumps a sample.
    const nextIdx = (best + 1) % count;
    const segLen = (nextIdx === 0 ? length : cum[nextIdx]) - cum[best];
    const along = clamp((x - s0.x) * s0.tx + (y - s0.y) * s0.ty, -segLen / 2, segLen / 2);
    const lateral = (x - s0.x) * s0.nx + (y - s0.y) * s0.ny;
    let s = (cum[best] + along) / length;
    s = ((s % 1) + 1) % 1;
    return { s, lateral, dist: Math.sqrt(bestD), index: best };
  }

  return { samples, count, length, cum, pointAt, nearest };
}

// ------------------------------------------------------------- decoration ---

function buildDecor(track, rng) {
  // Soft grass blobs scattered across the whole infield and outfield.
  const blobs = [];
  for (let i = 0; i < 130; i++) {
    blobs.push({
      x: rng.range(60, CFG.worldWidth - 60),
      y: rng.range(60, CFG.worldHeight - 60),
      rx: rng.range(30, 110),
      ry: rng.range(20, 70),
      shade: rng.pick(['#2c7a3d', '#35914a', '#2a6e38', '#3a9a4f']),
    });
  }
  // Trees: keep them well clear of the asphalt.
  const trees = [];
  let tries = 0;
  while (trees.length < 46 && tries < 900) {
    tries++;
    const x = rng.range(80, CFG.worldWidth - 80);
    const y = rng.range(80, CFG.worldHeight - 80);
    const near = track.nearest(x, y);
    if (Math.abs(near.lateral) < CFG.trackWidth / 2 + 80) continue;
    trees.push({ x, y, r: rng.range(13, 22), shade: rng.pick(['#1d5c2e', '#256b36', '#174d27']) });
  }
  // Tyre walls on the outside of corners and red-white kerbs on the inside,
  // both placed where the spline bends hardest.
  const walls = [];
  const kerbs = [];
  for (let i = 0; i < track.count; i += 2) {
    const s = track.samples[i];
    const bend = Math.abs(s.curv);
    if (bend < 0.055) continue;
    const outside = -Math.sign(s.curv); // lateral sign of the outside
    walls.push({
      x: s.x + s.nx * outside * (CFG.trackWidth / 2 + 26),
      y: s.y + s.ny * outside * (CFG.trackWidth / 2 + 26),
      r: 13,
    });
    const inside = Math.sign(s.curv);
    kerbs.push({
      x: s.x + s.nx * inside * (CFG.trackWidth / 2 + 4),
      y: s.y + s.ny * inside * (CFG.trackWidth / 2 + 4),
      angle: s.angle,
      red: (Math.floor(i / 4) % 2) === 0,
    });
  }
  return { blobs, trees, walls, kerbs };
}

// ----------------------------------------------------------------- cars ---

function createCar(driver, gridIndex, track) {
  const row = Math.floor(gridIndex / 2);
  const col = gridIndex % 2;
  const s = 1 - 0.007 - row * CFG.gridGap;
  const spot = track.pointAt(s);
  const lateral = col === 0 ? -CFG.gridLateral : CFG.gridLateral;
  return {
    driver,
    x: spot.x + spot.nx * lateral,
    y: spot.y + spot.ny * lateral,
    angle: spot.angle,
    vx: 0,
    vy: 0,
    s,
    sPrev: s,
    nearIdx: spot.index,
    lateral,
    lap: 1,
    lapStartT: 0,
    bestLap: null,
    lastLap: null,
    nextSector: 0,
    allSectors: false,
    finished: false,
    finishTime: null,
    position: gridIndex + 1,
    boostT: 0,
    boostCd: 0,
    slide: 0,
    wrongWayT: 0,
    smokeT: 0,
    wallT: 0,
    offset: 0,
    baseOffset: driver.player ? 0 : [-58, 0, 58][gridIndex - 1] ?? 0,
    ai: AI_TUNING[driver.name] || { pace: 0.95, wobble: 0.8, corner: 0.9 },
    wobblePhase: gridIndex * 2.1,
  };
}

// ---------------------------------------------------------------- world ---

export function createWorld(seed = 7) {
  const rng = makeRng(seed);
  const track = buildTrack();
  const cars = DRIVERS.map((d, i) => createCar(d, i, track));
  const pads = CFG.boostPads.map((p) => {
    const spot = track.pointAt(p.s);
    return { s: p.s, coolTime: p.cooldown, x: spot.x, y: spot.y, angle: spot.angle, cooldown: 0 };
  });
  // Grandstand along the main straight, south side: four rows of dots.
  const crowd = [];
  const standColors = ['#f87171', '#fbbf24', '#34d399', '#60a5fa', '#f472b6', '#e2e8f0', '#fb923c'];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 30; col++) {
      crowd.push({
        x: 900 + col * 27 + rng.range(-4, 4),
        y: 1672 + row * 16 + rng.range(-3, 3),
        color: rng.pick(standColors),
        phase: rng.range(0, TAU),
      });
    }
  }
  let bestRace = null;
  try {
    const raw = window.localStorage.getItem(CFG.bestKey);
    if (raw) bestRace = Number(raw);
  } catch {
    bestRace = null;
  }
  return {
    seed,
    track,
    decor: buildDecor(track, rng),
    cars,
    pads,
    crowd,
    particles: [],
    phase: 'title',
    paused: false,
    muted: false,
    countdownT: 0,
    countdownShown: 3,
    raceTime: 0,
    slowmoT: 0,
    results: null,
    resultsAt: 0,
    toasts: [],
    banner: null,
    finalLapShown: false,
    playerPos: 1,
    bestRace,
    time: 0,
    crowdWave: 0,
  };
}

export function playerCar(world) {
  return world.cars[0];
}

export function racePositions(world) {
  const order = [...world.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    if (a.lap !== b.lap) return b.lap - a.lap;
    return b.s - a.s;
  });
  order.forEach((car, i) => {
    car.position = i + 1;
  });
  return order;
}

// -------------------------------------------------------------- particles ---

function spawnSmoke(world, car) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;
  for (const side of [-1, 1]) {
    world.particles.push({
      kind: 'smoke',
      x: car.x - fx * 18 + rx * side * 10,
      y: car.y - fy * 18 + ry * side * 10,
      vx: -car.vx * 0.08 + rx * side * 14,
      vy: -car.vy * 0.08 + ry * side * 14,
      life: 0,
      maxLife: 0.7,
      size: 9,
    });
  }
  if (world.particles.length > 420) {
    world.particles.splice(0, world.particles.length - 420);
  }
}

function spawnSparks(world, car) {
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * TAU;
    const sp = 90 + Math.random() * 160;
    world.particles.push({
      kind: 'spark',
      x: car.x,
      y: car.y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: 0,
      maxLife: 0.35,
      size: 3,
    });
  }
}

function spawnBoostBurst(world, car) {
  for (let i = 0; i < 22; i++) {
    const a = car.angle + Math.PI + (Math.random() - 0.5) * 1.1;
    const sp = 120 + Math.random() * 220;
    world.particles.push({
      kind: 'boost',
      x: car.x,
      y: car.y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: 0,
      maxLife: 0.5,
      size: 4,
    });
  }
}

function stepParticles(world, dt) {
  const list = world.particles;
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life += dt;
    if (p.life >= p.maxLife) {
      list.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - 1.6 * dt;
    p.vy *= 1 - 1.6 * dt;
    if (p.kind === 'smoke') p.size += 26 * dt;
  }
}

// ------------------------------------------------------------------- AI ---

function aiControl(car, world, dt) {
  const speed = Math.hypot(car.vx, car.vy);
  const speedNorm = clamp(speed / CFG.topSpeed, 0, 1);
  const look = 0.014 + speedNorm * 0.012;
  const wobble = Math.sin(world.time * 0.7 + car.wobblePhase) * 26 * car.ai.wobble;
  // Overtake line: a rival tucked within 150 units behind the player slides
  // to the side the player is not on.
  const player = playerCar(world);
  const dx = player.x - car.x;
  const dy = player.y - car.y;
  const gapBehind = Math.hypot(dx, dy);
  let wantOffset = car.baseOffset + wobble;
  if (!car.driver.player && gapBehind < 150 && car.position > player.position) {
    wantOffset = (player.lateral > 0 ? -1 : 1) * 78;
  }
  car.offset += (wantOffset - car.offset) * Math.min(1, 2.2 * dt);

  const ahead = world.track.pointAt(car.s + look);
  const tx = ahead.x + ahead.nx * car.offset - car.x;
  const ty = ahead.y + ahead.ny * car.offset - car.y;
  const wantAngle = Math.atan2(ty, tx);
  const steer = clamp(angleDiff(wantAngle, car.angle) * 2.4, -1, 1);

  // Slow for the bend ahead: look at how much the tangent turns.
  const near = world.track.pointAt(car.s + 0.008);
  const far = world.track.pointAt(car.s + 0.03);
  const bend = Math.abs(angleDiff(far.angle, near.angle));
  // The corner factor never drops below 0.42: on a twisty stretch the
  // target stays positive, so a rival slows for the bend instead of
  // braking to a standstill.
  const cornerFactor = Math.max(0.42, 1 - bend * car.ai.corner * 0.35);
  let target = CFG.topSpeed * car.ai.pace * cornerFactor;
  // Mild rubber-banding: faster when behind the player, eases off far ahead.
  const progressGap = (player.lap + player.s) - (car.lap + car.s);
  if (progressGap > 0.04) target *= 1.06;
  else if (progressGap < -0.14) target *= 0.95;

  const throttle = speed < target ? 1 : 0;
  const brake = speed > target * 1.1 || Math.abs(angleDiff(wantAngle, car.angle)) > 0.85;
  return { throttle, brake, steer, reverse: false };
}

// --------------------------------------------------------------- physics ---

function stepCar(world, car, ctrl, dt) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;
  let vF = car.vx * fx + car.vy * fy;
  let vL = car.vx * rx + car.vy * ry;
  const speed = Math.hypot(car.vx, car.vy);
  const speedNorm = clamp(speed / CFG.topSpeed, 0, 1);
  const boosting = car.boostT > 0;

  // Steering authority falls as speed rises; no turning at a standstill.
  const steerRate = CFG.steerRateLow + (CFG.steerRateHigh - CFG.steerRateLow) * speedNorm;
  const turnGrip = clamp(Math.abs(vF) / 80, 0, 1);
  car.angle += ctrl.steer * steerRate * turnGrip * dt * (vF >= 0 ? 1 : -1);

  // Recompute the frame after the turn and re-split the velocity.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const nrx = -nfy;
  const nry = nfx;
  vF = car.vx * nfx + car.vy * nfy;
  vL = car.vx * nrx + car.vy * nry;

  const near = world.track.nearest(car.x, car.y, car.nearIdx);
  car.nearIdx = near.index;
  const onTrack = Math.abs(near.lateral) <= CFG.trackWidth / 2;
  const top = CFG.topSpeed * (boosting ? CFG.boostTopMul : 1) * (onTrack ? 1 : CFG.grassTopMul);
  const accelMul = (boosting ? CFG.boostAccelMul : 1) * (onTrack ? 1 : CFG.grassAccelMul);

  if (ctrl.throttle && vF < top) vF += CFG.accel * accelMul * dt;
  if (ctrl.reverse) {
    if (vF > 6) vF -= CFG.brakeDecel * dt;
    else vF = Math.max(vF - CFG.accel * 0.6 * dt, -CFG.reverseTop);
  }
  if (ctrl.brake) {
    if (vF > 0) vF = Math.max(0, vF - CFG.brakeDecel * dt);
    else vF = Math.min(0, vF + CFG.brakeDecel * dt);
  }
  vF -= vF * (onTrack ? CFG.drag : CFG.grassDrag) * dt;
  if (vF > top) vF = Math.max(top, vF - CFG.accel * 1.4 * dt);

  // Drift: steering hard above ~120 km/h loosens the rear, the car yaws
  // past its velocity and speed bleeds off.
  const kmh = speed * CFG.kmhPerUnit;
  const hardSteer = Math.abs(ctrl.steer) > 0.85 && kmh > CFG.driftSpeedKmh;
  const grip = hardSteer ? CFG.gripDrift : CFG.gripNormal;
  vL *= Math.exp(-grip * dt);
  if (hardSteer) vF *= 1 - CFG.driftBleed * dt;
  car.slide = clamp(Math.abs(vL) / Math.max(70, Math.abs(vF)), 0, 1);

  car.vx = nfx * vF + nrx * vL;
  car.vy = nfy * vF + nry * vL;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Tyre wall: bounce off the outside edge with sparks and a speed loss.
  const after = world.track.nearest(car.x, car.y, car.nearIdx);
  car.nearIdx = after.index;
  const half = CFG.trackWidth / 2;
  if (Math.abs(after.lateral) > half + 24) {
    const side = Math.sign(after.lateral);
    const spot = world.track.pointAt(after.s);
    car.x = spot.x + spot.nx * side * (half + 24);
    car.y = spot.y + spot.ny * side * (half + 24);
    const bfx = Math.cos(car.angle);
    const bfy = Math.sin(car.angle);
    const brx = -bfy;
    const bry = bfx;
    let bvF = car.vx * bfx + car.vy * bfy;
    let bvL = car.vx * brx + car.vy * bry;
    bvL = -bvL * CFG.wallBounce;
    bvF *= CFG.wallSpeedKeep;
    car.vx = bfx * bvF + brx * bvL;
    car.vy = bfy * bvF + bry * bvL;
    if (car.wallT <= 0) {
      spawnSparks(world, car);
      car.wallT = 0.35;
    }
  }
  car.wallT = Math.max(0, car.wallT - dt);

  // Smoke while sliding hard and fast.
  car.smokeT -= dt;
  if (hardSteer && kmh > 140 && car.smokeT <= 0) {
    spawnSmoke(world, car);
    car.smokeT = 0.035;
  }
  if (car.boostT > 0) car.boostT -= dt;
  if (car.boostCd > 0) car.boostCd -= dt;

  // Boost pads: a lit pad under the car fires 1.2 s of extra pace.
  for (const pad of world.pads) {
    if (pad.cooldown > 0) continue;
    const dx = car.x - pad.x;
    const dy = car.y - pad.y;
    const along = Math.abs(dx * Math.cos(pad.angle) + dy * Math.sin(pad.angle));
    const across = Math.abs(-dx * Math.sin(pad.angle) + dy * Math.cos(pad.angle));
    if (along < 52 && across < 72 && speed > 60) {
      car.boostT = CFG.boostTime;
      pad.cooldown = pad.coolTime;
      spawnBoostBurst(world, car);
    }
  }
  return { speed: Math.hypot(car.vx, car.vy), kmh: Math.hypot(car.vx, car.vy) * CFG.kmhPerUnit };
}

// ------------------------------------------------------------ race logic ---

function formatTime(ms) {
  if (ms == null || !isFinite(ms)) return '--:--.--';
  const total = Math.max(0, ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const cc = Math.floor((total % 1000) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${String(cc).padStart(2, '0')}`;
}

function stepRaceLogic(world, car, dt, sound) {
  const near = world.track.nearest(car.x, car.y, car.nearIdx);
  car.nearIdx = near.index;
  let ds = near.s - car.sPrev;
  if (ds > 0.5) ds -= 1;
  if (ds < -0.5) ds += 1;
  car.s = near.s;
  car.lateral = near.lateral;
  if (ds < -CFG.wrongWayDelta && Math.hypot(car.vx, car.vy) > 40) {
    car.wrongWayT = 1.0;
  } else {
    car.wrongWayT = Math.max(0, car.wrongWayT - dt);
  }
  car.sPrev = near.s;

  const sector = Math.floor(near.s * CFG.sectors);
  if (sector === car.nextSector) {
    car.nextSector = (car.nextSector + 1) % CFG.sectors;
    if (car.nextSector === 0) car.allSectors = true;
  }
  // Crossing the line with every sector passed completes a lap.
  if (car.sPrevCross === undefined) car.sPrevCross = near.s;
  const crossed = car.sPrevCross > 0.85 && near.s < 0.15;
  car.sPrevCross = near.s;
  if (crossed && car.allSectors && !car.finished) {
    const lapMs = world.raceTime * 1000 - car.lapStartT;
    car.lastLap = lapMs;
    if (car.bestLap == null || lapMs < car.bestLap) {
      car.bestLap = lapMs;
      if (car.driver.player) {
        world.banner = { text: `★ NEW BEST LAP ${formatTime(lapMs)}`, kind: 'best', t: CFG.bestLapBannerTime };
        if (sound) sound.lapChime();
      }
    } else if (car.driver.player && sound) {
      sound.lapChime();
    }
    car.lapStartT = world.raceTime * 1000;
    car.allSectors = false;
    car.nextSector = 0;
    car.lap += 1;
    if (car.lap > CFG.totalLaps) {
      car.finished = true;
      car.finishTime = world.raceTime * 1000;
      if (car.driver.player) {
        world.slowmoT = CFG.slowmoTime;
        if (sound) sound.fanfare();
      }
    } else if (car.driver.player && car.lap === CFG.totalLaps) {
      world.banner = { text: 'FINAL LAP', kind: 'final', t: CFG.finalLapBannerTime };
      world.finalLapShown = true;
    }
  }
}

function buildResults(world) {
  const order = racePositions(world);
  const winner = order[0];
  const rows = order.map((car) => {
    let total = car.finishTime;
    if (total == null) {
      // Still out on track when the results were called: project the finish
      // from the progress left and the car's best lap pace.
      const remaining = (CFG.totalLaps - car.lap + (1 - car.s)) * (car.bestLap ?? 16000);
      total = world.raceTime * 1000 + remaining;
    }
    return {
      name: car.driver.name,
      num: car.driver.num,
      color: car.driver.color,
      player: car.driver.player,
      position: car.position,
      bestLap: car.bestLap,
      total,
      gap: total - winner.finishTime,
    };
  });
  return { rows, winnerIsPlayer: winner.driver.player, winnerTime: winner.finishTime };
}

// ------------------------------------------------------------------ step ---

export function startCountdown(world) {
  world.phase = 'countdown';
  world.countdownT = CFG.countdownStep * 3;
  world.countdownShown = 3;
}

export function resetRace(world) {
  const fresh = createWorld(world.seed);
  // Keep the persistent best and the mute setting across restarts.
  fresh.bestRace = world.bestRace;
  fresh.muted = world.muted;
  Object.keys(fresh).forEach((k) => {
    world[k] = fresh[k];
  });
  startCountdown(world);
}

export function stepWorld(world, input, dt, sound) {
  world.time += dt;
  for (const pad of world.pads) {
    pad.cooldown = Math.max(0, pad.cooldown - dt);
  }
  // Countdown lights tick down, then GO.
  if (world.phase === 'countdown') {
    world.countdownT -= dt;
    const shown = Math.ceil(world.countdownT / CFG.countdownStep);
    if (shown !== world.countdownShown && shown >= 1) {
      world.countdownShown = shown;
      if (sound) sound.beep(false);
    }
    if (world.countdownT <= 0) {
      world.phase = 'race';
      world.raceTime = 0;
      for (const car of world.cars) {
        car.lapStartT = 0;
        car.sPrevCross = car.s;
      }
      if (sound) sound.beep(true);
    }
    stepParticles(world, dt);
    return;
  }
  if (world.phase !== 'race') {
    stepParticles(world, dt);
    return;
  }

  world.raceTime += dt;
  if (world.slowmoT > 0) world.slowmoT -= dt;

  // Drive every car: the player from the keys, rivals from the AI.
  const player = playerCar(world);
  for (const car of world.cars) {
    const ctrl = car.driver.player
      ? {
          throttle: input.throttle ? 1 : 0,
          brake: input.brake,
          reverse: input.reverse,
          steer: input.steer,
        }
      : aiControl(car, world, dt);
    const prevBoost = car.boostT > 0;
    stepCar(world, car, ctrl, dt);
    if (car.boostT > 0 && !prevBoost && car.driver.player && sound) sound.whoosh();
    stepRaceLogic(world, car, dt, sound);
  }

  racePositions(world);
  if (player.position !== world.playerPos) {
    const up = player.position < world.playerPos;
    world.toasts.push({
      text: `${up ? '▲ UP TO' : '▼ DOWN TO'} ${ordinal(player.position)}`,
      kind: up ? 'up' : 'down',
      t: CFG.toastTime,
    });
    world.playerPos = player.position;
  }
  for (let i = world.toasts.length - 1; i >= 0; i--) {
    world.toasts[i].t -= dt;
    if (world.toasts[i].t <= 0) world.toasts.splice(i, 1);
  }
  if (world.banner) {
    world.banner.t -= dt;
    if (world.banner.t <= 0) world.banner = null;
  }

  // Crowd waves when any car sweeps past the stand.
  let nearStand = false;
  for (const car of world.cars) {
    const dx = car.x - 1310;
    const dy = car.y - 1700;
    if (dx * dx + dy * dy < CFG.crowdWaveDist * CFG.crowdWaveDist) {
      nearStand = true;
      break;
    }
  }
  world.crowdWave += ((nearStand ? 1 : 0) - world.crowdWave) * Math.min(1, 3 * dt);

  stepParticles(world, dt);

  // Results: once the player is home, give the field a moment to finish,
  // then call it.
  const allDone = world.cars.every((c) => c.finished);
  if ((player.finished && world.slowmoT <= 0) || allDone) {
    if (!world.results) {
      world.results = buildResults(world);
      world.phase = 'results';
      world.resultsAt = world.raceTime;
      if (player.finishTime != null) {
        const total = player.finishTime;
        if (world.bestRace == null || total < world.bestRace) {
          world.bestRace = total;
          try {
            window.localStorage.setItem(CFG.bestKey, String(total));
          } catch {
            // Private mode: the best time just lives for this session.
          }
        }
      }
    }
  }
}

function ordinal(n) {
  if (n === 1) return '1ST';
  if (n === 2) return '2ND';
  if (n === 3) return '3RD';
  return `${n}TH`;
}

export { formatTime, ordinal };

// The AI controller, reused as the autopilot that drives the player car
// while a screenshot is being staged.
export { aiControl as autopilotControl };
