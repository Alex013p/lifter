// =========================================================================
// 5. GAME STATE & CORE SIMULATION
// =========================================================================
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const fxCanvas = document.getElementById('fxCanvas');
const fxCtx = fxCanvas.getContext('2d');
const wrapper = document.getElementById('canvasWrapper');

let state = null;
let selectedShaftIdx = 0;
let shopTab = 'lifts';
let shopSelectedShaft = 0;
let shopPreviews = [];
let pendingInstallFx = [];
let flyingCoins = [];
const drags = new Map(); // кабіни, які зараз тягнуть: окремо для кожного пальця, бо грають і двома руками
let tutActive = false; // відкрито шпаргалку
let cameraShake = 0;
let lastTime = 0;
let incomingChallenge = null; // виклик з адреси сторінки: { mode, seed, duel }
let shaftHintTimer = 0;
let shownManualHint = false;
let lastEndSummary = null;
let hudCache = {};

let layout = { w: 800, h: 600, roofH: 48, lobbyW: 250, floorH: 64, baseH: 42, shaftWidths: [178, 178, 178], cabMax: 118 };

// Порошинки в шахтах, їх видно лише у світлі кабіни
const DUST_MOTES = Array.from({ length: 42 }, (_, i) => ({
  shaftIdx: i % NUM_SHAFTS,
  rx: 0.15 + ((i * 29) % 70) / 100,
  ry: ((i * 43) % 100) / 100,
  vy: 0.012 + (i % 4) * 0.006,
  phase: i * 1.7,
  size: 1.0 + (i % 3) * 0.55
}));

function createShaft(index, brandId, locked = false) {
  return {
    index, brandId, locked,
    y: 1.0, targetFloor: null, queue: [],
    state: 'idle',
    doorProgress: 0, doorTimer: 0,
    passengers: [],
    brokenClicks: 0, brokenClicksNeeded: 4,
    shakeTimer: 0, arrivalPulse: 0,
    fullTimer: 0, // кабіна заповнилася: скільки ще чекати, доки всі зайдуть, і тоді «дзень»
    catTimer: 0, // скільки ще видно кота, який щойно відправив цей ліфт не туди
    springOffset: 0, springVel: 0,
    travelAccum: 0,
    trail: [],
    cleanRunDir: 0, cleanRunDelivered: 0,
    totalCarried: 0,
    blackoutPaused: false
  };
}

// Відкрита шахта може бути порожньою: ліфт у неї купують окремо
function hasLift(shaft) { return !shaft.locked && Boolean(shaft.brandId); }
function getLiftTier(shaft) { return shaft.brandId ? BRAND_MAP[shaft.brandId].tier : -1; }

function createState(mode, { isDemo = false, seed = generateSeedCode(), duel = null, day = 1, careerSlot = 'main' } = {}) {
  const seedKey = `${mode}-${seed}`;
  const startsAt = (day - 1) * CAREER_DAY_DURATION;
  const maxHearts = 5;
  const eventTimeline = createEventTimeline(mode, seedKey);
  const passengerTimeline = createPassengerTimeline(isDemo ? 'demo' : mode, seedKey, t => isDemo ? null : eventTimeline.at(t));
  passengerTimeline.takeUntil(startsAt); // продовження кар'єри: попередні дні вже минули
  return {
    mode, isDemo, seed,
    duel: duel ? { ...duel, beaten: false, outlived: false } : null, // outlived - у хардкорі протримано довше за друга
    careerSlot, eventTimeline, passengerTimeline,
    mischiefPlan: mode === 'hardcore' ? getMischiefPlan(seedKey) : [], mischiefs: [], // капості хардкору: усі за порядком і ті, що вже діють
    catAt: 0, catJumps: 0, // коли кіт стрибне на пульт і котрий це раз
    complaintAt: 0, // раніше за цю мить наступної скарги не буде: люди дивляться, як міняють ліфт
    breakdownRngs: Array.from({ length: NUM_SHAFTS }, (_, i) => createMulberry32(`${seedKey}-breakdown-${i}`)),
    running: true, paused: false, gameOver: false,
    timeElapsed: startsAt,
    timeLeft: mode === 'career' ? CAREER_DAY_DURATION : mode === 'hardcore' ? Infinity : SHIFT_DURATION, // у хардкорі тримаються, доки зможуть
    day, hearts: maxHearts, maxHearts,
    card: null, cardOffer: null, shield: 0, // картка дня, три картки на вибір і невикористана страховка
    newResidents: [], // чиї картки з'явилися в альбомі за цю гру
    dayRides: { day: 0, rides: {} }, // кого з мешканців альбому довезено за цю спробу дня, див. countDayRide
    openingCount: 0, // скільки людей уже чекатимуть, коли гравець вибере картку в продовженій кар'єрі
    score: 0, coins: 0, totalEarned: 0,
    combo: 1, comboTimer: 0, maxCombo: 1,
    delivered: 0, cleanTrips: 0,
    track: { fromDay: day, marks: {} }, // як ішла зміна: найгірше за кожен відрізок часу, див. noteTrouble
    lost: 0, // null - невідомо: кар'єру почато до версії, яка рахує втрачених
    weekLost: 0, // скільки людей втрачено цього тижня кар'єри. null - тиждень почато до версії, яка рахує зірки
    dayLost: 0, // скільки людей втрачено за нинішній день кар'єри, разом із втратами до перерви
    stars: [], // зірки за пройдені тижні цієї кар'єри
    bestDay: 0, // найдальший день у трудовій книжці до цієї кар'єри: з ним порівнює звіт
    won: false, // кар'єру пройдено до кінця
    passengerIdSeq: 1,
    upgrades: { doors: 0, coffee: 0, toolkit: 0 },
    waitingByFloor: Array.from({ length: NUM_FLOORS + 1 }, () => []),
    walkers: [],
    walkingIds: new Set(),
    shafts: isDemo
      ? ['otis', 'schindler', 'kone'].map((brandId, i) => ({ ...createShaft(i, brandId), y: 5 + i }))
      : (mode === 'hardcore' ? HARDCORE.lifts : ['sovlift', null, null]).map((brandId, i) => createShaft(i, brandId, !brandId)),
    activeEvent: null,
    particles: [], popups: []
  };
}

