// =========================================================================
// 3. PROCEDURAL WEB AUDIO ENGINE (Compressor + Stereo Panning + Haptics)
// =========================================================================
// Звук руху: у кожного ліфта свій. Рушає ліфт коротким голосом (go), а далі ледь чутно шурхотить, доки їде.
// Шурхіт - короткий відрізок, який гра складає сама й крутить по колу. Він із м'якого шуму й рідких звуків, а не
// з рівного тону: рівний тон і швидке тремтіння гучності (5-100 разів на секунду) вухо чує як дзижчання.
// Усі тони з одного ладу (до, ре, мі, соль, ля), тому три різні ліфти разом не фальшивлять ні між собою, ні з музикою.
// level - гучність шурхоту на старті, spin - за скільки секунд двигун розганяється, from - з якої частки швидкості
// починає, fade - як швидко стихає після зупинки.
const SOUND_LEVEL = 1.2;         // загальна гучність усього звуку
const MOTOR_SECONDS = 4;
const MOTOR_RATE = 22050;
const MOTOR_SAMPLES = MOTOR_SECONDS * MOTOR_RATE;
const MOTOR_CRUISE = 0.5;       // у дорозі шурхіт стишується до цієї частки: рушив - чути, далі не заважає

const MOTOR_SOUNDS = {
  // Старий: клацає реле, кабіна глухо рипить і зрідка постукує на стиках рейок
  sovlift: { level: 0.012, spin: 0.18, from: 0.75, fade: 0.07, build(out) {
    const air = loopNoise(() => 380);
    addSound(out, i => air[i]);
    for (const at of [0.35, 1.7, 2.95]) {
      addKnock(out, at, 330, 2.0, 0.04, 0.004);
      addKnock(out, at + 0.16, 294, 1.3, 0.04, 0.004);
    }
  }, go(s, pan) {
    s.puff(900, 0.03, 0.05, { pan });
    s.note(196, 0.14, 0.05, { wave: 'wood', to: 165, delay: 0.05, pan });
  } },
  // Дешевий: «ву-ік» на старті, а в дорозі порожня бляшана кабіна легенько брязкає
  huinyan: { level: 0.009, spin: 0.08, from: 0.85, fade: 0.06, build(out) {
    const air = loopNoise(() => 520);
    addSound(out, i => air[i]);
    [[0.2, 587.3], [0.33, 523.3], [1.35, 587.3], [2.3, 659.3], [2.41, 587.3], [2.55, 523.3], [3.5, 523.3]]
      .forEach(([at, hz], k) => addKnock(out, at, hz, k % 2 ? 0.9 : 1.4, 0.028, 0.003));
  }, go(s, pan) {
    s.note(330, 0.13, 0.024, { wave: 'warm', to: 440, attack: 0.02, pan });
    s.note(392, 0.10, 0.018, { wave: 'warm', to: 523.3, attack: 0.02, delay: 0.11, pan });
  } },
  // Сучасний: подих повітря, що повільно накочується
  otis: { level: 0.0085, spin: 0.12, from: 0.80, fade: 0.12, build(out) {
    const wave = loopWave(0.25, 0.75), air = loopNoise(i => 560 + 200 * wave(i));
    addSound(out, i => air[i] * (0.85 + 0.15 * wave(i)));
  }, go(s, pan) { s.puff(420, 0.34, 0.06, { to: 1100, attack: 0.12, pan }); } },
  // Дорогий: оксамитовий низький акорд, що повільно дихає
  schindler: { level: 0.012, spin: 0.16, from: 0.82, fade: 0.12, build(out) {
    const air = loopNoise(() => 300);
    addSound(out, i => 0.9 * air[i]);
    [[110, 0.4], [220, 0.45], [329.6, 0.26], [440, 0.12]].forEach(([hz, vol], n) => {
      const tone = loopWave(hz, n * 0.11), breath = loopWave(0.25 * (1 + n % 2), n * 0.27);
      addSound(out, i => vol * tone(i) * (0.55 + 0.45 * breath(i)));
    });
  }, go(s, pan) {
    s.note(220, 0.42, 0.034, { wave: 'warm', attack: 0.07, pan });
    s.note(329.6, 0.42, 0.026, { wave: 'warm', attack: 0.09, delay: 0.03, pan });
  } },
  // Скляний: тихе повітря й поодинокі далекі дзвіночки
  kone: { level: 0.0085, spin: 0.06, from: 0.94, fade: 0.20, build(out) {
    const wave = loopWave(0.5), air = loopNoise(i => 640 + 160 * wave(i));
    addSound(out, i => 0.8 * air[i]);
    [[392, 0.22], [659.3, 0.16]].forEach(([hz, vol], n) => {
      const tone = loopWave(hz), breath = loopWave(0.25 * (n + 1), n * 0.3);
      addSound(out, i => vol * tone(i) * (0.6 + 0.4 * breath(i)));
    });
    [[0.3, 1046.5], [1.55, 784], [2.4, 1174.7], [3.35, 880]].forEach(([at, hz]) => addKnock(out, at, hz, 1.1, 0.16, 0.012));
  }, go(s, pan) {
    [784, 1046.5].forEach((hz, k) => s.note(hz, 0.3, 0.018, { wave: 'bell', attack: 0.015, delay: k * 0.07, pan, echo: 0.5 }));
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
function addKnock(out, at, hz, vol, decay, attack = 0.002) {
  const from = Math.round(at * MOTOR_RATE);
  for (let k = 0; k < decay * 8 * MOTOR_RATE; k++) {
    const t = k / MOTOR_RATE;
    out[(from + k) % MOTOR_SAMPLES] += vol * Math.min(1, t / attack) * Math.exp(-t / decay) * Math.sin(Math.PI * 2 * hz * t);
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

// Лад гри: до, ре, мі, соль, ля. Ці ноти пасують до кожного акорду музики
const SOUND_SCALE = [0, 2, 4, 7, 9];
// n-й щабель ладу, рахуючи від ноти до четвертої октави
function scaleHz(n) { return 261.63 * Math.pow(2, Math.floor(n / 5) + SOUND_SCALE[((n % 5) + 5) % 5] / 12); }

// Ноти для подій зміни: щабель, коли звучить, скільки триває, частка гучності
const FANFARES = {
  clean:   { wave: 'wood', vol: 0.06, notes: [[5, 0, 0.16, 0.8], [7, 0.08, 0.16, 0.9], [8, 0.16, 0.3, 1]] },
  lift:    { wave: 'bell', vol: 0.055, notes: [[0, 0, 0.5, 1], [3, 0, 0.5, 0.8], [5, 0.12, 0.4, 0.9], [7, 0.24, 0.5, 1]] },
  upgrade: { wave: 'wood', vol: 0.065, notes: [[3, 0, 0.12, 1], [3, 0.1, 0.12, 0.8], [7, 0.22, 0.35, 1]] },
  shaft:   { wave: 'warm', vol: 0.06, notes: [[-2, 0, 0.3, 1], [0, 0.11, 0.3, 1], [3, 0.22, 0.3, 0.9], [5, 0.33, 0.6, 1]] },
  day:     { wave: 'bell', vol: 0.042, notes: [[4, 0, 0.5, 0.9], [2, 0, 0.5, 0.7], [6, 0.2, 0.5, 0.9], [3, 0.2, 0.5, 0.7], [7, 0.4, 0.9, 1], [5, 0.4, 0.9, 0.8], [0, 0.4, 0.9, 0.9]] },
  duel:    { wave: 'warm', vol: 0.042, notes: [[3, 0, 0.12, 0.9], [3, 0.12, 0.12, 0.9], [3, 0.24, 0.12, 0.9], [5, 0.36, 0.7, 1], [7, 0.36, 0.7, 0.8], [8, 0.36, 0.7, 0.6]] },
  photo:   { wave: 'bell', vol: 0.05, notes: [[7, 0.2, 0.3, 0.8], [9, 0.3, 0.6, 1]] }
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = lsGet(LS_MUTE, '0') === '1';
    this.lastUrgentAt = 0;
    this.lastCoinAt = -1;
    this.busy = 0;          // скільки дрібних звуків щойно пролунало
    this.busyAt = 0;
    this.motors = [];       // що зараз їде: { brandId, src, gain } за номером шахти
    this.held = [];         // хто їхав, коли гру спинили: після паузи він не рушає вдруге
    this.motorBuffers = {}; // готові відрізки за id ліфта
  }
  init() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.build();
      }
    }
    // На iPhone після дзвінка чи Siri стан не 'suspended', а 'interrupted', і сам звук не повертається
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }
  // Пульт: сигнали гри - fx, тло (музика й двигуни) - bed. Коли стається важливе, тло на мить стишується
  build() {
    const { ctx } = this, gain = (value, to) => { const g = ctx.createGain(); g.gain.value = value; g.connect(to); return g; };
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.008;
    comp.release.value = 0.2;
    comp.connect(ctx.destination);
    this.master = gain(SOUND_LEVEL, comp);
    this.bed = gain(1, this.master);
    this.motorBus = gain(1, this.bed);
    // Знімає з сигналів різкий верх
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 4200;
    soft.Q.value = 0.5;
    soft.connect(this.master);
    this.fx = gain(1, soft);
    // Луна під'їзду: два короткі відлуння, що передають звук одне одному й щоразу глухішають
    const left = ctx.createDelay(0.5), right = ctx.createDelay(0.5), dull = ctx.createBiquadFilter();
    left.delayTime.value = 0.113;
    right.delayTime.value = 0.171;
    dull.type = 'lowpass';
    dull.frequency.value = 1800;
    this.echo = gain(1, dull);
    dull.connect(left);
    left.connect(right);
    right.connect(gain(0.32, dull));
    for (const [node, side] of [[left, -0.5], [right, 0.5]]) this.pan(node, side).connect(this.master);

    const wave = parts => ctx.createPeriodicWave(new Float32Array(parts.length), Float32Array.from(parts));
    // Динамік телефона не відтворює низів, тому в баса відчутні верхні призвуки
    this.waves = {
      bass: wave([0, 1, 0.6, 0.32, 0.14]), pluck: wave([0, 1, 0.32, 0.12, 0.05]), warm: wave([0, 1, 0.3, 0.14, 0.05]),
      bell: wave([0, 1, 0.05, 0.02, 0.12]), wood: wave([0, 1, 0.08, 0.02, 0.18]), flute: wave([0, 1, 0.14, 0.04])
    };
    this.noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.6), ctx.sampleRate);
    const data = this.noise.getChannelData(0), rnd = createMulberry32('noise');
    for (let i = 0; i < data.length; i++) data[i] = rnd() * 2 - 1;
  }
  // Вимкнули звук: замовкає одразу й те, що ще дозвучує
  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.setTargetAtTime(muted ? 0 : SOUND_LEVEL, this.ctx.currentTime, 0.03);
  }
  vibrate(pattern) {
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch {}
  }
  shaftPan(shaftIdx) {
    return shaftIdx === 0 ? -0.35 : shaftIdx === 2 ? 0.35 : 0;
  }
  pan(node, side) {
    if (!side || typeof this.ctx.createStereoPanner !== 'function') return node;
    const p = this.ctx.createStereoPanner();
    p.pan.value = side;
    node.connect(p);
    return p;
  }
  // Гучність однієї ноти: м'який початок, рівне згасання, у кінці рівно нуль, щоб не клацало
  shape(at, dur, vol, attack = 0.005) {
    const g = this.ctx.createGain();
    g.gain.value = 0;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + attack);
    g.gain.exponentialRampToValueAtTime(vol * 0.01, at + attack + dur);
    g.gain.linearRampToValueAtTime(0, at + attack + dur + 0.015);
    return g;
  }
  note(hz, dur, vol, { wave = 'bell', to = 0, delay = 0, pan = 0, attack = 0.005, echo = 0.25 } = {}) {
    if (this.muted || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay, osc = this.ctx.createOscillator(), g = this.shape(t, dur, vol, attack);
    osc.setPeriodicWave(this.waves[wave]);
    osc.frequency.setValueAtTime(hz, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + attack + dur);
    osc.connect(g);
    this.send(this.pan(g, pan), echo);
    osc.start(t);
    osc.stop(t + attack + dur + 0.02);
  }
  // Подих, шурхіт або клацання: шум, з якого лишили смугу навколо hz
  puff(hz, dur, vol, { to = 0, delay = 0, pan = 0, attack = 0.004, echo = 0.15 } = {}) {
    if (this.muted || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay, src = this.ctx.createBufferSource(), band = this.ctx.createBiquadFilter(), g = this.shape(t, dur, vol, attack);
    src.buffer = this.noise;
    src.loop = true;
    band.type = 'bandpass';
    band.Q.value = 1.2;
    band.frequency.setValueAtTime(hz, t);
    if (to) band.frequency.exponentialRampToValueAtTime(to, t + attack + dur);
    src.connect(band);
    band.connect(g);
    this.send(this.pan(g, pan), echo);
    src.start(t, Math.random() * 0.5);
    src.stop(t + attack + dur + 0.02);
  }
  send(node, echo) {
    node.connect(this.fx);
    if (!echo) return;
    const g = this.ctx.createGain();
    g.gain.value = echo;
    node.connect(g);
    g.connect(this.echo);
  }
  // Дрібні звуки в аврал сипляться десятками. Що їх більше за останню секунду, то тихіший кожен наступний
  crowd() {
    if (!this.ctx) return 1;
    const now = this.ctx.currentTime;
    this.busy = this.busy * Math.exp(-(now - this.busyAt) / 1.2) + 1;
    this.busyAt = now;
    return 1 / Math.sqrt(Math.max(1, this.busy * 0.5));
  }
  // Важливий сигнал: музика й двигуни на мить відступають
  duck(depth, dur) {
    if (this.muted || !this.bed) return;
    const t = this.ctx.currentTime, { gain } = this.bed;
    gain.cancelScheduledValues(t);
    gain.setTargetAtTime(depth, t, 0.03);
    gain.setTargetAtTime(1, t + dur, 0.25);
  }
  // Хто зараз їде: id ліфта або null за номером шахти. Однаковий стан можна передавати щокадру
  setMotors(brandIds) {
    if (!this.ctx || !this.master) return;
    const canPlay = !this.muted && this.ctx.state === 'running';
    let changed = false;
    if (!brandIds.length && this.motors.some(Boolean)) this.held = this.motors.map(m => m && m.brandId);
    for (let i = 0; i < NUM_SHAFTS; i++) {
      const want = (canPlay && brandIds[i]) || null;
      const cur = this.motors[i];
      if ((cur ? cur.brandId : null) === want) continue;
      if (cur) this.stopMotor(cur);
      this.motors[i] = want ? this.startMotor(want, i, this.held[i] !== want) : null;
      changed = true;
    }
    if (canPlay && brandIds.length) this.held = [];
    // Кілька ліфтів разом не мають гудіти втричі гучніше
    const count = this.motors.filter(Boolean).length;
    if (changed && count) this.motorBus.gain.setTargetAtTime(1 / Math.sqrt(count), this.ctx.currentTime, 0.08);
  }
  // Складання відрізка на слабкому телефоні помітне оку, тому робимо його заздалегідь і не більше одного за кадр
  prepareMotors(brandIds) {
    const id = brandIds.find(b => b && !this.motorBuffers[b]);
    if (!id || !this.ctx || this.muted) return false;
    const buffer = this.ctx.createBuffer(1, MOTOR_SAMPLES, MOTOR_RATE);
    buffer.getChannelData(0).set(buildMotorLoop(id));
    this.motorBuffers[id] = buffer;
    return true;
  }
  startMotor(brandId, shaftIdx, isDeparture = true) {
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
    gain.gain.setTargetAtTime(m.level, t, 0.08);
    gain.gain.setTargetAtTime(m.level * MOTOR_CRUISE, t + 0.6, 0.7);
    src.connect(gain);
    const out = this.pan(gain, this.shaftPan(shaftIdx));
    out.connect(this.motorBus);
    src.onended = () => out.disconnect();
    src.start(t, Math.random() * MOTOR_SECONDS);
    if (isDeparture) m.go(this, this.shaftPan(shaftIdx));
    return { brandId, src, gain };
  }
  stopMotor({ brandId, src, gain }) {
    const { from, fade } = MOTOR_SOUNDS[brandId];
    const t = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0, t, fade);
    src.playbackRate.setTargetAtTime(from, t, fade * 2);
    src.stop(t + fade * 7);
  }
  doorOpen(shaftIdx = 1) { this.puff(520, 0.12, 0.045 * this.crowd(), { to: 760, attack: 0.03, delay: 0.06, pan: this.shaftPan(shaftIdx) }); }
  // Комусь уривається терпець: тихе «тук-тук» збоку, де стоїть черга
  urgentTick() {
    const now = performance.now();
    if (now - this.lastUrgentAt < 2500) return;
    this.lastUrgentAt = now;
    this.note(784, 0.09, 0.03, { wave: 'wood', pan: -0.45 });
    this.note(784, 0.09, 0.024, { wave: 'wood', pan: -0.45, delay: 0.13 });
  }
  // Дзвінок прибуття: голос у кожного ліфта свій, а нота залежить від поверху. Що вище приїхав, то вище дзвенить
  brandChime(brandId, shaftIdx = 1, floor = 1, delay = 0) {
    const pan = this.shaftPan(shaftIdx), n = floor - 1, v = this.crowd();
    if (brandId === 'sovlift') {
      this.note(scaleHz(n), 0.26, 0.062 * v, { wave: 'wood', delay, pan });
      this.note(scaleHz(n) / 2, 0.12, 0.036 * v, { wave: 'warm', delay, pan });
    } else if (brandId === 'huinyan') {
      this.note(scaleHz(n + 2), 0.09, 0.06 * v, { wave: 'wood', delay, pan });
      this.note(scaleHz(n + 2), 0.14, 0.05 * v, { wave: 'wood', delay: delay + 0.1, pan });
    } else if (brandId === 'otis') {
      this.note(scaleHz(n + 2), 0.24, 0.05 * v, { wave: 'flute', attack: 0.012, delay, pan });
      this.note(scaleHz(n + 4), 0.34, 0.05 * v, { wave: 'flute', attack: 0.012, delay: delay + 0.1, pan });
    } else if (brandId === 'schindler') {
      this.note(scaleHz(n), 0.55, 0.055 * v, { wave: 'warm', attack: 0.01, delay, pan });
      this.note(scaleHz(n + 3), 0.55, 0.035 * v, { wave: 'bell', attack: 0.01, delay: delay + 0.05, pan });
    } else if (brandId === 'kone') {
      [2, 4, 5].forEach((k, i) => this.note(scaleHz(n + k), 0.4, (0.042 - i * 0.007) * v, { delay: delay + i * 0.06, pan, echo: 0.45 }));
    }
  }
  // Довезли вчасно: серія піднімає ноту щаблем вище. VIP дякує окремим дзвіночком
  deliveryCombo(combo, shaftIdx = 1, isVip = false) {
    const pan = this.shaftPan(shaftIdx), v = this.crowd(), n = 3 + Math.min(5, combo);
    this.note(scaleHz(n), 0.14, 0.06 * v, { wave: 'pluck', delay: 0.12, pan });
    this.note(scaleHz(n + 2), 0.22, 0.045 * v, { wave: 'pluck', delay: 0.18, pan });
    if (isVip) this.note(scaleHz(n + 5), 0.45, 0.028, { delay: 0.27, pan, echo: 0.5 });
  }
  // Радість. what - ключ із FANFARES. Купівля ліфта закінчується його власним дзвінком
  fanfare(what = 'clean', brandId = null) {
    const { wave, vol, notes } = FANFARES[what];
    if (what !== 'clean') this.duck(0.55, 0.5);
    if (what === 'photo') { this.puff(1500, 0.03, 0.09); this.puff(1100, 0.05, 0.07, { delay: 0.09 }); }
    if (what === 'upgrade') this.puff(1300, 0.03, 0.05, { delay: 0.1 });
    const v = what === 'clean' ? this.crowd() : 1;
    for (const [n, delay, dur, part] of notes) this.note(scaleHz(n), dur, vol * part * v, { wave, delay, attack: wave === 'warm' ? 0.015 : 0.005 });
    if (brandId) this.brandChime(brandId, 1, 6, 0.5);
  }
  // Подія ОСББ: кожну впізнаєш на слух. rare - приїхав рідкісний сусід
  eventChime(id) {
    this.duck(0.4, 0.8);
    if (id === 'blackout') { // світло згасло
      this.note(440, 0.7, 0.055, { wave: 'warm', to: 110, attack: 0.01 });
      this.note(329.6, 0.7, 0.036, { wave: 'warm', to: 82.4, attack: 0.01, delay: 0.04 });
      this.puff(1000, 0.05, 0.07);
    } else if (id === 'vip_wave') { // урочистий вихід
      [[3, 0, 0.14], [3, 0.15, 0.09], [5, 0.25, 0.2], [7, 0.45, 0.55]].forEach(([n, delay, dur]) => {
        this.note(scaleHz(n), dur, 0.046, { wave: 'warm', delay, attack: 0.012 });
        this.note(scaleHz(n - 2), dur, 0.028, { wave: 'warm', delay, attack: 0.012 });
      });
    } else if (id === 'delivery') { // кур'єр дзвонить і стукає у двері
      this.note(659.3, 0.4, 0.052, { echo: 0.4 });
      this.note(523.3, 0.6, 0.052, { delay: 0.22, echo: 0.4 });
      [0.6, 0.72, 0.84].forEach(delay => this.note(233, 0.07, 0.08, { wave: 'wood', to: 175, delay }));
    } else {
      [5, 7, 6, 9].forEach((n, k) => this.note(scaleHz(n), 0.35, 0.04, { delay: k * 0.11, echo: 0.5 }));
    }
  }
  // Монети летять жменею, а дзенькає вона один раз
  coinClink() {
    if (!this.ctx || this.ctx.currentTime - this.lastCoinAt < 0.5) return;
    this.lastCoinAt = this.ctx.currentTime;
    const v = this.crowd(), n = 8 + Math.floor(Math.random() * 3);
    this.note(scaleHz(n), 0.07, 0.022 * v, { echo: 0.1 });
    this.note(scaleHz(n + 1), 0.12, 0.018 * v, { delay: 0.05, echo: 0.1 });
  }
  // Ключ: тріскачка, що з кожним рухом вища
  wrench(p, shaftIdx = 1) {
    this.vibrate(12);
    const pan = this.shaftPan(shaftIdx);
    this.puff(1300, 0.03, 0.09, { pan });
    this.note(scaleHz(Math.round(p * 5)), 0.09, 0.075, { wave: 'wood', pan });
  }
  // Поломка: глухий удар, пружина розкручується, і виходить пара
  breakdown(shaftIdx = 1) {
    this.vibrate(30);
    this.duck(0.4, 0.6);
    const pan = this.shaftPan(shaftIdx);
    this.note(196, 0.26, 0.15, { wave: 'warm', to: 65, pan });
    this.note(523.3, 0.12, 0.06, { wave: 'warm', to: 392, delay: 0.08, pan });
    this.note(440, 0.12, 0.055, { wave: 'warm', to: 311, delay: 0.2, pan });
    this.note(349, 0.28, 0.05, { wave: 'warm', to: 220, delay: 0.32, pan });
    this.puff(1400, 0.4, 0.05, { to: 600, delay: 0.1, attack: 0.03, pan });
  }
  // Нова капость у хардкорі: хтось крадеться навшпиньки, а в кінці - бум
  mischief() {
    this.duck(0.4, 0.9);
    [[2, 0], [1, 0.13], [2, 0.26], [-1, 0.39]].forEach(([n, delay]) => this.note(scaleHz(n), 0.11, 0.075, { wave: 'wood', delay }));
    this.note(scaleHz(-5), 0.5, 0.12, { wave: 'warm', to: scaleHz(-8), delay: 0.56, attack: 0.01, echo: 0.4 });
  }
  // Кіт на пульті
  meow(shaftIdx = 1) {
    const pan = this.shaftPan(shaftIdx);
    this.note(587.3, 0.09, 0.05, { wave: 'flute', to: 880, attack: 0.03, pan });
    this.note(880, 0.3, 0.06, { wave: 'flute', to: 494, attack: 0.02, delay: 0.1, pan, echo: 0.35 });
  }
  // Ліфт поміняли на гірший: щось від нього відпало, і вже дзвенить новий, простіший
  downgrade(shaftIdx, brandId) {
    const pan = this.shaftPan(shaftIdx);
    this.vibrate([30, 50, 60]);
    this.note(330, 0.3, 0.1, { wave: 'warm', to: 98, delay: 0.3, pan });
    this.puff(900, 0.16, 0.12, { to: 380, delay: 0.32, pan });
    [523.3, 392, 294].forEach((hz, k) => this.note(hz, 0.06, 0.045, { wave: 'wood', delay: 0.42 + k * 0.08, pan }));
    this.brandChime(brandId, shaftIdx, 1, 0.75);
  }
  // Хтось не дочекався: розчароване «о-ох»
  angry() {
    this.duck(0.5, 0.35);
    this.note(392, 0.16, 0.068, { wave: 'warm', to: 349, attack: 0.02, pan: -0.3 });
    this.note(311, 0.34, 0.072, { wave: 'warm', to: 220, attack: 0.02, delay: 0.17, pan: -0.3 });
  }
  // Не вмістилися: коротке «ту-ту» вниз
  overload(shaftIdx = 1) {
    const pan = this.shaftPan(shaftIdx);
    this.note(440, 0.08, 0.06, { wave: 'warm', pan });
    this.note(392, 0.12, 0.06, { wave: 'warm', delay: 0.11, pan });
  }
  // Кабіна повна: дзвінок, як на стійці, і глухий поштовх під вагою
  cabFull(shaftIdx = 1) {
    this.vibrate(18);
    const pan = this.shaftPan(shaftIdx);
    this.note(1318.5, 0.5, 0.045, { pan, echo: 0.4 });
    this.note(210, 0.13, 0.10, { wave: 'warm', to: 75, pan });
  }
  // Удар серця у фіналі. Що менше секунд, то гучніше й вище цокає годинник
  // Хто вимкнув звук, не чекає, що телефон щосекунди дрижатиме
  heartbeat(secLeft) {
    const k = 1 - secLeft / 10;
    if (!this.muted) this.vibrate(secLeft <= 3 ? [35, 110, 35] : [15, 130, 15]);
    this.note(190, 0.13, 0.12 + 0.05 * k, { wave: 'warm', to: 62, echo: 0 });
    this.note(165, 0.14, 0.09 + 0.04 * k, { wave: 'warm', to: 55, delay: 0.16, echo: 0 });
    this.note(scaleHz(6 + Math.round(3 * k)), 0.07, 0.035 + 0.025 * k, { wave: 'wood' });
  }
  timeUp() {
    if (!this.muted) this.vibrate(60);
    [0, 3, 5, 7, 8].forEach((n, i) => this.note(scaleHz(n), 1.1, i ? 0.04 : 0.075, { wave: i ? 'bell' : 'warm', delay: i * 0.05, echo: 0.4 }));
  }
  click() { this.note(500 + Math.random() * 60, 0.035, 0.045, { wave: 'wood', to: 400, echo: 0.05 }); }
  tick() { this.note(600 + Math.random() * 80, 0.025, 0.028, { wave: 'wood', echo: 0 }); }
  stamp() {
    this.vibrate(25);
    this.note(150, 0.18, 0.16, { wave: 'warm', to: 48 });
    this.puff(500, 0.08, 0.1);
  }
  // Штамп «Звільнено»: важкий удар, стіл здригнувся, а далі чотири ноти розчарування вниз
  fired() {
    if (!this.muted) this.vibrate([90, 40, 40]);
    this.note(170, 0.4, 0.26, { wave: 'warm', to: 45, echo: 0.4 });
    this.note(330, 0.1, 0.12, { wave: 'wood', to: 150 });
    this.puff(650, 0.12, 0.2, { to: 260 });
    [[4, 0.55, 0.2], [3, 0.8, 0.2], [2, 1.05, 0.2], [0, 1.3, 0.9]].forEach(([n, delay, dur]) => this.note(scaleHz(n), dur, 0.07, { wave: 'warm', to: scaleHz(n) * 0.96, attack: 0.02, delay }));
  }
}
const sfx = new SoundEngine();

