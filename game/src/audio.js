// All sound is synthesised live with Web Audio: engine hum, skid, chimes, fanfare.
// No audio files, no network. M toggles mute. Safe to call before any user gesture:
// the context is created lazily on first input.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.muted = false;
    this.skidNode = null;
    this.skidGain = null;
    this.gear = undefined; // last gearbox step, for the shift click
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      // Engine: detuned saw + square, low-passed.
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 900;
      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 60;
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'square';
      this.engineOsc2.frequency.value = 90;
      const g2 = this.ctx.createGain();
      g2.gain.value = 0.4;
      this.engineOsc1.connect(filt);
      this.engineOsc2.connect(g2);
      g2.connect(filt);
      filt.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engineOsc1.start();
      this.engineOsc2.start();
      // Skid: looped noise through a band-pass.
      const len = this.ctx.sampleRate * 1;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100;
      bp.Q.value = 0.8;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      src.connect(bp);
      bp.connect(this.skidGain);
      this.skidGain.connect(this.master);
      src.start();
      return true;
    } catch {
      return false;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  // Called every frame while racing: speedNorm 0..1, sliding 0..1.
  setEngine(speedNorm, sliding, racing) {
    if (!this.ctx || !this.engineGain) return;
    const t = this.ctx.currentTime;
    // 5-speed gearbox: pitch climbs inside each gear, then steps down at the
    // shift — the engine note jumps instead of gliding smoothly.
    const gear = Math.min(5, Math.floor(speedNorm * 5) + 1);
    const frac = (speedNorm * 5) % 1;
    const rpm = 62 + (gear - 1) * 20 + frac * 34 + Math.sin(t * 31) * 2.5;
    if (gear !== this.gear) {
      if (this.gear !== undefined && racing) this.blip(1500, 0.05, 'square', 0.07);
      this.gear = gear;
    }
    this.engineOsc1.frequency.setTargetAtTime(rpm, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 1.5 + 3, t, 0.05);
    this.engineGain.gain.setTargetAtTime(racing ? 0.05 + speedNorm * 0.075 : 0, t, 0.08);
    if (this.skidGain) this.skidGain.gain.setTargetAtTime(sliding > 0.25 ? (sliding - 0.25) * 0.22 : 0, t, 0.06);
  }

  // Rising whoosh for a boost pad.
  boost() {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(280, t);
    o.frequency.exponentialRampToValueAtTime(980, t + 0.45);
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + 0.55);
  }

  blip(freq, dur = 0.09, type = 'sine', vol = 0.22) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  countdownBeep(final) {
    this.blip(final ? 880 : 440, final ? 0.35 : 0.12, 'square', 0.16);
  }

  lapChime() {
    this.blip(660, 0.1, 'sine', 0.2);
    setTimeout(() => this.blip(990, 0.14, 'sine', 0.2), 90);
  }

  fanfare() {
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((f, i) => setTimeout(() => this.blip(f, 0.22, 'triangle', 0.22), i * 130));
  }

  thud() {
    this.blip(90, 0.12, 'sawtooth', 0.25);
  }
}