// =========================================================================
// 5b. ШИРИНА ХОЛУ Й ШАХТ
// =========================================================================
// Відкриті шахти ділять місце порівну. Наступну зачинену видно вузькою смужкою справа, решти не видно зовсім.
const SHAFT_MARGIN = 7;
const SHAFT_SLIDE_TIME = 0.7;
let shaftSlide = null; // зсув після купівлі шахти: { from, to, t, w }

function getColumns(openCount) {
  const { w } = layout;
  const narrow = w < 560, i = openCount - 1;
  const lobbyW = narrow
    ? Math.max(108, Math.min([240, 200, 160][i], w * [0.42, 0.34, 0.30][i]))
    : Math.max(140, Math.min([400, 340, 285][i], w * [0.38, 0.36, 0.34][i]));
  const room = w - lobbyW - SHAFT_MARGIN * 2;
  const peek = openCount < NUM_SHAFTS ? (narrow ? 36 : 56) : 0;
  const shaftW = Math.min(openCount < NUM_SHAFTS ? 380 : Infinity, (room - peek) / openCount);
  return {
    lobbyW, cabMax: [150, 130, 118][i],
    // Смужка наступної шахти забирає все, що лишилося справа: на широкому екрані це глуха стіна будинку
    shaftWidths: Array.from({ length: NUM_SHAFTS }, (_, s) => s < openCount ? shaftW : s === openCount ? room - shaftW * openCount : 0)
  };
}

function getColumnEdges(c) {
  const edges = [0, c.lobbyW, c.lobbyW + SHAFT_MARGIN];
  for (const width of c.shaftWidths) edges.push(edges[edges.length - 1] + width);
  return edges;
}

// Пасажири, іскри й написи зсуваються разом із будинком
function applyColumns(columns) {
  const before = getColumnEdges(layout), after = getColumnEdges(columns);
  const move = x => {
    let i = before.length - 1;
    while (i > 0 && x < before[i]) i--;
    if (i === before.length - 1) return x - before[i] + after[i];
    return after[i] + (x - before[i]) * (after[i + 1] - after[i]) / Math.max(1, before[i + 1] - before[i]);
  };
  if (state) {
    for (const wk of state.walkers) { wk.x = move(wk.x); wk.startX = move(wk.startX); wk.targetX = move(wk.targetX); }
    for (const item of [...state.particles, ...state.popups]) item.x = move(item.x);
  }
  Object.assign(layout, columns);
}

function getTargetColumns() {
  return getColumns(state ? state.shafts.filter(s => !s.locked).length : NUM_SHAFTS);
}

// Одразу ставить шахти на місце: нова гра, меню
function placeShafts() {
  shaftSlide = null;
  applyColumns(getTargetColumns());
}

