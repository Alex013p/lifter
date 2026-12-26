// =========================================================================
// 3b. МУЗИКА Й ФІНАЛ ЗМІНИ
// =========================================================================
// Легка «ліфтова» музика: три мелодії по 32 такти, тому за спринт майже нічого не повторюється.
// Гра складає її сама, нота за нотою, тому може плавно прискорювати, не міняючи висоти.
// Ноти ставимо трохи наперед за годинником звуку, щоб ритм не залежав від частоти кадрів.
const MUSIC_LEVEL = 0.85;       // загальна гучність музики
const MUSIC_AHEAD = 0.15;       // на скільки секунд наперед ставимо ноти
const MENU_BPM = 88;
const MENU_HEAT = 0.2;          // скільки інструментів у меню, як heat у playStep: бас, акорди, наспів і щіточки
const MENU_AHEAD = 0.5;         // у меню гра ще складає звуки ліфтів, і кадри затримуються. Із цим запасом мелодія не спотикається
const FINAL_SECONDS = 10;       // останні секунди спринту: пульс і біг угору
const FINAL_RATE = 8;           // нот на секунду у фіналі, перша з кожних восьми збігається з ударом пульсу
const MUSIC_BPM = { shift: [96, 148], hardcore: [108, 164], career: [96, 124] }; // темп на початку й наприкінці зміни або дня
const HARDCORE_HEAT_TIME = 150; // у хардкорі кінця не видно: музика розганяється стільки секунд і далі не сповільнюється

const MUSIC_NOTES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function noteHz(name) { return 440 * Math.pow(2, (MUSIC_NOTES[name[0]] - 9) / 12 + Number(name[1]) - 4); }
const parseNotes = text => text.split(' ').map(n => (n === '.' ? 0 : noteHz(n)));
const parseSong = s => ({ ...s, chords: s.chords.map(parseNotes), tune: s.tune.flatMap(parseNotes) });

