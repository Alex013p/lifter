// =========================================================================
// 3. PROCEDURAL WEB AUDIO ENGINE (Compressor + Stereo Panning + Haptics)
// =========================================================================
// Звук руху: у кожного ліфта свій. Гра сама складає короткий відрізок і крутить його по колу, доки кабіна їде.
// Усі тони з одного ладу (до, ре, мі, соль, ля), тому три різні ліфти разом не фальшивлять.
// level - гучність (підібрано так, щоб на слух усі були схожі, а перші ліфти, які чути найдовше, трохи тихіші), spin - за скільки секунд двигун розганяється,
// from - з якої частки тону починає, fade - як швидко стихає після зупинки.
const MOTOR_SECONDS = 4;
const MOTOR_RATE = 22050;
const MOTOR_SAMPLES = MOTOR_SECONDS * MOTOR_RATE;

const MOTOR_SOUNDS = {
  // Старий двигун бурчить, а кабіна стукає на стиках рейок
  sovlift: { level: 0.028, spin: 0.16, from: 0.72, fade: 0.06, build(out) {
    const growl = loopWave(25);
    [[130.8, 0.7], [261.6, 0.8], [392, 0.6], [523.3, 0.4], [784, 0.2]].forEach(([hz, vol], n) => {
      const tone = loopWave(hz, n * 0.16);
      addSound(out, i => vol * tone(i) * (0.72 + 0.28 * growl(i)));
    });
    for (let at = 0.1; at < MOTOR_SECONDS; at += 0.8) {
      addKnock(out, at, 196, 2.2, 0.035);
      addKnock(out, at + 0.11, 165, 1.5, 0.035);
    }
  } },
  // Дешевий моторчик дзижчить, тон плаває, шестерня дрібно цокає
  huinyan: { level: 0.021, spin: 0.05, from: 0.85, fade: 0.05, build(out) {
    const wobble = loopWave(5.5);
    [[196, 1], [392, 0.3], [588, 0.42], [980, 0.2], [1372, 0.09]].forEach(([hz, vol]) => {
      const tone = loopWave(hz);
      addSound(out, i => vol * tone(i + 7.7 * wobble(i))); // зсув у відліках: тон гуляє приблизно на 1%
    });
    for (let k = 0; k < MOTOR_SECONDS * 10; k++) addKnock(out, k / 10, 1568, k % 2 ? 0.4 : 0.6, 0.007);
  } },
  // М'який подих повітря, що накочується хвилями
  otis: { level: 0.015, spin: 0.10, from: 0.80, fade: 0.11, build(out) {
    const wave = loopWave(0.5, 0.75), tone = loopWave(329.6);
    const air = loopNoise(i => 620 + 280 * wave(i));
    addSound(out, i => air[i] * (0.82 + 0.18 * wave(i)) + 0.2 * tone(i));
  } },
  // Низьке рівне муркотіння дорогого авто
  schindler: { level: 0.032, spin: 0.14, from: 0.78, fade: 0.10, build(out) {
    const purr = loopWave(20), swell = loopWave(0.5);
    [[110, 0.4], [220, 0.9], [330, 0.7], [440, 0.45], [660, 0.18]].forEach(([hz, vol], n) => {
      const tone = loopWave(hz, n * 0.11);
      addSound(out, i => vol * tone(i) * (0.6 + 0.4 * purr(i)) * (0.88 + 0.12 * swell(i)));
    });
  } },
  // Скляне мерехтіння: тихий акорд і розсип дзвіночків
  kone: { level: 0.015, spin: 0.04, from: 0.94, fade: 0.20, build(out) {
    [[440, 1], [659.3, 0.7], [880, 0.35]].forEach(([hz, vol], n) => {
      const a = loopWave(hz), b = loopWave(hz + 0.75), breath = loopWave(0.25 * (n + 1), n * 0.3);
      addSound(out, i => vol * 0.5 * (a(i) + b(i)) * (0.75 + 0.25 * breath(i)));
    });
    [1318.5, 1760, 1568, 2093, 1318.5, 2349.3, 1760, 1568, 2093, 1760]
      .forEach((hz, k) => addKnock(out, k * 0.4, hz, k % 3 ? 0.5 : 0.8, 0.13));
  } }
};