// Поле змінило розмір. Зсув не обриваємо: на телефоні сама купівля трохи міняє висоту поля
function refitShafts() {
  if (!shaftSlide) { placeShafts(); return; }
  const { from } = shaftSlide, k = layout.w / shaftSlide.w;
  shaftSlide.from = { lobbyW: from.lobbyW * k, cabMax: from.cabMax, shaftWidths: from.shaftWidths.map(width => width * k) };
  shaftSlide.to = getTargetColumns();
  shaftSlide.w = layout.w;
  updateShaftSlide(0);
}

function startShaftSlide() {
  shaftSlide = {
    from: { lobbyW: layout.lobbyW, cabMax: layout.cabMax, shaftWidths: layout.shaftWidths },
    to: getTargetColumns(), t: 0, w: layout.w
  };
}

function updateShaftSlide(dt) {
  if (!shaftSlide) return;
  const { from, to } = shaftSlide;
  shaftSlide.t = Math.min(1, shaftSlide.t + dt / SHAFT_SLIDE_TIME);
  const k = 1 - Math.pow(1 - shaftSlide.t, 3);
  const mix = (a, b) => a + (b - a) * k;
  applyColumns({
    lobbyW: mix(from.lobbyW, to.lobbyW), cabMax: mix(from.cabMax, to.cabMax),
    shaftWidths: from.shaftWidths.map((width, s) => mix(width, to.shaftWidths[s]))
  });
  if (shaftSlide.t >= 1) shaftSlide = null;
}

function getShaftW(s) { return layout.shaftWidths[s]; }
function getShaftX(s) {
  let x = layout.lobbyW + SHAFT_MARGIN;
  for (let i = 0; i < s; i++) x += layout.shaftWidths[i];
  return x;
}
// Шахта під пальцем або -1. Смужка зачиненої шахти приймає дотик аж до краю екрана
function getShaftAt(x) {
  for (let s = 0; s < NUM_SHAFTS; s++) {
    const left = getShaftX(s), width = getShaftW(s);
    if (width >= 1 && x >= left && (x < left + width || state.shafts[s].locked)) return s;
  }
  return -1;
}

// Номер клітинки на картинці «Протокол зміни» для цієї миті. Спершу множимо, потім ділимо:
// інакше через заокруглення початок дня потрапляє в останню клітинку попереднього
function getTrackCell() {
  const { mode, timeElapsed } = state, row = mode === 'career' ? CAREER_DAY_DURATION : mode === 'hardcore' ? HARDCORE.wave : 0;
  return Math.floor(row ? timeElapsed * TRACK_COLS / row : timeElapsed * TRACK_ROWS * TRACK_COLS / SHIFT_DURATION);
}
// Запам'ятовує лише найгірше, що сталося за цей відрізок. На гру не впливає
function noteTrouble(level) {
  if (state.isDemo) return;
  const { marks } = state.track, i = getTrackCell();
  marks[i] = Math.max(marks[i] || 0, level);
}

const SLAB_H = 7; // товщина перекриття між поверхами
const TILE_GAP = 2, TILE_TOP = 7; // над портретом лишається місце для корони чи позначки
// Де стоять портрети на поверсі. Перший у черзі біля шахти. Коли тісно, черга займає весь хол, а табличка поверху меншає
function getQueueTiles(count) {
  const corridorH = layout.floorH - SLAB_H, side = corridorH < 34; // телефон боком: номер праворуч від обличчя
  const maxW = side ? 38 : Math.min(38, Math.round(corridorH * 0.62)), roomy = layout.lobbyW - 32;
  const fit = room => Math.floor((room + TILE_GAP) / Math.max(1, count)) - TILE_GAP;
  const tight = fit(roomy) < Math.min(maxW, 22), w = Math.min(maxW, fit(tight ? layout.lobbyW : roomy));
  const h = side ? corridorH - 3 : Math.min(corridorH - TILE_TOP - 2, 62);
  return { w, h, side, tight, top: corridorH - h - 2, x: i => Math.round(layout.lobbyW + 1 - w - i * (w + TILE_GAP)) };
}

function getScoreMult(combo) {
  return 1 + (combo - 1) * 0.25;
}

// У хардкорі магазин зачинено: ні чайових, ні купівель
function hasShop() { return state.mode !== 'hardcore'; }

function getShaftWeight(shaft) {
  let w = 0;
  for (const p of shaft.passengers) w += ARCHETYPES[p.arch].weight;
  return w;
}

function getCurrentPhase() {
  if (!state) return getPhaseAt('shift', 0);
  return getPhaseAt(state.isDemo ? 'demo' : state.mode, state.timeElapsed);
}

