// All sound is synthesized with Web Audio: no audio files. The engine is a
// sawtooth whose pitch climbs inside each of five gears and steps down at
// every shift (with a click), the skid is filtered noise, and the lap chime,
// finish fanfare and boost whoosh are short scheduled phrases.
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._engineOsc = null;
    this._engineOsc2 = null;
    this._engineGain = null;
    this._skidGain = null;
    this._skidSrc = null;
    this._lastGear = -1;
    this._whooshAt = 0;
  }

  // Browsers only let audio start after a user gesture, so the game calls
  // this from its first keypress or click. Safe to call repeatedly.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;

    // Engine: two detuned saws through a low-pass, quiet underneath.
    this._engineGain = ctx.createGain();
    this._engineGain.gain.value = 0.0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    filter.Q.value = 2;
    this._engineOsc = ctx.createOscillator();
    this._engineOsc.type = 'sawtooth';
    this._engineOsc.frequency.value = 70;
    this._engineOsc2 = ctx.createOscillator();
    this._engineOsc2.type = 'sawtooth';
    this._engineOsc2.frequency.value = 105;
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.4;
    this._engineOsc.connect(filter);
    this._engineOsc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(this._engineGain);
    this._engineGain.connect(ctx.destination);
    this._engineOsc.start();
    this._engineOsc2.start();

    // Skid: a looped noise buffer through a band-pass, silent until sliding.
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this._skidSrc = ctx.createBufferSource();
    this._skidSrc.buffer = buffer;
    this._skidSrc.loop = true;
    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 1100;
    skidFilter.Q.value = 0.8;
    this._skidGain = ctx.createGain();
    this._skidGain.gain.value = 0.0;
    this._skidSrc.connect(skidFilter);
    skidFilter.connect(this._skidGain);
    this._skidGain.connect(ctx.destination);
    this._skidSrc.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (!this.ctx) return;
    const target = muted ? 0 : 1;
    this.ctx.destination.gain?.setTargetAtTime?.(target, this.ctx.currentTime, 0.05);
    // Not every context exposes a master gain the same way; also duck the
    // two live voices directly so mute always works.
    if (this._engineGain) this._engineGain.gain.setTargetAtTime(muted ? 0 : 0.055, this.ctx.currentTime, 0.05);
    if (this._skidGain) this._skidGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
  }

  // Called every frame while racing. speedNorm is 0..1 (plus boost over 1),
  // sliding is 0..1, and `running` is false on menus so the engine idles off.
  engine(speedNorm, sliding, running) {
    if (!this.ctx || !this._engineOsc) return;
    const now = this.ctx.currentTime;
    // Five gears: each spans a fifth of the speed range. Pitch climbs inside
    // a gear from 0.55 to 1.0 of the gear's base, then steps back down.
    const gearCount = 5;
    const clamped = Math.max(0, Math.min(1.15, speedNorm));
    const gearFloat = clamped * gearCount;
    const gear = Math.min(gearCount - 1, Math.floor(gearFloat));
    const inGear = gearFloat - gear;
    const base = 62 * Math.pow(1.32, gear);
    const freq = base * (0.62 + 0.55 * inGear);
    this._engineOsc.frequency.setTargetAtTime(freq, now, 0.06);
    this._engineOsc2.frequency.setTargetAtTime(freq * 1.494, now, 0.06);
    const level = running && !this.muted ? 0.035 + 0.05 * clamped : 0.0;
    this._engineGain.gain.setTargetAtTime(level, now, 0.08);
    if (gear !== this._lastGear) {
      if (this._lastGear !== -1 && running) this._click();
      this._lastGear = gear;
    }
    // Skid follows the slide amount, capped so it never screams.
    const skidLevel = running && !this.muted ? Math.min(0.09, sliding * 0.11) : 0.0;
    this._skidGain.gain.setTargetAtTime(skidLevel, now, 0.05);
  }

  _click() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 1900;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  // One soft sine note at a time and frequency.
  _tone(freq, start, dur, vol, type = 'sine') {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime + start;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  // Two-note chime when a lap is completed.
  lapChime() {
    this._tone(880, 0, 0.22, 0.12);
    this._tone(1318.5, 0.12, 0.3, 0.12);
  }

  // Short rising arpeggio when the race is won or finished.
  fanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, i) => this._tone(freq, i * 0.11, 0.34, 0.11, 'triangle'));
  }

  // A noise sweep that rushes up in pitch: the boost pad pickup.
  whoosh() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this._whooshAt < 0.25) return;
    this._whooshAt = now;
    const len = this.ctx.sampleRate * 0.5;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(400, now);
    filter.frequency.exponentialRampToValueAtTime(3200, now + 0.4);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
  }

  // Countdown beep: low for 3-2-1, high for GO.
  beep(high) {
    this._tone(high ? 1174.7 : 587.3, 0, high ? 0.4 : 0.16, 0.12, 'square');
  }
}
