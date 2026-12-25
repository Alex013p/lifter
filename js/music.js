// =========================================================================
// 3b. МУЗИКА Й ФІНАЛ ЗМІНИ
// =========================================================================
// Легка «ліфтова» босанова. Гра складає її сама, нота за нотою, тому може плавно прискорювати, не міняючи висоти.
// Ноти ставимо трохи наперед за годинником звуку, щоб ритм не залежав від частоти кадрів.
const MUSIC_LEVEL = 0.85;       // загальна гучність музики
const MUSIC_AHEAD = 0.15;       // на скільки секунд наперед ставимо ноти
const FINAL_SECONDS = 10;       // останні секунди спринту: пульс і біг угору
const FINAL_RATE = 8;           // нот на секунду у фіналі, перша з кожних восьми збігається з ударом пульсу
const MUSIC_BPM = { shift: [100, 164], hardcore: [112, 172], career: [100, 132] }; // темп на початку й наприкінці зміни або дня

const MUSIC_NOTES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function noteHz(name) { return 440 * Math.pow(2, (MUSIC_NOTES[name[0]] - 9) / 12 + Number(name[1]) - 4); }
const parseNotes = text => text.split(' ').map(n => (n === '.' ? 0 : noteHz(n)));

// 16 тактів по колу: бас (основа й п'ятий ступінь) та акорд. Усе до мажор без дієзів: так музика не сперечається з гулом ліфтів
const MUSIC_CHORDS = [
  'C3 G3 E4 A4 D5', 'A2 E3 E4 G4 C5', 'D3 A3 F4 A4 C5', 'G2 D3 D4 A4 B4',
  'E3 B3 D4 G4 B4', 'A2 E3 E4 G4 C5', 'D3 A3 F4 A4 C5', 'G2 D3 D4 G4 B4',
  'F3 C4 E4 A4 C5', 'E3 B3 D4 G4 B4', 'D3 A3 F4 A4 C5', 'C3 G3 E4 G4 D5',
  'F3 C4 E4 A4 C5', 'E3 B3 D4 G4 B4', 'D3 A3 E4 F4 C5', 'G2 D3 D4 A4 B4'
].map(parseNotes);
// Наспів: вісім восьмих на такт, крапка - пауза
const MUSIC_TUNE = [
  'E5 . . G5 . . A5 .', 'G5 . E5 . . . . .', 'D5 . . E5 . . G5 .', 'E5 . D5 . . . . .',
  'E5 . . G5 . . C6 .', 'A5 . G5 . . E5 . .', 'D5 . E5 . G5 . A5 .', 'G5 . . . . . . .',
  'A5 . . A5 . G5 . A5', 'G5 . . E5 . . . .', 'D5 . . D5 . E5 . G5', 'E5 . . C5 . . . .',
  'C6 . . A5 . G5 . A5', 'G5 . . E5 . D5 . E5', 'D5 . E5 . G5 . A5 .', 'G5 . . . D5 . G5 .'
].flatMap(parseNotes);
const MUSIC_CLAVE = [0, 3, 6, 10, 13]; // де вдаряє акорд у парі тактів: ритм босанови
// Фінал: на кожну секунду свій акорд, щоразу вище. Останній просить розв'язки, вона звучить на сигналі кінця
const FINAL_CHORDS = [
  'A2 A4 C5 E5 A5', 'A2 A4 C5 E5 A5', 'F2 A4 C5 F5 A5', 'F2 A4 C5 F5 A5', 'C3 C5 E5 G5 C6',
  'C3 C5 E5 G5 C6', 'D3 D5 F5 A5 D6', 'D3 D5 F5 A5 D6', 'G2 D5 G5 B5 D6', 'G2 G5 B5 D6 G6'
].map(parseNotes);
const FINAL_RUN = [0, 1, 2, 3, 2, 1, 2, 3];

const clamp01 = v => Math.min(1, Math.max(0, v));