function addSound(out, fn) { for (let i = 0; i < MOTOR_SAMPLES; i++) out[i] += fn(i); }

// Синусоїда з цілою кількістю коливань на відрізок, щоб на стику кола не клацало. phase - частка коливання.
// Береться з готової таблиці: рахувати синус для кожного відліку на телефоні задовго
let sineTable = null;
function loopWave(hz, phase = 0) {
  if (!sineTable) sineTable = Float32Array.from({ length: MOTOR_SAMPLES }, (_, i) => Math.sin(Math.PI * 2 * i / MOTOR_SAMPLES));
  const table = sineTable, turns = Math.round(hz * MOTOR_SECONDS), shift = (1 + phase) * MOTOR_SAMPLES;
  return i => table[Math.floor(turns * i + shift) % MOTOR_SAMPLES];
}

// Короткий удар, що згасає: стук, цокання або дзвіночок. Хвіст переходить через стик кола на початок
function addKnock(out, at, hz, vol, decay) {
  const from = Math.round(at * MOTOR_RATE);
  for (let k = 0; k < decay * 8 * MOTOR_RATE; k++) {
    const t = k / MOTOR_RATE;
    out[(from + k) % MOTOR_SAMPLES] += vol * Math.min(1, t / 0.002) * Math.exp(-t / decay) * Math.sin(Math.PI * 2 * hz * t);
  }
}

// Шум, з якого лишили смугу навколо centerHz. Два проходи по колу, щоб кінець плавно переходив у початок
function loopNoise(centerHz) {
  const out = new Float32Array(MOTOR_SAMPLES), rnd = createMulberry32('motor-air');
  const white = Float32Array.from(out, () => rnd() * 2 - 1);
  let low1 = 0, band1 = 0, low2 = 0, band2 = 0;
  for (let k = 0; k < MOTOR_SAMPLES * 2; k++) {
    const i = k % MOTOR_SAMPLES, f = 2 * Math.PI * centerHz(i) / MOTOR_RATE;
    low1 += f * band1;
    band1 += f * (white[i] - low1 - 0.7 * band1);
    low2 += f * band2;
    band2 += f * (band1 - low2 - 0.7 * band2);
    out[i] = band2;
  }
  return out;
}