// Рядок під часом: подія з відліком, ціль виклику або нова пора зміни, яка показується кілька секунд і зникає.
// Множників і бонусів тут немає: вони спливають у будинку, там, де сталися
let infoStripKey = ''; // що вже показано: під час події рядок оновлюють щокадру, а змінюється він раз на секунду
function updateInfoStrip() {
  const show = (kind, title, { sub = '', icon = '', color = '', right = '' } = {}) => {
    const key = [kind, title, sub, icon, color, right].join('|');
    if (key === infoStripKey) return;
    infoStripKey = key;
    const news = document.getElementById('infoStripNews'), titleEl = document.getElementById('infoStripTitle');
    const fresh = news.dataset.kind !== kind || (kind === 'phase' && titleEl.textContent !== title);
    news.dataset.kind = kind;
    news.style.color = color;
    document.getElementById('infoStripIcon').innerHTML = icon;
    titleEl.textContent = title;
    document.getElementById('infoStripSub').textContent = sub;
    document.getElementById('infoStripRight').innerHTML = right;
    if (fresh) { news.style.animation = 'none'; void news.offsetWidth; news.style.animation = ''; } // показати ще раз
  };
  if (!state || state.isDemo) { show('phase', ''); return; }
  const ev = state.activeEvent, d = state.duel, news = state.mode === 'hardcore' && !state.gameOver ? getHardcoreNews() : null;
  if (news) {
    show('event', news.title, news);
  } else if (ev) {
    show('event', ev.title, { sub: state.mode === 'career' ? '' : ev.sub, // у кар'єрі праворуч серця, місця на підпис немає
      icon: SVG_ICONS[ev.iconKey] || '', color: ev.color, right: `${Math.ceil(ev.timeLeft)} с` });
  } else if (d && !d.beaten) {
    const pct = Math.min(100, Math.round((state.score / Math.max(1, d.score)) * 100));
    show('duel', `Ціль ${formatNum(d.score)}: ${d.nick}`, { right: `<span class="duel-bar"><span style="width:${pct}%"></span></span>` });
  } else show('phase', getCurrentPhase().name);
}

function checkDuelBeaten() {
  if (!state || !state.duel || state.duel.beaten) return;
  if (state.score > state.duel.score) {
    state.duel.beaten = true;
    sfx.fanfare('duel');
    sfx.vibrate([30, 40, 60]);
    spawnSparks(layout.w * 0.5, layout.h * 0.35, 34, AMBER);
    showToast(`Рекорд побито! ${state.duel.nick}: ${formatNum(state.duel.score)}`);
    updateInfoStrip();
  }
}

function startOsbbEvent(ev) {
  let genShaftIdx = 0;
  if (ev.id === 'blackout') {
    let bestTier = -1;
    for (const s of state.shafts) {
      if (hasLift(s)) {
        const t = getLiftTier(s);
        if (t > bestTier) { bestTier = t; genShaftIdx = s.index; }
      }
    }
    for (const s of state.shafts) {
      s.blackoutPaused = !s.locked && s.index !== genShaftIdx;
    }
    selectedShaftIdx = genShaftIdx;
  }
  state.activeEvent = { ...ev, timeLeft: ev.endsAt - state.timeElapsed, genShaftIdx };
  sfx.eventChime(ev.id);
  if (ev.bonus) addBonusPopup(layout.w / 2, floorToY(5), ev.bonus);
  updateInfoStrip();
}

function clearActiveEvent() {
  if (!state.activeEvent) return;
  for (const s of state.shafts) s.blackoutPaused = false;
  state.activeEvent = null;
  updateInfoStrip();
}

// Події йдуть за розкладом зміни, а не за таймером, тому однакові для всіх гравців
function syncOsbbEvent() {
  const due = state.eventTimeline.at(state.timeElapsed);
  if (state.activeEvent && (!due || due.startsAt !== state.activeEvent.startsAt)) clearActiveEvent();
  if (due && !state.activeEvent) startOsbbEvent(due);
  if (state.activeEvent) {
    state.activeEvent.timeLeft = state.activeEvent.endsAt - state.timeElapsed;
    updateInfoStrip();
  }
}