class MusicBox {
  constructor() {
    this.off = lsGet(LS_MUSIC, '1') === '0';
    this.game = null;     // для якої гри грає: нова гра починає мелодію спочатку
    this.playing = false;
    this.step = 0;        // номер восьмої від початку гри
    this.finalNote = -1;  // остання зіграна нота фіналу
    this.nextAt = 0;      // коли прозвучить наступна нота за годинником звуку
  }
  setup() {
    const { ctx } = sfx;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(sfx.master);
    const wave = parts => ctx.createPeriodicWave(new Float32Array(parts.length), Float32Array.from(parts));
    // Динамік телефона не відтворює низів, тому в баса сильні верхні призвуки
    this.waves = { bass: wave([0, 1, 0.75, 0.5, 0.3, 0.12]), pluck: wave([0, 1, 0.42, 0.2, 0.1, 0.04]), bell: wave([0, 1, 0.06, 0.02, 0.2]) };
    this.noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.2), ctx.sampleRate);
    const data = this.noise.getChannelData(0), rnd = createMulberry32('music-shaker');
    for (let i = 0; i < data.length; i++) data[i] = rnd() * 2 - 1;
    this.air = ctx.createBiquadFilter();
    this.air.type = 'highpass';
    this.air.frequency.value = 5200;
    this.air.connect(this.bus);
  }
  // Щокадру. Грає лише тоді, коли йде зміна: на паузі, у магазині, у меню й у згорнутій грі тихо
  update() {
    const { ctx } = sfx;
    if (!ctx || !sfx.master) return;
    const live = isGameLive() && !this.off && !sfx.muted && ctx.state === 'running';
    if (live && !this.bus) this.setup();
    if (live !== this.playing) {
      this.playing = live;
      this.bus.gain.setTargetAtTime(live ? MUSIC_LEVEL : 0, ctx.currentTime, live ? 0.03 : 0.05);
      this.nextAt = ctx.currentTime + 0.06;
    }
    if (!live) return;
    if (this.game !== state) { this.game = state; this.step = 0; }
    this.schedule(ctx.currentTime);
  }
  schedule(now) {
    if (this.nextAt < now) this.nextAt = now + 0.02; // телефон пригальмував: пропущене не наздоганяємо
    const total = state.mode === 'career' ? CAREER_DAY_DURATION : SHIFT_DURATION;
    const [slow, fast] = MUSIC_BPM[state.mode];
    while (this.nextAt < now + MUSIC_AHEAD) {
      const left = state.timeLeft - (this.nextAt - now); // скільки часу зміни лишиться, коли нота прозвучить
      const heat = clamp01(1 - left / total);
      const eighth = 30 / (slow + (fast - slow) * Math.pow(heat, 1.3));
      if (state.mode !== 'career' && left <= FINAL_SECONDS + eighth * 0.7) {
        const k = Math.max(this.finalNote + 1, Math.round((FINAL_SECONDS - left) * FINAL_RATE));
        if (k >= FINAL_SECONDS * FINAL_RATE) return;
        // Тримаємося ігрового часу, щоб мелодія не розійшлася з пульсом
        const exact = now + state.timeLeft - FINAL_SECONDS + k / FINAL_RATE;
        // На слабкому телефоні час гри йде повільніше: чекаємо, а не граємо ту саму ноту двічі
        const late = exact - this.nextAt > 0.5 / FINAL_RATE;
        this.nextAt = k === 0 || late ? Math.max(now, exact) : this.nextAt + (exact - this.nextAt) * 0.3;
        if (this.nextAt >= now + MUSIC_AHEAD) return;
        this.finalNote = k;
        this.playFinal(k, this.nextAt);
        this.nextAt += 1 / FINAL_RATE;
      } else {
        this.finalNote = -1;
        this.playStep(this.step++, this.nextAt, eighth, heat);
        this.nextAt += eighth;
      }
    }
  }
  // Що ближче до кінця, то більше інструментів: спершу бас і акорди, далі наспів, шейкер, удари
  playStep(step, at, eighth, heat) {
    const beat = step % 8, bar = Math.floor(step / 8) % 16, round = Math.floor(step / 128);
    const [root, fifth, ...chord] = MUSIC_CHORDS[bar], power = 0.8 + 0.45 * heat;
    if (beat === 0 || beat === 4) this.note(at, beat ? fifth : root, eighth * 3.2, 0.085 * power, 'bass');
    if (beat === 3 || beat === 7) this.note(at, beat === 3 ? fifth : root, eighth * 1.1, 0.05 * power, 'bass');
    if (MUSIC_CLAVE.includes(step % 16)) chord.forEach((hz, i) => this.note(at + i * 0.008, hz, eighth * 2.4, 0.026 * power, 'pluck', -0.25));
    // Перші чотири такти - вступ. У кожному другому колі наспів відпочиває пів кола, щоб не набрид
    const tune = MUSIC_TUNE[step % 128];
    if (tune && step >= 32 && !(round % 2 && bar < 8)) {
      this.note(at, tune, 0.5, 0.05 * power, 'bell', 0.2);
      if (heat > 0.75) this.note(at, tune * 2, 0.3, 0.014, 'bell', 0.2);
    }
    if (step >= 16) this.shake(at, beat % 2 ? 0.022 : 0.034, 0.045);
    if (heat > 0.5) this.shake(at + eighth / 2, 0.016, 0.03);
    if (heat > 0.3 && beat % 4 === 0) this.knock(at, 0.09 * power);
    if (heat > 0.65 && beat % 4 === 2) this.shake(at, 0.06, 0.09);
  }
  playFinal(k, at) {
    const sec = Math.floor(k / FINAL_RATE), pos = k % FINAL_RATE, [root, ...chord] = FINAL_CHORDS[sec], power = 0.95 + 0.08 * sec;
    this.note(at, chord[FINAL_RUN[pos]], 0.2, 0.055 * power, 'pluck', pos % 2 ? 0.25 : -0.25);
    if (pos % 2 === 0) this.note(at, root * (pos % 4 ? 2 : 1), 0.2, 0.075 * power, 'bass');
    this.shake(at, (pos % 4 === 2 ? 0.05 : 0.024) * power, 0.035);
  }
  note(at, hz, dur, vol, wave, pan = 0) {
    const { ctx } = sfx, osc = ctx.createOscillator(), g = ctx.createGain();
    osc.setPeriodicWave(this.waves[wave]);
    osc.frequency.setValueAtTime(hz, at);
    this.fade(g, at, dur, vol);
    osc.connect(g);
    let out = g;
    if (pan && typeof ctx.createStereoPanner === 'function') {
      out = ctx.createStereoPanner();
      out.pan.value = pan;
      g.connect(out);
    }
    out.connect(this.bus);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }
  fade(g, at, dur, vol) {
    g.gain.value = 0;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.006);
    g.gain.exponentialRampToValueAtTime(vol * 0.01, at + dur);
    g.gain.linearRampToValueAtTime(0, at + dur + 0.015);
  }
  shake(at, vol, dur) {
    const { ctx } = sfx, src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = this.noise;
    this.fade(g, at, dur, vol);
    src.connect(g);
    g.connect(this.air);
    src.start(at, Math.random() * 0.08);
    src.stop(at + dur + 0.02);
  }
  knock(at, vol) {
    const { ctx } = sfx, osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, at);
    osc.frequency.exponentialRampToValueAtTime(70, at + 0.09);
    this.fade(g, at, 0.11, vol);
    osc.connect(g);
    g.connect(this.bus);
    osc.start(at);
    osc.stop(at + 0.13);
  }
}
const music = new MusicBox();