// Зміна йде просто зараз: не меню, не пауза, не магазин і не згорнута гра
function isGameLive() {
  return Boolean(state && !state.isDemo && state.running && !state.paused && !state.gameOver && !document.hidden);
}

// Меню або екран з нікнеймом, за якими грає показова зміна
function isMenuLive() {
  return Boolean(state && state.isDemo && !document.hidden && !isTrailerOpen());
}

const MOTOR_PREPARE_PAUSE_MS = 300;
let motorPreparedAt = 0;

// Щокадру: гуде лише той ліфт, який справді їде
function updateMotorSounds() {
  // Звуки всіх ліфтів складаємо по одному в меню й на паузі. Під час гри - лише ті, що от-от знадобляться
  if (!isGameLive()) {
    const now = performance.now();
    if (now - motorPreparedAt > MOTOR_PREPARE_PAUSE_MS && sfx.prepareMotors(Object.keys(MOTOR_SOUNDS))) motorPreparedAt = now;
  } else {
    // І наступні: ні купівля, ні скарга в хардкорі, що міняє ліфт на гірший, не мають пригальмувати гру
    const next = state.shafts.map((s, i) => (hasShop() ? getNextLiftOffer(i)?.brand.id : ELEVATOR_BRANDS[getLiftTier(s) - 1]?.id));
    sfx.prepareMotors([...state.shafts.map(s => s.brandId), ...next]);
  }
  sfx.setMotors(isGameLive() ? state.shafts.map(s => (s.state === 'moving' && !s.locked && !s.blackoutPaused ? s.brandId : null)) : []);
}