function spawnPassenger(spec) {
  const waiting = state.waitingByFloor[spec.fromFloor];
  const { rare } = ARCHETYPES[spec.arch];
  if (waiting.length >= 6 && !rare) return; // рідкісний сусід приїздить раз на кілька днів, тому місце йому знайдеться завжди
  // У пізній кар'єрі й у хардкорі мешканці що далі, то нетерплячіші
  const calm = state.mode === 'career' ? getCareerDifficulty(state.day).patience : state.mode === 'hardcore' ? getHardcorePatience() : 1;
  const maxPatience = ARCHETYPES[spec.arch].patience * calm * (1 + state.upgrades.coffee * UPGRADE_FX.coffeePatience) * getCardFx('patience');

  const p = {
    id: state.passengerIdSeq++,
    arch: spec.arch, isVip: spec.arch === 'vip', fromFloor: spec.fromFloor, toFloor: spec.toFloor,
    patience: maxPatience, maxPatience,
    bobPhase: spec.bobPhase,
    warnedRed: false
  };
  waiting.push(p);
  if (rare) announceRareGuest(p);

  if (p.fromFloor === 1) {
    // Іде туди, де з'явиться його портрет. Час ходи від розміру портрета не залежить
    const tile = getQueueTiles(waiting.length), targetX = Math.max(15, tile.x(waiting.length - 1) + tile.w / 2);
    const walkTime = Math.max(1, layout.lobbyW - 36 - (waiting.length - 1) * 22) / 165;
    state.walkingIds.add(p.id);
    state.walkers.push({
      passenger: p, floor: 1, x: 14, startX: 14, targetX,
      dir: 1, speed: (targetX - 14) / walkTime, walkPhase: 0, isBoarding: false
    });
  }
}

function spawnOpeningPassengers(count) {
  for (const spec of state.passengerTimeline.opening(count, state.timeElapsed)) spawnPassenger(spec);
}

// shaftIdx - напис тримається над цією шахтою, навіть коли вона зсувається
function addPopup(x, y, text, color = GOOD, shaftIdx = null) {
  if (state.isDemo) return;
  state.popups.push({ x, y, text, color, shaftIdx, life: 1.25, maxLife: 1.25 });
}
// Множник: більший за решту, блимає й живе трохи довше
function addBonusPopup(x, y, text, color = AMBER, life = 1.6) {
  if (state.isDemo) return;
  state.popups.push({ x, y, text, color, shaftIdx: null, bonus: true, life, maxLife: life });
}
// Кілька написів один над одним, перший найнижче. Під дахом стос опускається, щоб жоден напис не вилетів за край
const POPUP_RISE = 28; // пікселів за секунду
function addPopupStack(x, y, items) {
  const lines = items.map((item, i) => ({ ...item, up: items.slice(0, i).reduce((sum, it) => sum + (it.bonus ? 26 : 23), 0) + (i && item.bonus ? 4 : 0) }));
  const last = lines[lines.length - 1], bottom = Math.max(y, 14 + last.up + POPUP_RISE * 1.6);
  for (const { text, color, bonus, up } of lines) (bonus ? addBonusPopup : addPopup)(x, bottom - up, text, color);
}

function spawnSparks(x, y, count = 12, color = AMBER) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 45 + Math.random() * 130;
    state.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 35,
      life: 0.35 + Math.random() * 0.4, maxLife: 0.75,
      color, size: 1.8 + Math.random() * 2.5, smoke: false
    });
  }
}

function spawnSmoke(x, y) {
  state.particles.push({
    x: x + (Math.random() - 0.5) * 18, y: y - 10,
    vx: (Math.random() - 0.5) * 14, vy: -24 - Math.random() * 20,
    life: 0.7 + Math.random() * 0.45, maxLife: 1.15,
    color: 'rgba(148,163,184,0.52)', size: 5 + Math.random() * 5, smoke: true
  });
}

function launchFlyingCoins(canvasX, canvasY, amount) {
  if (state.isDemo || amount <= 0) return;
  const cRect = canvas.getBoundingClientRect();
  const balRect = document.getElementById('hudCashPill').getBoundingClientRect();
  const sx = cRect.left + canvasX, sy = cRect.top + canvasY;
  const ex = balRect.left + balRect.width * 0.5, ey = balRect.top + balRect.height * 0.5;
  const count = Math.min(7, Math.max(2, Math.ceil(amount / 16)));
  for (let i = 0; i < count; i++) {
    flyingCoins.push({
      sx, sy,
      cx: (sx + ex) * 0.5 + (Math.random() - 0.5) * 130,
      cy: Math.min(sy, ey) - 65 - Math.random() * 65,
      ex, ey, t: -i * 0.055, dur: 0.56 + Math.random() * 0.14, spin: Math.random() * 6
    });
  }
}

function popCashPill() {
  const el = document.getElementById('hudCashPill');
  el.classList.remove('cash-pop');
  void el.offsetWidth;
  el.classList.add('cash-pop');
  sfx.coinClink();
}
