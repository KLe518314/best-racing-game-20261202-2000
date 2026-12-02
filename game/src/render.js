// All canvas drawing: the track (pre-rendered once to an offscreen layer),
// boost pads, crowd, gantry, cars, particles, HUD, minimap and every menu.
import { CFG } from './config.js';
import { formatTime, ordinal } from './world.js';

function clamp(v, a, b) {
  return v < a ? a : v < b ? v : b;
}

// --------------------------------------------------------- static layer ---

// The ground never changes during a race, so paint it once onto a
// world-sized offscreen canvas: grass, dirt runoff, asphalt, kerbs, the
// centre line, the checkered start line, the EMBER LOOP paint, tyre walls,
// trees and the grandstand shell.
function buildStaticLayer(world) {
  const layer = document.createElement('canvas');
  layer.width = CFG.worldWidth;
  layer.height = CFG.worldHeight;
  const g = layer.getContext('2d');
  const track = world.track;

  g.fillStyle = '#2f8f43';
  g.fillRect(0, 0, CFG.worldWidth, CFG.worldHeight);
  for (const b of world.decor.blobs) {
    g.fillStyle = b.shade;
    g.globalAlpha = 0.5;
    g.beginPath();
    g.ellipse(b.x, b.y, b.rx, b.ry, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;

  const path = () => {
    g.beginPath();
    for (let i = 0; i <= track.count; i++) {
      const s = track.samples[i % track.count];
      if (i === 0) g.moveTo(s.x, s.y);
      else g.lineTo(s.x, s.y);
    }
    g.closePath();
  };

  // Dirt runoff outside the asphalt.
  g.strokeStyle = '#8a6a42';
  g.lineWidth = CFG.trackWidth + 96;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  path();
  g.stroke();
  // Asphalt.
  g.strokeStyle = '#3a3f47';
  g.lineWidth = CFG.trackWidth;
  path();
  g.stroke();
  // Asphalt edge lines.
  g.strokeStyle = '#e8e8e8';
  g.lineWidth = 4;
  path();
  g.stroke();
  g.strokeStyle = '#3a3f47';
  g.lineWidth = CFG.trackWidth - 12;
  path();
  g.stroke();

  // Kerbs: red-white blocks on the inside of the hard bends.
  for (const k of world.decor.kerbs) {
    g.save();
    g.translate(k.x, k.y);
    g.rotate(k.angle);
    g.fillStyle = k.red ? '#e23b3b' : '#f5f5f5';
    g.fillRect(-14, -8, 28, 16);
    g.restore();
  }

  // Centre dashed line.
  g.strokeStyle = 'rgba(240, 240, 240, 0.55)';
  g.lineWidth = 5;
  g.setLineDash([34, 44]);
  path();
  g.stroke();
  g.setLineDash([]);

  // Start/finish: a checkered band across the asphalt at progress 0.
  const start = track.pointAt(0);
  const half = CFG.trackWidth / 2;
  g.save();
  g.translate(start.x, start.y);
  g.rotate(start.angle);
  const cols = 10;
  const rows = 2;
  const cw = (half * 2) / cols;
  const ch = 26 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      g.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f8f8f8';
      g.fillRect(-half + c * cw, -13 + r * ch, cw, ch);
    }
  }
  // EMBER LOOP painted big on the asphalt just past the line.
  g.rotate(0);
  g.fillStyle = 'rgba(255, 255, 255, 0.85)';
  g.font = 'bold 64px Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('EMBER LOOP', 170, 0);
  g.restore();

  // Tyre walls: stacked dark rings outside the corners.
  for (const w of world.decor.walls) {
    g.fillStyle = '#1c1e22';
    g.beginPath();
    g.arc(w.x, w.y, w.r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#3d4148';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(w.x, w.y, w.r - 4, 0, Math.PI * 2);
    g.stroke();
  }

  // Trees.
  for (const t of world.decor.trees) {
    g.fillStyle = '#5d4023';
    g.beginPath();
    g.arc(t.x, t.y + 4, 5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = t.shade;
    g.beginPath();
    g.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.beginPath();
    g.arc(t.x - 5, t.y - 5, t.r * 0.45, 0, Math.PI * 2);
    g.fill();
  }

  // Grandstand shell along the main straight (the crowd dots are drawn live).
  g.fillStyle = '#5b6470';
  g.fillRect(880, 1660, 860, 96);
  g.fillStyle = '#39404a';
  g.fillRect(880, 1660, 860, 14);
  g.fillStyle = '#e8e8e8';
  g.font = 'bold 20px Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText('GRANDSTAND', 1310, 1780);
  return layer;
}

// ------------------------------------------------------------------ cars ---

function drawCar(g, car) {
  const L = CFG.carLength;
  const W = CFG.carWidth;
  g.save();
  g.translate(car.x, car.y);
  g.rotate(car.angle);
  // Boost glow.
  if (car.boostT > 0) {
    g.shadowColor = '#22d3ee';
    g.shadowBlur = 26;
  } else {
    g.shadowColor = 'rgba(0,0,0,0.45)';
    g.shadowBlur = 8;
    g.shadowOffsetY = 4;
  }
  // Body.
  g.fillStyle = car.driver.color;
  g.beginPath();
  g.roundRect(-L / 2, -W / 2, L, W, 8);
  g.fill();
  g.shadowColor = 'transparent';
  g.shadowBlur = 0;
  g.shadowOffsetY = 0;
  // Nose stripe and windshield.
  g.fillStyle = car.driver.dark;
  g.beginPath();
  g.roundRect(L / 2 - 12, -W / 2 + 3, 9, W - 6, 3);
  g.fill();
  g.fillStyle = '#101418';
  g.beginPath();
  g.roundRect(-6, -W / 2 + 3, 14, W - 6, 4);
  g.fill();
  // Number roundel.
  g.fillStyle = '#f8f8f8';
  g.beginPath();
  g.arc(-2, 0, 8.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#111111';
  g.font = 'bold 11px Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(car.driver.num), -2, 0.5);
  g.restore();

  // Player marker: a white ring, a YOU tag and a floating triangle.
  if (car.driver.player) {
    g.save();
    g.translate(car.x, car.y);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(0, 0, 32, 0, Math.PI * 2);
    g.stroke();
    const bob = Math.sin(Date.now() / 240) * 3;
    g.rotate(car.angle);
    g.translate(0, -34 + bob);
    g.rotate(-car.angle);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(0, -8);
    g.lineTo(7, 5);
    g.lineTo(-7, 5);
    g.closePath();
    g.fill();
    g.font = 'bold 11px Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText('YOU', 0, -16 + bob);
    g.restore();
  }
}

// ------------------------------------------------------------------- HUD ---

function panel(g, x, y, w, h) {
  g.fillStyle = 'rgba(10, 14, 20, 0.72)';
  g.beginPath();
  g.roundRect(x, y, w, h, 10);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.18)';
  g.lineWidth = 1;
  g.stroke();
}

function drawHud(g, world) {
  const player = world.cars[0];
  const speedKmh = Math.round(Math.hypot(player.vx, player.vy) * CFG.kmhPerUnit);
  const W = CFG.canvasWidth;

  // Top-left: lap, race time, best lap.
  panel(g, 16, 14, 218, 92);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#ffffff';
  g.font = 'bold 26px Arial, sans-serif';
  g.fillText(`LAP ${Math.min(player.lap, CFG.totalLaps)}/${CFG.totalLaps}`, 30, 46);
  g.fillStyle = '#cbd5e1';
  g.font = '16px Arial, sans-serif';
  g.fillText(`TIME ${formatTime(world.raceTime * 1000)}`, 30, 72);
  g.fillText(`BEST ${formatTime(player.bestLap)}`, 30, 94);

  // Top-centre: position.
  panel(g, W / 2 - 70, 14, 140, 64);
  g.textAlign = 'center';
  g.fillStyle = player.position === 1 ? '#fbbf24' : '#ffffff';
  g.font = 'bold 34px Arial, sans-serif';
  g.fillText(ordinal(player.position), W / 2, 50);
  g.fillStyle = '#cbd5e1';
  g.font = '14px Arial, sans-serif';
  g.fillText(`/ ${world.cars.length}`, W / 2, 68);

  // Position-change toast just under the position panel.
  const toast = world.toasts[world.toasts.length - 1];
  if (toast) {
    g.globalAlpha = clamp(toast.t / 0.6, 0, 1);
    g.fillStyle = toast.kind === 'up' ? '#16a34a' : '#dc2626';
    g.beginPath();
    g.roundRect(W / 2 - 92, 88, 184, 30, 15);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = 'bold 16px Arial, sans-serif';
    g.fillText(toast.text, W / 2, 109);
    g.globalAlpha = 1;
  }

  // Top-right: speed and a bar.
  panel(g, W - 234, 14, 218, 92);
  g.textAlign = 'right';
  g.fillStyle = '#ffffff';
  g.font = 'bold 34px Arial, sans-serif';
  g.fillText(`${speedKmh}`, W - 66, 52);
  g.fillStyle = '#cbd5e1';
  g.font = '16px Arial, sans-serif';
  g.fillText('km/h', W - 30, 52);
  g.fillStyle = 'rgba(255,255,255,0.2)';
  g.fillRect(W - 204, 66, 174, 10);
  const frac = clamp(speedKmh / 220, 0, 1);
  g.fillStyle = player.boostT > 0 ? '#22d3ee' : '#ff7a1a';
  g.fillRect(W - 204, 66, 174 * frac, 10);

  // Bottom-centre: lap-progress bar with a dot per car.
  const bar = CFG.progressBar;
  g.fillStyle = 'rgba(10, 14, 20, 0.72)';
  g.beginPath();
  g.roundRect(bar.x - 10, bar.y - 8, bar.w + 20, bar.h + 16, 10);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.25)';
  g.fillRect(bar.x, bar.y, bar.w, bar.h);
  for (const car of world.cars) {
    const prog = clamp(((Math.min(car.lap, CFG.totalLaps) - 1) + car.s) / CFG.totalLaps, 0, 1);
    const x = bar.x + prog * bar.w;
    g.fillStyle = car.driver.color;
    g.beginPath();
    g.arc(x, bar.y + bar.h / 2, car.driver.player ? 7 : 5, 0, Math.PI * 2);
    g.fill();
    if (car.driver.player) {
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2;
      g.stroke();
    }
  }

  drawMinimap(g, world);
}

function drawMinimap(g, world) {
  const m = CFG.minimap;
  panel(g, m.x, m.y, m.w, m.h);
  const track = world.track;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of track.samples) {
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.y > maxY) maxY = s.y;
  }
  const pad = 12;
  const scale = Math.min((m.w - pad * 2) / (maxX - minX), (m.h - pad * 2 - 16) / (maxY - minY));
  const ox = m.x + pad + ((m.w - pad * 2) - (maxX - minX) * scale) / 2;
  const oy = m.y + pad + ((m.h - pad * 2 - 16) - (maxY - minY) * scale) / 2;
  const mapX = (x) => ox + (x - minX) * scale;
  const mapY = (y) => oy + (y - minY) * scale;
  g.strokeStyle = '#e8e8e8';
  g.lineWidth = 2.5;
  g.lineJoin = 'round';
  g.beginPath();
  track.samples.forEach((s, i) => {
    if (i === 0) g.moveTo(mapX(s.x), mapY(s.y));
    else g.lineTo(mapX(s.x), mapY(s.y));
  });
  g.closePath();
  g.stroke();
  for (const car of world.cars) {
    g.fillStyle = car.driver.color;
    g.beginPath();
    g.arc(mapX(car.x), mapY(car.y), car.driver.player ? 5 : 3.5, 0, Math.PI * 2);
    g.fill();
    if (car.driver.player) {
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.5;
      g.stroke();
    }
  }
  g.fillStyle = '#cbd5e1';
  g.font = 'bold 11px Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText('EMBER LOOP', m.x + m.w / 2, m.y + m.h - 6);
}

