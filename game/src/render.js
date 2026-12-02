// Canvas rendering: a pre-rendered static track layer, dynamic cars/particles,
// HUD (lap, position, speed, progress) and menu screens. All art is drawn in code.
import { TRACK_MODEL, BOOST_PAD_SPOTS } from './world.js';
import { TRACK, RACE, CAR, CARS, WORLD, GAME_NAME, GAME_SUBTITLE, TRACK_NAME, KMH } from './config.js';
import { makeRng } from './random.js';

export function fmtTime(t) {
  if (t === null || t === undefined || !Number.isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.staticLayer = null;
    this.buildStatic();
  }

  // ---- static track layer (painted once) ----
  buildStatic() {
    const c = document.createElement('canvas');
    c.width = WORLD.w;
    c.height = WORLD.h;
    const x = c.getContext('2d');
    const rng = makeRng(20261202);
    // Grass with mow stripes.
    x.fillStyle = '#4c9a45';
    x.fillRect(0, 0, WORLD.w, WORLD.h);
    for (let i = 0; i < 26; i++) {
      x.fillStyle = i % 2 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.05)';
      x.fillRect(0, i * 84, WORLD.w, 84);
    }
    // Grass mottling.
    for (let i = 0; i < 500; i++) {
      const gx = rng() * WORLD.w;
      const gy = rng() * WORLD.h;
      x.fillStyle = rng() < 0.5 ? 'rgba(0,60,0,0.08)' : 'rgba(255,255,200,0.05)';
      x.beginPath();
      x.ellipse(gx, gy, 20 + rng() * 60, 14 + rng() * 40, rng() * Math.PI, 0, Math.PI * 2);
      x.fill();
    }
    const s = TRACK_MODEL.samples;
    const m = s.length;
    const path = (offset) => {
      x.beginPath();
      for (let i = 0; i <= m; i++) {
        const p = s[i % m];
        const px = p.x + p.nx * offset;
        const py = p.y + p.ny * offset;
        if (i === 0) x.moveTo(px, py);
        else x.lineTo(px, py);
      }
      x.closePath();
    };
    // Gravel runoff, then asphalt.
    x.lineJoin = 'round';
    x.lineCap = 'round';
    path(0);
    x.strokeStyle = '#8a7a5c';
    x.lineWidth = (TRACK.halfWidth + TRACK.wallExtra + 16) * 2;
    x.stroke();
    path(0);
    x.strokeStyle = '#3b3e46';
    x.lineWidth = TRACK.halfWidth * 2;
    x.stroke();
    // Asphalt texture: faint patches.
    for (let i = 0; i < 240; i++) {
      const idx = Math.floor(rng() * m);
      const p = s[idx];
      const off = (rng() - 0.5) * TRACK.halfWidth * 1.6;
      x.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.06)';
      x.beginPath();
      x.ellipse(p.x + p.nx * off, p.y + p.ny * off, 14 + rng() * 30, 8 + rng() * 18, rng() * Math.PI, 0, Math.PI * 2);
      x.fill();
    }
    // Kerbs on the outside of sharp corners (red/white blocks).
    for (let i = 0; i < m; i++) {
      if (s[i].curv < 0.0016) continue;
      const p = s[i];
      // Outside by turn direction: left turn => outside is right (negative normal).
      const a0 = Math.atan2(s[(i + 1) % m].ty, s[(i + 1) % m].tx);
      const a1 = Math.atan2(s[i].ty, s[i].tx);
      let dA = a0 - a1;
      while (dA > Math.PI) dA -= 2 * Math.PI;
      while (dA < -Math.PI) dA += 2 * Math.PI;
      const out = dA > 0 ? -1 : 1; // left turn => outside is right (negative normal)
      const cx = p.x + p.nx * out * (TRACK.halfWidth + 8);
      const cy = p.y + p.ny * out * (TRACK.halfWidth + 8);
      x.fillStyle = (Math.floor(i / 3) % 2 === 0) ? '#e23b3b' : '#f5f5f5';
      x.save();
      x.translate(cx, cy);
      x.rotate(Math.atan2(p.ty, p.tx));
      x.fillRect(-7, -7, 14, 14);
      x.restore();
    }
    // White edge lines.
    for (const off of [-TRACK.halfWidth + 3, TRACK.halfWidth - 3]) {
      path(off);
      x.strokeStyle = 'rgba(255,255,255,0.85)';
      x.lineWidth = 4;
      x.stroke();
    }
    // Centre dashed line.
    x.setLineDash([26, 30]);
    path(0);
    x.strokeStyle = 'rgba(255,214,90,0.75)';
    x.lineWidth = 4;
    x.stroke();
    x.setLineDash([]);
    // Start/finish checker band at sample 0.
    {
      const p = s[0];
      const cols = 12;
      const rows = 2;
      const cw = (TRACK.halfWidth * 2) / cols;
      const ch = 16;
      x.save();
      x.translate(p.x, p.y);
      x.rotate(Math.atan2(p.ty, p.tx));
      for (let rI = 0; rI < rows; rI++) {
        for (let cI = 0; cI < cols; cI++) {
          x.fillStyle = (rI + cI) % 2 === 0 ? '#111' : '#fff';
          x.fillRect(-TRACK.halfWidth + cI * cw, -ch + rI * ch, cw, ch);
        }
      }
      x.restore();
    }
    // Painted track name on the main straight.
    {
      const p = s[10];
      x.save();
      x.translate(p.x, p.y);
      x.rotate(Math.atan2(p.ty, p.tx));
      x.fillStyle = 'rgba(255,255,255,0.28)';
      x.font = '900 64px Arial, sans-serif';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText('EMBER LOOP', 0, 0);
      x.restore();
    }
    // Grandstands along the main straight (below the track) + one at the hairpin.
    // Bases are painted here; the crowd dots are stored and drawn per-frame so
    // they can wave when cars pass the main straight.
    this.stands = [
      { x: 700, y: 1930, w: 620, h: 64, rows: 4 },
      { x: 1500, y: 1930, w: 620, h: 64, rows: 4 },
      { x: 2900, y: 620, w: 90, h: 420, rows: 3 },
    ];
    this.crowd = [];
    const crowdColors = ['#ff5a5a', '#ffd23b', '#4db2ff', '#ffffff', '#7CFC98'];
    for (let si = 0; si < this.stands.length; si++) {
      const st = this.stands[si];
      x.fillStyle = '#5b6470';
      rr(x, st.x - st.w / 2, st.y - st.h / 2, st.w, st.h, 8);
      x.fill();
      for (let rI = 0; rI < st.rows; rI++) {
        for (let cI = 0; cI < Math.floor(st.w / 14); cI++) {
          this.crowd.push({
            x: st.x - st.w / 2 + 10 + cI * 14,
            y: st.y - st.h / 2 + 12 + rI * 15,
            color: crowdColors[Math.floor(rng() * crowdColors.length)],
            phase: rng() * Math.PI * 2,
            stand: si,
          });
        }
      }
    }
    // Trees scattered on the grass, clear of the track.
    for (let i = 0; i < 90; i++) {
      const tx = 60 + rng() * (WORLD.w - 120);
      const ty = 60 + rng() * (WORLD.h - 120);
      let clear = true;
      for (let k = 0; k < m; k += 6) {
        if (Math.hypot(s[k].x - tx, s[k].y - ty) < TRACK.halfWidth + 150) { clear = false; break; }
      }
      if (!clear) continue;
      x.fillStyle = 'rgba(0,0,0,0.18)';
      x.beginPath();
      x.ellipse(tx + 8, ty + 10, 26, 18, 0, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = rng() < 0.5 ? '#2e7d32' : '#388e3c';
      x.beginPath();
      x.arc(tx, ty, 22 + rng() * 8, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = 'rgba(255,255,255,0.12)';
      x.beginPath();
      x.arc(tx - 6, ty - 7, 10, 0, Math.PI * 2);
      x.fill();
    }
    // Tyre stacks guarding the hairpin and the S-curves.
    const stackAt = (sx, sy) => {
      for (let k = 0; k < 3; k++) {
        x.fillStyle = '#22242a';
        x.beginPath();
        x.arc(sx + k * 4, sy + k * 3, 13, 0, Math.PI * 2);
        x.fill();
        x.strokeStyle = '#e8e8e8';
        x.lineWidth = 2;
        x.beginPath();
        x.arc(sx + k * 4, sy + k * 3, 8, 0, Math.PI * 2);
        x.stroke();
      }
    };
    stackAt(2960, 640);
    stackAt(2700, 380);
    stackAt(1500, 160);
    stackAt(240, 900);
    this.staticLayer = c;
  }

  // ---- per-frame render ----
  draw(race, view) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);
    const cam = view.camera;
    const scale = view.scale;
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(scale, scale);
    ctx.translate(-cam.x, -cam.y);
    // Static track.
    ctx.drawImage(this.staticLayer, 0, 0);
    // Boost pads (pulsing chevrons) and the waving grandstand crowd.
    this.drawBoostPads(view);
    this.drawCrowd(race, view);
    // Skid marks.
    for (const sk of race.skids) {
      if (sk.life <= 0) continue;
      ctx.strokeStyle = `rgba(20,20,24,${Math.min(0.5, sk.life * 0.06)})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      const dx = Math.cos(sk.a);
      const dy = Math.sin(sk.a);
      ctx.moveTo(sk.x - dx * 10, sk.y - dy * 10);
      ctx.lineTo(sk.x + dx * 10, sk.y + dy * 10);
      ctx.stroke();
    }
    // Particles.
    for (const p of race.particles) {
      if (p.kind === 'dust') {
        ctx.fillStyle = `rgba(190,170,130,${Math.max(0, p.life * 0.5)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 9 + (0.7 - p.life) * 14, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'smoke') {
        // Tyre smoke: pale, growing, fading.
        ctx.fillStyle = `rgba(228,228,228,${Math.max(0, p.life * 0.42)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 8 + (0.9 - p.life) * 17, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'boost') {
        ctx.fillStyle = `rgba(80,220,255,${Math.max(0, p.life * 1.8)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(255,210,80,${Math.max(0, p.life * 2.4)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Cars (rivals first, player on top).
    const order = [...race.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
    for (const car of order) this.drawCar(car);
    // Countdown light gantry over the start line.
    if (race.state === 'title' || race.state === 'countdown' || race.goBanner > 0) this.drawGantry(race);
    ctx.restore();
    // ---- HUD (screen space) ----
    if (race.state === 'racing' || race.state === 'countdown' || race.state === 'paused') this.drawHud(race);
    if (race.state === 'title') this.drawTitle(race, view);
    if (race.state === 'countdown') this.drawCountdown(race);
    if (race.state === 'paused') this.drawPaused();
    if (race.state === 'finished') this.drawResults(race, view);
  }

  // Glowing boost-pad chevrons on the main straight, pulsing in sequence.
  drawBoostPads(view) {
    const ctx = this.ctx;
    const t = view.time || 0;
    for (let i = 0; i < BOOST_PAD_SPOTS.length; i++) {
      const pad = BOOST_PAD_SPOTS[i];
      const pulse = 0.55 + 0.35 * Math.sin(t * 6 + i * 1.7);
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(pad.angle);
      ctx.globalAlpha = pulse;
      ctx.shadowColor = '#37e0ff';
      ctx.shadowBlur = 18;
      ctx.strokeStyle = '#37e0ff';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const cx = -30 + k * 26;
        ctx.beginPath();
        ctx.moveTo(cx - 12, -16);
        ctx.lineTo(cx + 6, 0);
        ctx.lineTo(cx - 12, 16);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Grandstand crowd: dots bob gently, and wave hard when a car passes by.
  drawCrowd(race, view) {
    const ctx = this.ctx;
    const t = view.time || 0;
    const excite = this.stands.map((st) => {
      let e = 0;
      for (const car of race.cars) {
        e = Math.max(e, Math.max(0, 1 - Math.hypot(car.x - st.x, car.y - st.y) / 550));
      }
      return e;
    });
    for (const dot of this.crowd) {
      const e = excite[dot.stand];
      const bob = Math.sin(t * 7 + dot.phase) * (0.8 + e * 4.5);
      ctx.fillStyle = dot.color;
      ctx.beginPath();
      ctx.arc(dot.x, dot.y + bob, e > 0.6 ? 4 : 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Start gantry: two posts + beam over the finish line, 3 red lights that
  // count down (3, 2, 1 lit) and all go out at GO.
  drawGantry(race) {
    const ctx = this.ctx;
    const s = TRACK_MODEL.samples[0];
    const lit = race.state === 'title' ? 3
      : race.state === 'countdown' ? Math.max(0, Math.ceil(race.countdown)) : 0;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(Math.atan2(s.ty, s.tx));
    ctx.fillStyle = '#22252c';
    ctx.fillRect(-6, -TRACK.halfWidth - 26, 12, 22);
    ctx.fillRect(-6, TRACK.halfWidth + 4, 12, 22);
    ctx.fillStyle = '#2c3038';
    rr(ctx, -10, -TRACK.halfWidth - 26, 20, (TRACK.halfWidth + 26) * 2, 6);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      const ly = -34 + i * 34;
      const on = i < lit;
      ctx.save();
      if (on) {
        ctx.shadowColor = '#ff2d2d';
        ctx.shadowBlur = 22;
      }
      ctx.fillStyle = on ? '#ff2d2d' : '#4a1010';
      ctx.beginPath();
      ctx.arc(0, ly, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, ly, 11, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawCar(car) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(car.x, car.y);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    rr(ctx, -CAR.length / 2 + 4, -CAR.width / 2 + 6, CAR.length, CAR.width, 8);
    ctx.fill();
    ctx.rotate(car.angle);
    // Wheels.
    ctx.fillStyle = '#14161a';
    const wl = CAR.length / 2 - 8;
    const ww = CAR.width / 2 - 2;
    for (const [wx, wy] of [[wl, -ww], [wl, ww], [-wl, -ww], [-wl, ww]]) {
      rr(ctx, wx - 7, wy - 4, 14, 8, 2);
      ctx.fill();
    }
    // Body.
    const grad = ctx.createLinearGradient(0, -CAR.width / 2, 0, CAR.width / 2);
    grad.addColorStop(0, car.spec.color);
    grad.addColorStop(1, car.spec.dark);
    ctx.fillStyle = grad;
    rr(ctx, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 9);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Nose + rear wing.
    ctx.fillStyle = car.spec.dark;
    ctx.beginPath();
    ctx.moveTo(CAR.length / 2, 0);
    ctx.lineTo(CAR.length / 2 - 10, -CAR.width / 2 + 4);
    ctx.lineTo(CAR.length / 2 - 10, CAR.width / 2 - 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1c1e24';
    rr(ctx, -CAR.length / 2 - 2, -CAR.width / 2 - 1, 6, CAR.width + 2, 2);
    ctx.fill();
    // Windshield + roof number.
    ctx.fillStyle = 'rgba(20,30,46,0.9)';
    rr(ctx, 2, -CAR.width / 2 + 4, 12, CAR.width - 8, 4);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(-4, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.font = '900 10px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(car.spec.number, -4, 0.5);
    // Headlights.
    ctx.fillStyle = 'rgba(255,246,200,0.95)';
    ctx.beginPath();
    ctx.arc(CAR.length / 2 - 3, -7, 2.4, 0, Math.PI * 2);
    ctx.arc(CAR.length / 2 - 3, 7, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // "YOU" marker over the player.
    if (car.isPlayer) {
      ctx.save();
      ctx.translate(car.x, car.y - 42);
      ctx.fillStyle = '#fff';
      ctx.font = '900 13px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.lineWidth = 3;
      ctx.strokeText('YOU', 0, 0);
      ctx.fillText('YOU', 0, 0);
      ctx.beginPath();
      ctx.moveTo(-6, 10);
      ctx.lineTo(6, 10);
      ctx.lineTo(0, 17);
      ctx.closePath();
      ctx.fillStyle = '#ff7a1a';
      ctx.fill();
      ctx.restore();
    }
  }

  panel(x, y, w, h) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(8,10,16,0.72)';
    rr(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  drawHud(race) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const p = race.player;
    const pos = race.playerPosition();
    const posSuffix = pos === 1 ? 'ST' : pos === 2 ? 'ND' : pos === 3 ? 'RD' : 'TH';
    // Lap panel (top-left).
    this.panel(14, 12, 168, 96);
    ctx.fillStyle = '#ffb347';
    ctx.font = '900 13px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('LAP', 28, 34);
    ctx.fillStyle = '#fff';
    ctx.font = '900 34px Arial, sans-serif';
    ctx.fillText(`${Math.min(p.lap + 1, RACE.laps)}/${RACE.laps}`, 28, 68);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '700 12px Arial, sans-serif';
    ctx.fillText(`BEST ${fmtTime(p.bestLap)}`, 100, 34);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '700 12px Arial, sans-serif';
    ctx.fillText(`RACE ${fmtTime(race.raceTime)}`, 28, 94);
    // Position panel (top-centre).
    this.panel(W / 2 - 84, 12, 168, 96);
    ctx.fillStyle = '#ffb347';
    ctx.font = '900 13px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('POSITION', W / 2, 34);
    ctx.fillStyle = '#fff';
    ctx.font = '900 34px Arial, sans-serif';
    ctx.fillText(`${pos}${posSuffix}`, W / 2 - 12, 68);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '900 18px Arial, sans-serif';
    ctx.fillText('/ 4', W / 2 + 42, 66);
    // Speed panel (top-right).
    this.panel(W - 182, 12, 168, 96);
    const kmh = Math.round(Math.abs(p.forwardSpeed()) * KMH);
    ctx.fillStyle = '#ffb347';
    ctx.font = '900 13px Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('SPEED', W - 28, 34);
    ctx.fillStyle = '#fff';
    ctx.font = '900 34px Arial, sans-serif';
    ctx.fillText(`${kmh}`, W - 74, 68);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '700 13px Arial, sans-serif';
    ctx.fillText('km/h', W - 28, 66);
    // Speed bar.
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    rr(ctx, W - 168, 88, 140, 6, 3);
    ctx.fill();
    ctx.fillStyle = kmh > 170 ? '#ff5a3c' : '#ffb347';
    rr(ctx, W - 168, 88, 140 * Math.min(1, kmh / 200), 6, 3);
    ctx.fill();
    // Lap progress bar (bottom-centre) with a dot per car.
    const bw = 420;
    const bx = W / 2 - bw / 2;
    const by = this.canvas.height - 34;
    this.panel(bx - 14, by - 22, bw + 28, 40);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    rr(ctx, bx, by - 6, bw, 8, 4);
    ctx.fill();
    for (const car of race.cars) {
      const frac = Math.min(1, (car.lap * TRACK_MODEL.length + car.lapProgress) / (RACE.laps * TRACK_MODEL.length));
      const dx = bx + frac * bw;
      ctx.beginPath();
      ctx.arc(dx, by - 2, car.isPlayer ? 8 : 6, 0, Math.PI * 2);
      ctx.fillStyle = car.spec.color;
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '700 11px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('LAP PROGRESS', bx, by - 12);
    // Minimap (bottom-right): whole Ember Loop + a dot per car.
    const mw = 188;
    const mh = 124;
    const mx = W - mw - 14;
    const my = this.canvas.height - mh - 14;
    this.panel(mx - 10, my - 24, mw + 20, mh + 34);
    ctx.fillStyle = '#ffb347';
    ctx.font = '900 11px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('EMBER LOOP', mx, my - 10);
    const sc = Math.min(mw / WORLD.w, mh / WORLD.h);
    const ox = mx + (mw - WORLD.w * sc) / 2;
    const oy = my + (mh - WORLD.h * sc) / 2;
    ctx.beginPath();
    TRACK_MODEL.samples.forEach((sp, i) => {
      const px = ox + sp.x * sc;
      const py = oy + sp.y * sc;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.strokeStyle = '#3b3e46';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    for (const car of race.cars) {
      ctx.beginPath();
      ctx.arc(ox + car.x * sc, oy + car.y * sc, car.isPlayer ? 5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = car.spec.color;
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    // Position-change toast.
    if (race.toastTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, race.toastTimer);
      ctx.translate(W / 2, 132);
      ctx.fillStyle = race.toastUp ? 'rgba(20,120,50,0.88)' : 'rgba(180,40,30,0.88)';
      rr(ctx, -120, -19, 240, 38, 9);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '900 19px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(race.toastText, 0, 1);
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }
    // New best lap banner.
    if (race.bestLapBanner > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, race.bestLapBanner);
      ctx.translate(W / 2, 178);
      ctx.fillStyle = 'rgba(8,10,16,0.8)';
      rr(ctx, -170, -20, 340, 40, 9);
      ctx.fill();
      ctx.fillStyle = '#ffd23b';
      ctx.font = '900 20px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`★ NEW BEST LAP  ${fmtTime(race.bestLapTime)}`, 0, 1);
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }
    // Photo-finish slow-motion indicator.
    if (race.slowmo > 0) {
      ctx.save();
      ctx.translate(W - 100, 132);
      ctx.fillStyle = 'rgba(8,10,16,0.75)';
      rr(ctx, -85, -17, 170, 34, 8);
      ctx.fill();
      ctx.fillStyle = '#7CFC98';
      ctx.font = '900 15px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('◐ PHOTO FINISH', 0, 1);
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }
    // Wrong way warning.
    if (p.wrongWay) {
      ctx.save();
      ctx.translate(W / 2, 120);
      ctx.fillStyle = 'rgba(200,30,30,0.85)';
      rr(ctx, -110, -22, 220, 44, 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '900 22px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('! WRONG WAY !', 0, 1);
      ctx.restore();
    }
    // Final lap / finish banners.
    if (race.state === 'racing' && p.lap === RACE.laps - 1 && p.lapProgress > 100 && race.finishBanner <= 0) {
      ctx.save();
      ctx.translate(W / 2, 120);
      ctx.fillStyle = 'rgba(8,10,16,0.75)';
      rr(ctx, -90, -20, 180, 40, 8);
      ctx.fill();
      ctx.fillStyle = '#ffd23b';
      ctx.font = '900 20px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('FINAL LAP', 0, 1);
      ctx.restore();
    }
    if (race.finishBanner > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, race.finishBanner * 2);
      ctx.translate(W / 2, this.canvas.height / 2 - 60);
      ctx.fillStyle = 'rgba(8,10,16,0.8)';
      rr(ctx, -150, -30, 300, 60, 10);
      ctx.fill();
      ctx.fillStyle = '#7CFC98';
      ctx.font = '900 30px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('FINISH!', 0, 1);
      ctx.restore();
    }
    // GO banner.
    if (race.goBanner > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, race.goBanner * 2);
      ctx.font = '900 84px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 10;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.strokeText('GO!', W / 2, this.canvas.height / 2 - 40);
      ctx.fillStyle = '#7CFC98';
      ctx.fillText('GO!', W / 2, this.canvas.height / 2 - 40);
      ctx.restore();
    }
  }

  drawCountdown(race) {
    const ctx = this.ctx;
    const n = Math.ceil(race.countdown);
    if (n <= 0 || n > 3) return;
    ctx.save();
    ctx.font = '900 120px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 14;
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.strokeText(String(n), this.canvas.width / 2, this.canvas.height / 2 - 40);
    ctx.fillStyle = '#ffd23b';
    ctx.fillText(String(n), this.canvas.width / 2, this.canvas.height / 2 - 40);
    ctx.restore();
  }

  drawTitle(race, view) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.fillStyle = 'rgba(6,8,14,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.save();
    ctx.shadowColor = 'rgba(255,122,26,0.8)';
    ctx.shadowBlur = 34;
    ctx.fillStyle = '#ff7a1a';
    ctx.font = '900 92px Arial, sans-serif';
    ctx.fillText(GAME_NAME, W / 2, 200);
    ctx.restore();
    ctx.fillStyle = '#ffd23b';
    ctx.font = '900 30px Arial, sans-serif';
    ctx.fillText(GAME_SUBTITLE, W / 2, 244);
    ctx.fillStyle = '#fff';
    ctx.font = '700 20px Arial, sans-serif';
    ctx.fillText(`${TRACK_NAME}  •  ${RACE.laps} LAPS  •  4 DRIVERS`, W / 2, 288);
    // START button.
    const bw = 260;
    const bh = 64;
    const bx = W / 2 - bw / 2;
    const by = 330;
    const hover = view.mouse.x >= bx && view.mouse.x <= bx + bw && view.mouse.y >= by && view.mouse.y <= by + bh;
    ctx.fillStyle = hover ? '#ff8c38' : '#ff7a1a';
    rr(ctx, bx, by, bw, bh, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '900 28px Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('▶  START RACE', W / 2, by + bh / 2 + 1);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '700 16px Arial, sans-serif';
    ctx.fillText('Arrows / WASD to drive  •  Space to brake  •  P pause  •  M mute', W / 2, 442);
    ctx.fillText('First across the line after 3 laps wins. Stay on the asphalt — grass is slow.', W / 2, 470);
    if (race.bestTotal !== null) {
      ctx.fillStyle = '#ffd23b';
      ctx.font = '900 18px Arial, sans-serif';
      ctx.fillText(`BEST RACE  ${fmtTime(race.bestTotal)}`, W / 2, 528);
    }
    view.startButton = { x: bx, y: by, w: bw, h: bh };
  }

  drawPaused() {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(6,8,14,0.6)';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.fillStyle = '#fff';
    ctx.font = '900 54px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PAUSED', this.canvas.width / 2, this.canvas.height / 2 - 20);
    ctx.font = '700 18px Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('Press P to resume', this.canvas.width / 2, this.canvas.height / 2 + 26);
    ctx.textBaseline = 'alphabetic';
  }

  drawResults(race, view) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.fillStyle = 'rgba(6,8,14,0.72)';
    ctx.fillRect(0, 0, W, H);
    const me = race.results.find((r) => r.isPlayer);
    ctx.textAlign = 'center';
    ctx.fillStyle = me && me.pos === 1 ? '#ffd23b' : '#fff';
    ctx.font = '900 52px Arial, sans-serif';
    ctx.fillText(me && me.pos === 1 ? 'YOU WIN!' : 'RACE COMPLETE', W / 2, 150);
    if (me) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = '700 20px Arial, sans-serif';
      ctx.fillText(`You finished ${me.pos}${me.pos === 1 ? 'ST' : me.pos === 2 ? 'ND' : me.pos === 3 ? 'RD' : 'TH'}  •  ${fmtTime(me.total)}`, W / 2, 190);
    }
    // Results table.
    const tw = 560;
    const tx = W / 2 - tw / 2;
    let ty = 230;
    ctx.font = '700 17px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('POS', tx + 16, ty);
    ctx.fillText('DRIVER', tx + 90, ty);
    ctx.fillText('TOTAL', tx + 300, ty);
    ctx.fillText('BEST LAP', tx + 440, ty);
    ty += 14;
    for (const r of race.results) {
      ty += 40;
      if (r.isPlayer) {
        ctx.fillStyle = 'rgba(255,122,26,0.22)';
        rr(ctx, tx, ty - 26, tw, 36, 8);
        ctx.fill();
      }
      ctx.fillStyle = '#fff';
      ctx.font = '900 20px Arial, sans-serif';
      ctx.fillText(`${r.pos}`, tx + 16, ty);
      ctx.fillStyle = r.color;
      ctx.beginPath();
      ctx.arc(tx + 70, ty - 7, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.font = '900 11px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(r.number, tx + 70, ty - 3);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff';
      ctx.font = '700 19px Arial, sans-serif';
      ctx.fillText(r.name + (r.isPlayer ? '  (YOU)' : ''), tx + 90, ty);
      ctx.font = '700 19px Arial, sans-serif';
      ctx.fillText((r.finished ? '' : '~') + fmtTime(r.total), tx + 300, ty);
      ctx.fillText(fmtTime(r.bestLap), tx + 440, ty);
    }
    // Restart button.
    const bw = 260;
    const bh = 56;
    const bx = W / 2 - bw / 2;
    const by = ty + 44;
    const hover = view.mouse.x >= bx && view.mouse.x <= bx + bw && view.mouse.y >= by && view.mouse.y <= by + bh;
    ctx.fillStyle = hover ? '#ff8c38' : '#ff7a1a';
    rr(ctx, bx, by, bw, bh, 12);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '900 24px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('↻  RACE AGAIN', W / 2, by + bh / 2 + 1);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '700 15px Arial, sans-serif';
    ctx.fillText('Press R or Enter to restart', W / 2, by + bh + 28);
    view.restartButton = { x: bx, y: by, w: bw, h: bh };
  }
}