// Усе в до мажорі без дієзів, щоб музика не сперечалася з дзвінками й шурхотом ліфтів.
// chords - 16 тактів: бас (основа й п'ятий ступінь) та акорд. tune - наспів, вісім восьмих на такт, крапка - пауза.
// comp - де вдаряє акорд у парі тактів, compLen - скільки тягнеться. bass - [доля, 0 основа або 1 п'ятий ступінь, довжина].
// lead - хто веде наспів у першій і в останній частині, swing - наскільки запізнюється кожна друга восьма.
const MUSIC_SONGS = [
  { // Босанова
    lead: ['bell', 'flute'], swing: 0, comp: [0, 3, 6, 10, 13], compLen: 2.4,
    bass: [[0, 0, 3.2], [3, 1, 1.1], [4, 1, 3.2], [7, 0, 1.1]], brush: [1, 3, 5, 7], conga: [2, 5, 6],
    chords: [
      'C3 G3 E4 A4 D5', 'A2 E3 E4 G4 C5', 'D3 A3 F4 A4 C5', 'G2 D3 D4 A4 B4',
      'E3 B3 D4 G4 B4', 'A2 E3 E4 G4 C5', 'D3 A3 F4 A4 C5', 'G2 D3 D4 G4 B4',
      'F3 C4 E4 A4 C5', 'E3 B3 D4 G4 B4', 'D3 A3 F4 A4 C5', 'C3 G3 E4 G4 D5',
      'F3 C4 E4 A4 C5', 'E3 B3 D4 G4 B4', 'D3 A3 E4 F4 C5', 'G2 D3 D4 A4 B4'
    ],
    tune: [
      'E5 . . G5 . . A5 .', 'G5 . E5 . . . . .', 'D5 . . E5 . . G5 .', 'E5 . D5 . . . . .',
      'E5 . . G5 . . B5 .', 'A5 . G5 . . E5 . .', 'D5 . E5 . G5 . A5 .', 'G5 . . . . . . .',
      'A5 . . A5 . G5 . A5', 'G5 . . E5 . . . .', 'D5 . . D5 . E5 . G5', 'E5 . . C5 . . . .',
      'C6 . . A5 . G5 . A5', 'G5 . . E5 . D5 . E5', 'D5 . E5 . G5 . A5 .', 'G5 . . . D5 . G5 .'
    ]
  },
  { // Вечірня, неквапна, з гойданням
    lead: ['flute', 'bell'], swing: 0.16, comp: [0, 3, 8, 11], compLen: 3.6,
    bass: [[0, 0, 4], [5, 1, 1.4], [7, 0, 0.9]], brush: [2, 6], conga: [4, 7],
    chords: [
      'A2 E3 E4 G4 C5', 'F2 C3 E4 A4 C5', 'C3 G3 E4 G4 D5', 'G2 D3 D4 G4 B4',
      'A2 E3 E4 G4 C5', 'F2 C3 E4 A4 C5', 'D3 A3 F4 A4 C5', 'G2 D3 D4 A4 B4',
      'D3 A3 F4 A4 C5', 'E3 B3 D4 G4 B4', 'F2 C3 F4 A4 C5', 'G2 D3 D4 G4 B4',
      'D3 A3 F4 A4 C5', 'E3 B3 D4 G4 B4', 'A2 E3 E4 G4 C5', 'G2 D3 D4 A4 B4'
    ],
    tune: [
      'E5 . . . G5 . E5 .', 'C5 . . . . . D5 .', 'E5 . . G5 . . E5 .', 'D5 . . . . . . .',
      'E5 . . . G5 . A5 .', 'C6 . . A5 . . G5 .', 'A5 . G5 . E5 . D5 .', 'G5 . . . . . . .',
      'A5 . . . F5 . . .', 'G5 . . . E5 . . .', 'A5 . G5 . A5 . C6 .', 'B5 . . . G5 . . .',
      'A5 . . . F5 . A5 .', 'G5 . . E5 . . D5 .', 'C5 . D5 . E5 . G5 .', 'D5 . . . . . . .'
    ]
  },
  { // Прогулянка: бас крокує, акорди підстрибують
    lead: ['wood', 'wood'], swing: 0.1, comp: [2, 6, 10, 14], compLen: 0.9,
    bass: [[0, 0, 1.5], [2, 1, 1.5], [4, 0, 1.5], [6, 1, 1.5]], brush: [2, 6], conga: [3, 7],
    chords: [
      'C3 G3 E4 G4 C5', 'A2 E3 E4 A4 C5', 'F2 C3 F4 A4 C5', 'G2 D3 D4 G4 B4',
      'C3 G3 E4 G4 C5', 'E3 B3 E4 G4 B4', 'F2 C3 F4 A4 C5', 'G2 D3 D4 G4 B4',
      'A2 E3 E4 A4 C5', 'E3 B3 E4 G4 B4', 'F2 C3 F4 A4 C5', 'C3 G3 E4 G4 C5',
      'D3 A3 F4 A4 D5', 'E3 B3 E4 G4 B4', 'F2 C3 F4 A4 C5', 'G2 D3 D4 G4 B4'
    ],
    tune: [
      'G5 . A5 G5 . E5 . .', 'C5 . . E5 . . . .', 'A5 . C6 A5 . F5 . .', 'G5 . . D5 . . . .',
      'G5 . A5 G5 . C6 . .', 'B5 . . G5 . . E5 .', 'A5 . G5 F5 . C5 . .', 'D5 . . . . . G5 .',
      'E5 E5 . E5 . . G5 .', 'B4 . . E5 . . . .', 'C5 C5 . C5 . . D5 .', 'E5 . . . . . . .',
      'F5 . A5 . . F5 . .', 'G5 . B5 . . G5 . .', 'A5 . C6 . . A5 . .', 'G5 . . . D5 . . .'
    ]
  }
].map(parseSong);
// Мелодія меню й екрана з нікнеймом. Наспів виростає з «дінь-дон», яким ліфт кличе на поверсі
const MENU_SONG = parseSong({
  lead: ['bell', 'flute'], swing: 0.08, comp: [0, 6, 10], compLen: 4,
  bass: [[0, 0, 3.6], [4, 1, 3]], brush: [2, 6], conga: [],
  chords: [
    'C3 G3 E4 G4 D5', 'E3 B3 D4 G4 B4', 'F3 C4 E4 A4 C5', 'G2 D3 D4 G4 B4',
    'A2 E3 E4 G4 C5', 'E3 B3 D4 G4 B4', 'D3 A3 F4 A4 C5', 'G2 D3 D4 G4 B4',
    'F3 C4 E4 A4 C5', 'G2 D3 D4 G4 B4', 'E3 B3 D4 G4 B4', 'A2 E3 E4 G4 C5',
    'D3 A3 F4 A4 C5', 'G2 D3 D4 G4 B4', 'C3 G3 E4 G4 C5', 'G2 D3 D4 A4 B4'
  ],
  tune: [
    'G5 . E5 . . . . .', 'G5 . D5 . . . E5 .', 'A5 . E5 . . . C5 .', 'B4 . . D5 . . . .',
    'C6 . G5 . . . E5 .', 'B5 . G5 . . . D5 .', 'A5 . F5 . . . E5 .', 'D5 . . . . . . .',
    'A5 . . G5 A5 . C6 .', 'B5 . . A5 G5 . . .', 'G5 . . E5 G5 . B5 .', 'A5 . . G5 E5 . . .',
    'F5 . . E5 F5 . A5 .', 'G5 . . F5 D5 . . .', 'E5 . G5 . E5 . . .', 'D5 . . . . . . .'
  ]
});
// Частини мелодії по 8 тактів: [яка половина, чи є наспів]. У третій наспів відпочиває, лише акорди розсипаються
const MUSIC_FORM = [[0, 1], [1, 1], [0, 0], [1, 1]];
const SONG_STEPS = MUSIC_FORM.length * 64;