// -------------------------------------------------------------- overlays ---

function drawBoostPads(g, world) {
  for (const pad of world.pads) {
    const cooling = pad.cooldown > 0;
    g.save();
    g.translate(pad.x, pad.y);
    g.rotate(pad.angle);
    g.globalAlpha = cooling ? 0.3 : 0.95;
    g.fillStyle = '#22d3ee';
    for (let i = -1; i <= 1; i++) {
      g.beginPath();
      g.moveTo(-34 + i * 30, -46);
      g.lineTo(-12 + i * 30, 0);
      g.lineTo(-34 + i * 30, 46);
      g.lineTo(-20 + i * 30, 0);
      g.closePath();
      g.fill();
    }
    g.globalAlpha = 1;
    g.restore();
  }
}

function drawCrowd(g, world) {
  const amp = 1.5 + world.crowdWave * 5;
  for (const dot of world.crowd) {
    const bob = Math.sin(world.time * 3 + dot.phase) * amp;
    g.fillStyle = dot.color;
    g.beginPath();
    g.arc(dot.x, dot.y + bob, 4, 0, Math.PI * 2);
    g.fill();
  }
}

function drawGantry(g, world) {
  const start = world.track.pointAt(0);
  const half = CFG.trackWidth / 2 + 18;
  const px = start.nx;
  const py = start.ny;
  const tx = start.tx;
  const ty = start.ty;
  // Posts and beam across the track.
  g.strokeStyle = '#22262c';
  g.lineWidth = 10;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(start.x + px * -half, start.y + py * -half);
  g.lineTo(start.x + px * -half, start.y + py * -half - 84);
  g.moveTo(start.x + px * half, start.y + py * half);
  g.lineTo(start.x + px * half, start.y + py * half - 84);
  g.moveTo(start.x + px * -half, start.y + py * -half - 84);
  g.lineTo(start.x + px * half, start.y + py * half - 84);
  g.stroke();
  // Three lights: lit on the title screen, counting down, out at GO.
  let lit = 0;
  if (world.phase === 'title') lit = 3;
  else if (world.phase === 'countdown') lit = world.countdownShown;
  for (let i = -1; i <= 1; i++) {
    const lx = start.x + px * i * 34;
    const ly = start.y + py * i * 34 - 84;
    g.fillStyle = '#111418';
    g.beginPath();
    g.arc(lx, ly, 13, 0, Math.PI * 2);
    g.fill();
    if (i + 2 <= lit) {
      g.fillStyle = '#ff2d2d';
      g.shadowColor = '#ff2d2d';
      g.shadowBlur = 18;
      g.beginPath();
      g.arc(lx, ly, 10, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
    }
  }
  // Small flag on top of the beam.
  g.fillStyle = '#ff7a1a';
  g.fillRect(start.x - 2, start.y - 118, 4, 34);
  g.beginPath();
  g.moveTo(start.x + 2, start.y - 118);
  g.lineTo(start.x + 30, start.y - 110);
  g.lineTo(start.x + 2, start.y - 102);
  g.closePath();
  g.fill();
}

function drawParticles(g, world) {
  for (const p of world.particles) {
    const a = 1 - p.life / p.maxLife;
    if (p.kind === 'smoke') {
      g.fillStyle = `rgba(226, 232, 240, ${0.55 * a})`;
      g.beginPath();
      g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      g.fill();
    } else if (p.kind === 'spark') {
      g.fillStyle = `rgba(255, 190, 60, ${a})`;
      g.beginPath();
      g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      g.fill();
    } else {
      g.fillStyle = `rgba(34, 211, 238, ${a})`;
      g.beginPath();
      g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      g.fill();
    }
  }
}

function centerText(g, text, y, font, color) {
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillStyle = color;
  g.fillText(text, CFG.canvasWidth / 2, y);
}

function drawTitle(g, world) {
  g.fillStyle = 'rgba(8, 10, 16, 0.62)';
  g.fillRect(0, 0, CFG.canvasWidth, CFG.canvasHeight);
  centerText(g, 'APEX DRIFT', 168, 'bold 96px Arial, sans-serif', '#ffffff');
  centerText(g, 'SUNSET GRAND PRIX', 224, 'bold 34px Arial, sans-serif', '#ff7a1a');
  centerText(g, 'EMBER LOOP  •  3 LAPS  •  4 DRIVERS', 268, '20px Arial, sans-serif', '#e2e8f0');
  // Driver roster.
  const rosterY = 296;
  world.cars.forEach((car, i) => {
    const x = CFG.canvasWidth / 2 + (i - 1.5) * 190;
    g.fillStyle = car.driver.color;
    g.beginPath();
    g.roundRect(x - 78, rosterY, 156, 58, 10);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = 'bold 22px Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText(`#${car.driver.num} ${car.driver.name}`, x, rosterY + 37);
  });
  // Start button.
  const b = CFG.startButton;
  g.fillStyle = '#ff7a1a';
  g.beginPath();
  g.roundRect(b.x, b.y, b.w, b.h, 12);
  g.fill();
  g.fillStyle = '#ffffff';
  g.font = 'bold 28px Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText('START RACE', b.x + b.w / 2, b.y + 42);
  centerText(g, 'Arrows / WASD drive  •  Space brake  •  P pause  •  M mute  •  R restart', 580, '17px Arial, sans-serif', '#cbd5e1');
  if (world.bestRace != null) {
    centerText(g, `BEST RACE  ${formatTime(world.bestRace)}`, 616, 'bold 18px Arial, sans-serif', '#fbbf24');
  }
  centerText(g, 'Sunset over Ember Loop. First across the line after 3 laps wins.', 652, '15px Arial, sans-serif', '#94a3b8');
}

function drawResults(g, world) {
  const res = world.results;
  g.fillStyle = 'rgba(8, 10, 16, 0.72)';
  g.fillRect(0, 0, CFG.canvasWidth, CFG.canvasHeight);
  const title = res.winnerIsPlayer ? '★ YOU WIN ★' : 'RACE COMPLETE';
  centerText(g, title, 118, 'bold 58px Arial, sans-serif', res.winnerIsPlayer ? '#fbbf24' : '#ffffff');
  centerText(g, 'SUNSET GRAND PRIX — EMBER LOOP', 152, '18px Arial, sans-serif', '#cbd5e1');
  // Table.
  const x0 = 330;
  const y0 = 196;
  const rowH = 52;
  const colW = [70, 260, 190, 190, 170];
  g.font = 'bold 16px Arial, sans-serif';
  g.textAlign = 'left';
  g.fillStyle = '#94a3b8';
  const headers = ['POS', 'DRIVER', 'BEST LAP', 'TOTAL', 'GAP'];
  let cx = x0;
  headers.forEach((h, i) => {
    g.fillText(h, cx, y0);
    cx += colW[i];
  });
  g.strokeStyle = 'rgba(255,255,255,0.25)';
  g.beginPath();
  g.moveTo(x0, y0 + 12);
  g.lineTo(x0 + colW.reduce((a, b) => a + b, 0), y0 + 12);
  g.stroke();
  res.rows.forEach((row, i) => {
    const y = y0 + 12 + (i + 1) * rowH;
    if (row.player) {
      g.fillStyle = 'rgba(255, 122, 26, 0.22)';
      g.beginPath();
      g.roundRect(x0 - 14, y - 34, colW.reduce((a, b) => a + b, 0) + 28, rowH - 6, 8);
      g.fill();
    }
    g.fillStyle = '#ffffff';
    g.font = 'bold 24px Arial, sans-serif';
    g.fillText(ordinal(row.position), x0, y);
    g.fillStyle = row.color;
    g.beginPath();
    g.arc(x0 + colW[0] + 16, y - 8, 10, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = 'bold 22px Arial, sans-serif';
    g.fillText(`#${row.num} ${row.name}${row.player ? '  (YOU)' : ''}`, x0 + colW[0] + 34, y);
    g.font = '20px Arial, sans-serif';
    g.fillStyle = '#e2e8f0';
    g.fillText(formatTime(row.bestLap), x0 + colW[0] + colW[1], y);
    g.fillText(formatTime(row.total), x0 + colW[0] + colW[1] + colW[2], y);
    g.fillText(row.position === 1 ? '—' : `+${((row.gap ?? 0) / 1000).toFixed(2)}s`, x0 + colW[0] + colW[1] + colW[2] + colW[3], y);
  });
  // Race again button.
  const b = CFG.againButton;
  g.fillStyle = '#ff7a1a';
  g.beginPath();
  g.roundRect(b.x, b.y, b.w, b.h, 12);
  g.fill();
  g.fillStyle = '#ffffff';
  g.font = 'bold 24px Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText('RACE AGAIN  (R)', b.x + b.w / 2, b.y + 38);
}

// ----------------------------------------------------------------- main ---

export function draw(ctx, world) {
  const g = ctx;
  if (!world._static) world._static = buildStaticLayer(world);
  const player = world.cars[0];
  const zoom = world.shotCam ? world.shotCam.zoom : CFG.cameraZoom;
  const vw = CFG.canvasWidth / zoom;
  const vh = CFG.canvasHeight / zoom;
  let camX = clamp(player.x - vw / 2, -80, CFG.worldWidth - vw + 80);
  let camY = clamp(player.y - vh / 2, -80, CFG.worldHeight - vh + 80);

  // A staged shot may pin the camera (the battle shot pulls back so the
  // hairpin dice and the grandstand share the frame).
  if (world.shotCam) {
    camX = clamp(world.shotCam.x - vw / 2, -80, CFG.worldWidth - vw + 80);
    camY = clamp(world.shotCam.y - vh / 2, -80, CFG.worldHeight - vh + 80);
  }

  // Title and results keep the camera on the start line so the grid, the
  // gantry and the checkered line stay in frame.
  if (world.phase === 'title' || world.phase === 'results') {
    const start = world.track.pointAt(0);
    camX = clamp(start.x - vw / 2, -80, CFG.worldWidth - vw + 80);
    camY = clamp(start.y - vh / 2 - 100, -80, CFG.worldHeight - vh + 80);
  }

  g.save();
  g.clearRect(0, 0, CFG.canvasWidth, CFG.canvasHeight);
  g.scale(zoom, zoom);
  g.translate(-camX, -camY);
  g.drawImage(world._static, 0, 0);
  drawBoostPads(g, world);
  drawCrowd(g, world);
  drawGantry(g, world);
  drawParticles(g, world);
  for (const car of world.cars) drawCar(g, car);
  g.restore();

  // Screen-space overlays.
  if (world.phase === 'title') {
    drawTitle(g, world);
    return;
  }
  drawHud(g, world);
  if (world.phase === 'countdown') {
    const n = world.countdownShown;
    g.fillStyle = 'rgba(8, 10, 16, 0.35)';
    g.fillRect(0, 0, CFG.canvasWidth, CFG.canvasHeight);
    centerText(g, String(n), 400, 'bold 190px Arial, sans-serif', n === 1 ? '#ff7a1a' : '#ffffff');
    centerText(g, 'GET READY', 470, 'bold 28px Arial, sans-serif', '#e2e8f0');
  }
  if (world.phase === 'race' || world.phase === 'results') {
    const playerCar = world.cars[0];
    if (playerCar.wrongWayT > 0 && world.phase === 'race') {
      g.globalAlpha = 0.6 + 0.4 * Math.sin(world.time * 10);
      centerText(g, '⚠ WRONG WAY ⚠', 190, 'bold 44px Arial, sans-serif', '#ef4444');
      g.globalAlpha = 1;
    }
    if (world.banner) {
      const b = world.banner;
      g.globalAlpha = clamp(b.t / 0.6, 0, 1);
      const color = b.kind === 'best' ? '#fbbf24' : '#ffffff';
      g.fillStyle = b.kind === 'best' ? 'rgba(251, 191, 36, 0.18)' : 'rgba(255,255,255,0.14)';
      g.beginPath();
      g.roundRect(CFG.canvasWidth / 2 - 260, 216, 520, 54, 27);
      g.fill();
      centerText(g, b.text, 254, 'bold 32px Arial, sans-serif', color);
      g.globalAlpha = 1;
    }
    if (world.slowmoT > 0 && playerCar.finished) {
      g.fillStyle = 'rgba(10, 14, 20, 0.8)';
      g.beginPath();
      g.roundRect(CFG.canvasWidth / 2 - 150, 300, 300, 44, 22);
      g.fill();
      centerText(g, '◐ PHOTO FINISH', 330, 'bold 24px Arial, sans-serif', '#ffffff');
    }
  }
  if (world.phase === 'results' && world.results) {
    drawResults(g, world);
  }
  if (world.paused) {
    g.fillStyle = 'rgba(8, 10, 16, 0.6)';
    g.fillRect(0, 0, CFG.canvasWidth, CFG.canvasHeight);
    centerText(g, 'PAUSED', 360, 'bold 72px Arial, sans-serif', '#ffffff');
    centerText(g, 'Press P to resume', 410, '20px Arial, sans-serif', '#cbd5e1');
  }
}