// Готовий відрізок однакової середньої гучності для кожного ліфта
function buildMotorLoop(brandId) {
  const data = new Float32Array(MOTOR_SAMPLES);
  MOTOR_SOUNDS[brandId].build(data);
  const rms = Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length);
  return data.map(v => v / rms);
}

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = lsGet(LS_MUTE, '0') === '1';
    this.lastUrgentAt = 0;
    this.motors = [];       // що зараз гуде: { brandId, src, gain } за номером шахти
    this.motorBuffers = {}; // готові відрізки за id ліфта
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

        this.motorBus = this.ctx.createGain();
        this.motorBus.connect(this.master);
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
  // Хто зараз їде: id ліфта або null за номером шахти. Однаковий стан можна передавати щокадру
  setMotors(brandIds) {
    if (!this.ctx || !this.master) return;
    const canPlay = !this.muted && this.ctx.state === 'running';
    let changed = false;
    for (let i = 0; i < NUM_SHAFTS; i++) {
      const want = (canPlay && brandIds[i]) || null;
      const cur = this.motors[i];
      if ((cur ? cur.brandId : null) === want) continue;
      if (cur) this.stopMotor(cur);
      this.motors[i] = want ? this.startMotor(want, i) : null;
      changed = true;
    }
    // Кілька ліфтів разом не мають гудіти втричі гучніше
    const count = this.motors.filter(Boolean).length;
    if (changed && count) this.motorBus.gain.setTargetAtTime(1 / Math.sqrt(count), this.ctx.currentTime, 0.08);
  }
  // Складання відрізка на слабкому телефоні помітне оку, тому робимо його заздалегідь і не більше одного за кадр
  prepareMotors(brandIds) {
    const id = brandIds.find(b => b && !this.motorBuffers[b]);
    if (!id || !this.ctx || this.muted) return;
    const buffer = this.ctx.createBuffer(1, MOTOR_SAMPLES, MOTOR_RATE);
    buffer.getChannelData(0).set(buildMotorLoop(id));
    this.motorBuffers[id] = buffer;
  }
  startMotor(brandId, shaftIdx) {
    const m = MOTOR_SOUNDS[brandId];
    const t = this.ctx.currentTime;
    this.prepareMotors([brandId]);
    const src = this.ctx.createBufferSource();
    src.buffer = this.motorBuffers[brandId];
    src.loop = true;
    // Однакові ліфти в сусідніх шахтах ледь відрізняються тоном, щоб не зливалися в один гучний
    const pitch = 1 + (shaftIdx - 1) * 0.004;
    src.playbackRate.setValueAtTime(m.from * pitch, t);
    src.playbackRate.setTargetAtTime(pitch, t, m.spin);
    const gain = this.ctx.createGain();
    gain.gain.value = 0; // без цього перший відлік інколи встигає пролунати на повну гучність і клацає
    gain.gain.setValueAtTime(0, t);
    gain.gain.setTargetAtTime(m.level, t, 0.05);
    src.connect(gain);
    let out = gain;
    if (typeof this.ctx.createStereoPanner === 'function') {
      out = this.ctx.createStereoPanner();
      out.pan.setValueAtTime(this.shaftPan(shaftIdx), t);
      gain.connect(out);
    }
    out.connect(this.motorBus);
    src.onended = () => out.disconnect();
    src.start(t, Math.random() * MOTOR_SECONDS);
    return { brandId, src, gain };
  }
  stopMotor({ brandId, src, gain }) {
    const { from, fade } = MOTOR_SOUNDS[brandId];
    const t = this.ctx.currentTime;
    gain.gain.setTargetAtTime(0, t, fade);
    src.playbackRate.setTargetAtTime(from, t, fade * 2);
    src.stop(t + fade * 7);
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
  // Кабіна повна: дзвінок, як на стійці, і глухий поштовх під вагою
  cabFull(shaftIdx = 1) {
    this.vibrate(18);
    const pan = this.shaftPan(shaftIdx);
    this.tone(1568, 'sine', 0.55, 0.06, null, 0, pan);
    this.tone(4327, 'sine', 0.22, 0.014, null, 0, pan);
    this.tone(210, 'triangle', 0.13, 0.10, 75, 0, pan);
  }
  // Удар серця у фіналі. Що менше секунд, то гучніше й вище цокає годинник
  // Хто вимкнув звук, не чекає, що телефон щосекунди дрижатиме
  heartbeat(secLeft) {
    const k = 1 - secLeft / 10;
    if (!this.muted) this.vibrate(secLeft <= 3 ? [35, 110, 35] : [15, 130, 15]);
    this.tone(190, 'triangle', 0.13, 0.11 + 0.05 * k, 62);
    this.tone(165, 'triangle', 0.14, 0.08 + 0.04 * k, 55, 0.16);
    this.tone(880 + 440 * k, 'triangle', 0.05, 0.03 + 0.03 * k);
  }
  timeUp() {
    if (!this.muted) this.vibrate(60);
    [261.6, 523.3, 659.3, 784, 1046.5].forEach((f, i) => this.tone(f, 'triangle', 0.7, i ? 0.05 : 0.09, null, i * 0.02));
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

// Зміна йде просто зараз: не меню, не пауза, не магазин і не згорнута гра
function isGameLive() {
  return Boolean(state && !state.isDemo && state.running && !state.paused && !state.gameOver && !document.hidden);
}

// Щокадру: гуде лише той ліфт, який справді їде
function updateMotorSounds() {
  if (state && !state.isDemo) sfx.prepareMotors([...state.shafts.map(s => s.brandId), ...state.shafts.map((s, i) => getNextLiftOffer(i)?.brand.id)]); // і наступні: купівля не має пригальмувати гру
  sfx.setMotors(isGameLive() ? state.shafts.map(s => (s.state === 'moving' && !s.locked && !s.blackoutPaused ? s.brandId : null)) : []);
}
