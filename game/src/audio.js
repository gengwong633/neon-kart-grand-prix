// audio.js — every sound is synthesized with WebAudio oscillators and
// filtered noise. No audio files, no network. The context is created on
// the first key press or click, as browsers require.

export class RaceAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.driftSource = null;
    this.driftGain = null;
  }

  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;

    // Engine: a sawtooth through a low-pass, pitch follows speed.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 62;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 640;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(engineFilter).connect(this.engineGain)
      .connect(ctx.destination);
    this.engineOsc.start();

    // Drift screech: looped noise through a narrow band-pass.
    const noise = this.noiseBuffer();
    this.driftSource = ctx.createBufferSource();
    this.driftSource.buffer = noise;
    this.driftSource.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1150;
    band.Q.value = 7;
    this.driftGain = ctx.createGain();
    this.driftGain.gain.value = 0;
    this.driftSource.connect(band).connect(this.driftGain)
      .connect(ctx.destination);
    this.driftSource.start();
  }

  noiseBuffer() {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  // Called every frame with the player's state.
  updateEngine(speedRatio, drifting, racing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const target = this.muted || !racing ? 0 : 0.028 + speedRatio * 0.03;
    this.engineGain.gain.setTargetAtTime(target, t, 0.08);
    this.engineOsc.frequency.setTargetAtTime(
      62 + speedRatio * 210, t, 0.06);
    this.driftGain.gain.setTargetAtTime(
      this.muted || !drifting ? 0 : 0.045, t, 0.05);
  }

  tone(freq, dur, type = 'square', vol = 0.07, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noiseBurst(dur, fromFreq, toFreq, vol = 0.09) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.1;
    const t = ctx.currentTime;
    filter.frequency.setValueAtTime(fromFreq, t);
    filter.frequency.exponentialRampToValueAtTime(toFreq, t + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  countdownBeep(final) {
    this.tone(final ? 880 : 440, final ? 0.55 : 0.22, 'square', 0.09);
  }
  boostWhoosh(tier) {
    this.noiseBurst(0.5 + tier * 0.16, 500, 2600 + tier * 700, 0.11);
    this.tone(300 + tier * 140, 0.4, 'sawtooth', 0.045, 900 + tier * 300);
  }
  itemPickup() {
    this.tone(990, 0.1, 'square', 0.06);
    this.tone(1320, 0.14, 'square', 0.06, null, 0.08);
  }
  itemReady() { this.tone(1560, 0.12, 'triangle', 0.07); }
  shieldUp() { this.tone(620, 0.3, 'sine', 0.08, 1180); }
  peelDrop() { this.tone(520, 0.16, 'sine', 0.06, 240); }
  spinOut() { this.tone(700, 0.55, 'square', 0.07, 130); }
  shieldPop() { this.noiseBurst(0.25, 1800, 500, 0.1); }
  positionSting(up) {
    if (up) { this.tone(784, 0.1, 'square', 0.06); this.tone(1175, 0.16, 'square', 0.06, null, 0.09); }
    else { this.tone(587, 0.1, 'square', 0.05); this.tone(392, 0.16, 'square', 0.05, null, 0.09); }
  }
  lapFanfare(finalLap) {
    const notes = finalLap ? [659, 784, 988, 1319] : [659, 784, 988];
    notes.forEach((f, i) => this.tone(f, 0.22, 'square', 0.07, null, i * 0.11));
  }
  finishFanfare(won) {
    const notes = won ? [523, 659, 784, 1047, 784, 1047]
                      : [523, 494, 440, 392];
    notes.forEach((f, i) => this.tone(f, 0.34, 'square', 0.08, null, i * 0.16));
  }
  bump() { this.noiseBurst(0.1, 300, 140, 0.06); }
}