// Фінал: на кожну секунду свій акорд, щоразу вище. Останній просить розв'язки, вона звучить на сигналі кінця
const FINAL_CHORDS = [
  'A2 A3 C4 E4 A4', 'A2 A3 C4 E4 A4', 'F2 A3 C4 F4 A4', 'F2 A3 C4 F4 A4', 'C3 C4 E4 G4 C5',
  'C3 C4 E4 G4 C5', 'D3 D4 F4 A4 D5', 'D3 D4 F4 A4 D5', 'G2 D4 G4 B4 D5', 'G2 G4 B4 D5 G5'
].map(parseNotes);
const FINAL_RUN = [0, 1, 2, 3, 2, 1, 2, 3];

const clamp01 = v => Math.min(1, Math.max(0, v));

class MusicBox {
  constructor() {
    this.off = lsGet(LS_MUSIC, '1') === '0';
    this.game = null;     // для якої гри грає: нова гра починає мелодію спочатку
    this.day = 0;
    this.scene = null;    // що грає: 'game' - музика зміни, 'menu' - мелодія меню, null - тиша
    this.step = 0;        // номер восьмої. Кожні SONG_STEPS - наступна мелодія
    this.intro = 0;       // з якої восьмої починається наспів
    this.finalNote = -1;  // остання зіграна нота фіналу
    this.nextAt = 0;      // коли прозвучить наступна нота за годинником звуку
  }
  setup() {
    const { ctx } = sfx, soft = ctx.createBiquadFilter();
    // Без різкого верху: музика стоїть позаду, а не біля самого вуха
    soft.type = 'lowpass';
    soft.frequency.value = 3400;
    soft.Q.value = 0.5;
    this.soft = soft;
    soft.connect(sfx.bed);
    const echo = ctx.createGain();
    echo.gain.value = 0.14;
    soft.connect(echo);
    echo.connect(sfx.echo);
    this.brushTone = ctx.createBiquadFilter();
    this.brushTone.type = 'bandpass';
    this.brushTone.frequency.value = 2600;
    this.brushTone.Q.value = 0.6;
  }
  get playing() { return this.scene !== null; }
  // Що має звучати цієї миті. На паузі, у магазині, у звіті, під трейлер і в згорнутій грі тихо
  pickScene() {
    if (this.off || sfx.muted || sfx.ctx.state !== 'running') return null;
    return isGameLive() ? 'game' : isMenuLive() ? 'menu' : null;
  }
  // У кожного вмикання свій регулятор: старий стихає разом із нотами, які вже поставлено наперед, тому дві музики не накладаються
  setScene(scene) {
    const { ctx } = sfx;
    if (this.bus) { this.bus.gain.cancelScheduledValues(ctx.currentTime); this.bus.gain.setTargetAtTime(0, ctx.currentTime, 0.05); }
    this.scene = scene;
    if (!scene) return;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.gain.setTargetAtTime(MUSIC_LEVEL, ctx.currentTime, scene === 'menu' ? 0.5 : 0.03); // мелодія меню випливає з тиші
    this.bus.connect(this.soft);
    this.brushTone.disconnect();
    this.brushTone.connect(this.bus);
    this.nextAt = ctx.currentTime + 0.06;
  }
  // Щокадру
  update() {
    const { ctx } = sfx;
    if (!ctx || !sfx.master) return;
    const scene = this.pickScene();
    if (scene && !this.soft) this.setup();
    if (scene !== this.scene) this.setScene(scene);
    if (!scene) return;
    if (scene === 'menu') { this.scheduleMenu(ctx.currentTime); return; }
    // Нова гра й новий день починають свою мелодію. Яка перша, вирішує код зміни, далі вони йдуть по черзі
    if (this.game !== state || this.day !== state.day) {
      this.game = state;
      this.day = state.day;
      this.step = ((hashSeedStr(state.seed) + state.day) % MUSIC_SONGS.length) * SONG_STEPS;
      this.intro = this.step + 32; // перші чотири такти - вступ
    }
    this.schedule(ctx.currentTime);
  }
  // Повернувся з гри - мелодія меню з початку, закрив трейлер - із того самого місця
  scheduleMenu(now) {
    if (this.game !== state) { this.game = state; this.step = 0; this.intro = 0; }
    if (this.nextAt < now) this.nextAt = now + 0.02;
    for (const eighth = 30 / MENU_BPM; this.nextAt < now + MENU_AHEAD; this.nextAt += eighth) this.playStep(this.step++, this.nextAt, eighth, MENU_HEAT, MENU_SONG);
  }
  schedule(now) {
    if (this.nextAt < now) this.nextAt = now + 0.02; // телефон пригальмував: пропущене не наздоганяємо
    const total = state.mode === 'career' ? CAREER_DAY_DURATION : SHIFT_DURATION, isHardcore = state.mode === 'hardcore';
    const [slow, fast] = MUSIC_BPM[state.mode];
    while (this.nextAt < now + MUSIC_AHEAD) {
      const left = state.timeLeft - (this.nextAt - now); // скільки часу зміни лишиться, коли нота прозвучить
      const heat = clamp01(isHardcore ? state.timeElapsed / HARDCORE_HEAT_TIME : 1 - left / total);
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
  // Що ближче до кінця, то більше інструментів: спершу бас і акорди, далі наспів, щіточки, барабанчики
  playStep(step, at, eighth, heat, song = MUSIC_SONGS[Math.floor(step / SONG_STEPS) % MUSIC_SONGS.length]) {
    const part = Math.floor(step / 64) % MUSIC_FORM.length, [half, sings] = MUSIC_FORM[part];
    const beat = step % 8, place = half * 64 + step % 64, power = 0.85 + 0.35 * heat;
    const [root, fifth, ...chord] = song.chords[place >> 3];
    if (beat % 2) at += eighth * song.swing;
    at += Math.random() * 0.006; // жива рука не влучає рівно в долю

    for (const [on, which, len] of song.bass) if (on === beat) this.note(at, which ? fifth : root, eighth * len, (on ? 0.05 : 0.07) * power, 'bass');
    if (song.comp.includes(step % 16)) chord.forEach((hz, i) => this.note(at + i * 0.012, hz, eighth * song.compLen, 0.027 * power, 'pluck', -0.25));
    const tune = song.tune[place];
    if (sings && tune && step >= this.intro) {
      const lead = song.lead[part ? 1 : 0], loud = beat === 0 ? 1 : 0.86;
      this.note(at, tune, lead === 'flute' ? eighth * 2.6 : 0.6, 0.054 * power * loud, lead, 0.2);
    }
    if (!sings && beat % 3 === 1) this.note(at, chord[(step + beat) % 3], 0.7, 0.032 * power, 'bell', 0.25);
    if (heat > 0.12 && song.brush.includes(beat)) this.brush(at, (beat % 4 === 2 ? 0.05 : 0.03) * power, 0.07);
    if (heat > 0.35 && beat % 4 === 0) this.knock(at, 0.08 * power, 210, 70);
    if (heat > 0.55 && song.conga.includes(beat)) this.knock(at, 0.045 * power, beat % 2 ? 392 : 294, beat % 2 ? 349 : 262);
  }
  playFinal(k, at) {
    const sec = Math.floor(k / FINAL_RATE), pos = k % FINAL_RATE, [root, ...chord] = FINAL_CHORDS[sec], power = 0.95 + 0.08 * sec;
    this.note(at, chord[FINAL_RUN[pos]], 0.24, 0.055 * power, 'pluck', pos % 2 ? 0.25 : -0.25);
    if (pos % 2 === 0) this.note(at, root * (pos % 4 ? 2 : 1), 0.2, 0.075 * power, 'bass');
    if (pos === 0) this.note(at, chord[3] * 2, 0.8, 0.03 * power, 'bell', 0.2);
    if (pos % 4 === 2) this.brush(at, 0.05 * power, 0.06);
  }
  note(at, hz, dur, vol, wave, pan = 0) {
    const { ctx } = sfx, osc = ctx.createOscillator(), attack = wave === 'flute' ? 0.03 : 0.006, g = sfx.shape(at, dur, vol, attack);
    osc.setPeriodicWave(sfx.waves[wave]);
    osc.frequency.setValueAtTime(hz, at);
    osc.connect(g);
    sfx.pan(g, pan).connect(this.bus);
    osc.start(at);
    osc.stop(at + attack + dur + 0.02);
  }
  brush(at, vol, dur) {
    const { ctx } = sfx, src = ctx.createBufferSource(), g = sfx.shape(at, dur, vol, 0.012);
    src.buffer = sfx.noise;
    src.connect(g);
    g.connect(this.brushTone);
    src.start(at, Math.random() * 0.4);
    src.stop(at + dur + 0.03);
  }
  knock(at, vol, from, to) {
    const { ctx } = sfx, osc = ctx.createOscillator(), g = sfx.shape(at, 0.11, vol);
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + 0.09);
    osc.connect(g);
    g.connect(this.bus);
    osc.start(at);
    osc.stop(at + 0.14);
  }
}
const music = new MusicBox();

// Кнопка звуку, та сама в меню й на паузі, ходить по колу: звук є - без музики - без звуку
function cycleSound() {
  if (sfx.muted) { sfx.setMuted(false); music.off = false; }
  else if (!music.off) music.off = true;
  else sfx.setMuted(true);
  lsSet(LS_MUTE, sfx.muted ? '1' : '0');
  lsSet(LS_MUSIC, music.off ? '0' : '1');
}

// Останні 10 секунд спринту й зміни дня: щосекунди удар серця, поштовх телефона, червоний час і краї екрана.
// Те саме в хардкорі, коли наступна скарга закінчить гру, скільки б гравець так не протримався.
// У кар'єрі кінець дня нічим не загрожує, тому там лише прискорюється музика
let finalSecond = 0; // яку секунду вже відбито, 0 - фіналу немає
function updateFinale() {
  if (state && state.paused && !state.gameOver) return;
  const isLive = state && !state.isDemo && !state.gameOver, isLast = isLive && isLastChance();
  const sec = isLast ? Math.floor(state.timeElapsed) : isLive && state.mode !== 'career' && state.timeLeft <= FINAL_SECONDS ? Math.ceil(state.timeLeft) : 0;
  if (sec === finalSecond) return;
  const timeUp = !sec && state.gameOver && state.timeLeft <= 0;
  finalSecond = sec;
  const pill = document.getElementById('hudTimePill'), glow = document.getElementById('finalGlow');
  pill.classList.toggle('is-final', sec > 0);
  glow.classList.toggle('is-final', sec > 0);
  if (timeUp) sfx.timeUp();
  if (!sec) return;
  sfx.heartbeat(isLast ? 4 : sec);
  if (reducedMotion.matches || !pill.animate) return;
  // Росте лише сам час: уся плашка на широкому екрані перекрила б гроші
  pill.querySelector('.hud-value').animate([{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
  glow.animate([{ opacity: 1 }, { opacity: 0.3 }], { duration: 850, easing: 'ease-out' });
}