// Кнопка звуку на паузі ходить по колу: звук є - без музики - без звуку
function cycleSound() {
  if (sfx.muted) { sfx.muted = false; music.off = false; }
  else if (!music.off) music.off = true;
  else sfx.muted = true;
  lsSet(LS_MUTE, sfx.muted ? '1' : '0');
  lsSet(LS_MUSIC, music.off ? '0' : '1');
}

// Останні 10 секунд спринту й зміни дня: щосекунди удар серця, поштовх телефона, червоний час і краї екрана.
// У кар'єрі кінець дня нічим не загрожує, тому там лише прискорюється музика
let finalSecond = 0; // яку секунду вже відбито, 0 - фіналу немає
function updateFinale() {
  if (state && state.paused && !state.gameOver) return;
  const on = state && !state.isDemo && state.mode !== 'career' && !state.gameOver && state.timeLeft <= FINAL_SECONDS;
  const sec = on ? Math.ceil(state.timeLeft) : 0;
  if (sec === finalSecond) return;
  const timeUp = !sec && state.gameOver && state.timeLeft <= 0;
  finalSecond = sec;
  const pill = document.getElementById('hudTimePill'), glow = document.getElementById('finalGlow');
  pill.classList.toggle('is-final', sec > 0);
  glow.classList.toggle('is-final', sec > 0);
  if (timeUp) sfx.timeUp();
  if (!sec) return;
  sfx.heartbeat(sec);
  if (reducedMotion.matches || !pill.animate) return;
  // Росте лише сам час: уся плашка на широкому екрані перекрила б гроші
  pill.querySelector('.hud-value').animate([{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
  glow.animate([{ opacity: 1 }, { opacity: 0.3 }], { duration: 850, easing: 'ease-out' });
}
