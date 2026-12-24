// =========================================================================
// 3. PROCEDURAL WEB AUDIO ENGINE (Compressor + Stereo Panning + Haptics)
// =========================================================================
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = lsGet(LS_MUTE, '0') === '1';
    this.lastUrgentAt = 0;
  }
  init() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-16, this.ctx.currentTime);
        comp.knee.setValueAtTime(18, this.ctx.currentTime);
        comp.ratio.setValueAtTime(8, this.ctx.currentTime);
        comp.attack.setValueAtTime(0.005, this.ctx.currentTime);
        comp.release.setValueAtTime(0.15, this.ctx.currentTime);

        this.master = this.ctx.createGain();
        this.master.gain.setValueAtTime(0.85, this.ctx.currentTime);
        this.master.connect(comp);
        comp.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  vibrate(pattern) {
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch {}
  }
  shaftPan(shaftIdx) {
    return shaftIdx === 0 ? -0.35 : shaftIdx === 2 ? 0.35 : 0;
  }
  tone(freq, type, dur, vol = 0.09, slideTo = null, delay = 0, pan = 0) {
    if (this.muted || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    if (pan !== 0 && typeof this.ctx.createStereoPanner === 'function') {
      try {
        const pNode = this.ctx.createStereoPanner();
        pNode.pan.setValueAtTime(pan, t);
        g.connect(pNode);
        pNode.connect(this.master);
      } catch {
        g.connect(this.master);
      }
    } else {
      g.connect(this.master);
    }
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
  doorOpen(shaftIdx = 1) { this.tone(240, 'sine', 0.08, 0.028, 340, 0, this.shaftPan(shaftIdx)); }
  urgentTick() {
    const now = performance.now();
    if (now - this.lastUrgentAt < 2500) return;
    this.lastUrgentAt = now;
    this.tone(920, 'triangle', 0.06, 0.04, 780, 0, -0.45);
  }
  screechWarning(shaftIdx = 1) { this.tone(680, 'sawtooth', 0.18, 0.055, 290, 0, this.shaftPan(shaftIdx)); }
  brandChime(brandId, shaftIdx = 1) {
    if (this.muted || !this.ctx) return;
    const pan = this.shaftPan(shaftIdx);
    if (brandId === 'sovlift') {
      this.tone(430, 'triangle', 0.22, 0.095, 410, 0, pan);
    } else if (brandId === 'huinyan') {
      this.tone(1560, 'square', 0.07, 0.04, null, 0, pan);
    } else if (brandId === 'otis') {
      this.tone(784, 'sine', 0.18, 0.075, null, 0, pan);
      this.tone(1046.5, 'sine', 0.26, 0.075, null, 0.08, pan);
    } else if (brandId === 'schindler') {
      this.tone(587.3, 'sine', 0.28, 0.075, null, 0, pan);
      this.tone(880, 'triangle', 0.30, 0.055, null, 0.06, pan);
    } else if (brandId === 'kone') {
      this.tone(659.25, 'sine', 0.32, 0.07, null, 0, pan);
      this.tone(987.77, 'sine', 0.32, 0.06, null, 0.045, pan);
      this.tone(1318.5, 'triangle', 0.38, 0.05, null, 0.09, pan);
    }
  }
  deliveryCombo(combo, shaftIdx = 1) {
    const pan = this.shaftPan(shaftIdx);
    const semi = Math.min(10, (combo - 1) * 2);
    const f = 523.25 * Math.pow(2, semi / 12);
    this.tone(f, 'triangle', 0.11, 0.085, null, 0, pan);
    this.tone(f * 1.5, 'sine', 0.16, 0.065, null, 0.045, pan);
  }
  fanfare() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, 'triangle', 0.24, 0.08, null, i * 0.055));
  }
  eventChime() {
    this.tone(440, 'triangle', 0.12, 0.07, 660, 0);
    this.tone(660, 'triangle', 0.18, 0.07, 880, 0.11);
  }
  coinClink() { this.tone(1820, 'sine', 0.065, 0.048, 2240); }
  wrench(p, shaftIdx = 1) {
    this.vibrate(12);
    const f = 320 + p * 440;
    this.tone(f, 'sawtooth', 0.05, 0.08, f * 1.25, 0, this.shaftPan(shaftIdx));
  }
  breakdown(shaftIdx = 1) {
    this.vibrate(30);
    const pan = this.shaftPan(shaftIdx);
    this.screechWarning(shaftIdx);
    this.tone(155, 'sawtooth', 0.24, 0.11, 55, 0.06, pan);
    this.tone(490, 'square', 0.09, 0.06, null, 0.12, pan);
  }
  angry() { this.tone(195, 'sawtooth', 0.30, 0.10, 90, 0, -0.3); }
  overload(shaftIdx = 1) {
    const pan = this.shaftPan(shaftIdx);
    this.tone(420, 'square', 0.055, 0.05, null, 0, pan);
    this.tone(420, 'square', 0.055, 0.05, null, 0.085, pan);
  }
  click() { this.tone(720, 'sine', 0.032, 0.038, 540); }
  tick() { this.tone(1100, 'triangle', 0.022, 0.026, 880); }
  stamp() {
    this.vibrate(25);
    this.tone(130, 'triangle', 0.16, 0.14, 48);
    this.tone(260, 'sine', 0.09, 0.08, 95, 0.015);
  }
}
const sfx = new SoundEngine();
