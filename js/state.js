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
let dragState = { active: false, dragging: false, shaftIdx: -1, startX: 0, startY: 0, targetFloor: null };
let tutActive = false; // відкрито шпаргалку
let cameraShake = 0;
let lastTime = 0;
let incomingChallenge = null; // виклик з адреси сторінки: { mode, seed, duel }
let shaftHintTimer = 0;
let shownManualHint = false;
let lastEndSummary = null;
let hudCache = {};

let layout = { w: 800, h: 600, roofH: 48, lobbyW: 250, shaftW: 160, floorH: 64, baseH: 42 };

const SKYLINE = Array.from({ length: 18 }, (_, i) => ({
  xFrac: i / 18,
  wFrac: 0.045 + (i % 3) * 0.018,
  h: 22 + ((i * 37) % 38),
  winSeed: i * 13
}));

// Floating dust motes inside shafts, revealed by cabin volumetric lights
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
    springOffset: 0, springVel: 0,
    travelAccum: 0, sheaveAngle: 0,
    trail: [],
    cleanRunDir: 0, cleanRunDelivered: 0,
    totalCarried: 0,
    blackoutPaused: false
  };
}

function createState(mode, { isDemo = false, seed = generateSeedCode(), duel = null, day = 1, careerSlot = 'main' } = {}) {
  const seedKey = `${mode}-${seed}`;
  const startsAt = (day - 1) * CAREER_DAY_DURATION;
  const eventTimeline = createEventTimeline(mode, seedKey);
  const passengerTimeline = createPassengerTimeline(isDemo ? 'demo' : mode, seedKey, t => isDemo ? null : eventTimeline.at(t));
  passengerTimeline.takeUntil(startsAt); // продовження кар'єри: попередні дні вже минули
  return {
    mode, isDemo, seed,
    duel: duel ? { ...duel, beaten: false } : null,
    careerSlot, eventTimeline, passengerTimeline,
    breakdownRngs: Array.from({ length: NUM_SHAFTS }, (_, i) => createMulberry32(`${seedKey}-breakdown-${i}`)),
    running: true, paused: false, gameOver: false,
    timeElapsed: startsAt,
    timeLeft: mode === 'career' ? CAREER_DAY_DURATION : SHIFT_DURATION,
    day, hearts: 5, maxHearts: 5,
    card: null, cardOffer: null, shield: 0, // картка дня, три картки на вибір і невикористана страховка
    openingCount: 0, // скільки людей уже чекатимуть, коли гравець вибере картку в продовженій кар'єрі
    score: 0, coins: 0, totalEarned: 0,
    combo: 1, comboTimer: 0, maxCombo: 1,
    delivered: 0, cleanTrips: 0,
    lost: 0, // null - невідомо: кар'єру почато до версії, яка рахує втрачених
    passengerIdSeq: 1,
    upgrades: { doors: 0, coffee: 0, toolkit: 0 },
    waitingByFloor: Array.from({ length: NUM_FLOORS + 1 }, () => []),
    walkers: [],
    walkingIds: new Set(),
    shafts: isDemo
      ? [createShaft(0, 'otis', false), createShaft(1, 'schindler', false), createShaft(2, 'kone', false)]
      : [createShaft(0, 'sovlift', false), createShaft(1, 'sovlift', false), createShaft(2, null, true)],
    activeEvent: null,
    particles: [], popups: []
  };
}

function getScoreMult(combo) {
  return 1 + (combo - 1) * 0.25;
}

function getShaftWeight(shaft) {
  let w = 0;
  for (const p of shaft.passengers) w += ARCHETYPES[p.arch].weight;
  return w;
}

function getCurrentPhase() {
  if (!state) return getPhaseAt('shift', 0);
  return getPhaseAt(state.isDemo ? 'demo' : state.mode, state.timeElapsed);
}

function updateInfoStrip() {
  const inner = document.getElementById('infoStripInner');
  const iconEl = document.getElementById('infoStripIcon');
  const titleEl = document.getElementById('infoStripTitle');
  const subEl = document.getElementById('infoStripSub');
  const rightEl = document.getElementById('infoStripRight');
  if (!state || state.isDemo) {
    inner.style.borderColor = 'rgba(255,255,255,0.10)';
    iconEl.innerHTML = '';
    titleEl.textContent = 'Година пік';
    titleEl.style.color = '#94a3b8';
    subEl.textContent = 'Тисніть у потрібну шахту або тягніть кабіну';
    rightEl.innerHTML = '';
    return;
  }

  if (state.activeEvent) {
    const ev = state.activeEvent;
    inner.style.borderColor = ev.color;
    iconEl.innerHTML = SVG_ICONS[ev.iconKey] || '';
    iconEl.style.color = ev.color;
    titleEl.textContent = ev.title;
    titleEl.style.color = ev.color;
    subEl.textContent = ev.sub;
    rightEl.innerHTML = `<span class="font-mono-led font-extrabold text-[11px] px-1.5 py-0.5 rounded-md bg-slate-950/75" style="color:${ev.color}">${Math.ceil(ev.timeLeft)}с</span>`;
    return;
  }

  if (state.duel) {
    const d = state.duel;
    const pct = Math.min(100, Math.round((state.score / Math.max(1, d.score)) * 100));
    inner.style.borderColor = d.beaten ? '#34d399' : '#f59e0b';
    iconEl.innerHTML = '';
    if (d.beaten) {
      titleEl.textContent = 'РЕКОРД ПОБИТО!';
      titleEl.style.color = '#34d399';
      subEl.textContent = `${d.nick}: ${d.score}`;
      rightEl.innerHTML = `<span class="font-extrabold text-[10px] text-emerald-300">${getDayCardLabel() || '100%'}</span>`;
    } else {
      titleEl.textContent = `Ціль ${d.nick}: ${d.score}`;
      titleEl.style.color = '#fbbf24';
      subEl.textContent = getCurrentPhase().name;
      // Підпис картки дня стоїть над смужкою: поруч із ціллю на телефоні для нього немає місця
      const card = getDayCardLabel();
      rightEl.innerHTML = `
        <div class="w-16 sm:w-24">
        ${card ? `<div id="duelCardLabel" class="text-[10px] leading-none font-semibold text-slate-300 text-center whitespace-nowrap mb-0.5">${card}</div>` : ''}
        <div class="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden">
          <div class="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-200" style="width:${pct}%"></div>
        </div>
        </div>
      `;
    }
    return;
  }

  const ph = getCurrentPhase();
  inner.style.borderColor = 'rgba(255,255,255,0.10)';
  iconEl.innerHTML = '';
  titleEl.textContent = ph.name;
  titleEl.style.color = '#e2e8f0';
  subEl.textContent = state.mode !== 'career' ? (state.dailyDay ? 'Зміна дня' : '')
    : getDayCardLabel() || (getLateDays(state.day) > 0 ? 'Знос росте' : `День ${state.day}`);
  rightEl.innerHTML = '';
}

function checkDuelBeaten() {
  if (!state || !state.duel || state.duel.beaten) return;
  if (state.score > state.duel.score) {
    state.duel.beaten = true;
    sfx.fanfare();
    sfx.vibrate([30, 40, 60]);
    spawnSparks(layout.w * 0.5, layout.h * 0.35, 34, '#fde047');
    showToast(`РЕКОРД ${state.duel.nick} (${state.duel.score}) ПОБИТО!`);
    updateInfoStrip();
  }
}

function startOsbbEvent(ev) {
  let genShaftIdx = 0;
  if (ev.id === 'blackout') {
    let bestTier = -1;
    for (const s of state.shafts) {
      if (!s.locked && s.brandId) {
        const t = BRAND_MAP[s.brandId].tier;
        if (t > bestTier) { bestTier = t; genShaftIdx = s.index; }
      }
    }
    for (const s of state.shafts) {
      s.blackoutPaused = !s.locked && s.index !== genShaftIdx;
    }
    selectedShaftIdx = genShaftIdx;
  }
  state.activeEvent = { ...ev, timeLeft: ev.endsAt - state.timeElapsed, genShaftIdx };
  sfx.eventChime();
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
  if (waiting.length >= 6) return;
  const maxPatience = ARCHETYPES[spec.arch].patience * (1 + state.upgrades.coffee * 0.15) * getCardFx('patience');

  const p = {
    id: state.passengerIdSeq++,
    arch: spec.arch, isVip: spec.arch === 'vip', fromFloor: spec.fromFloor, toFloor: spec.toFloor,
    patience: maxPatience, maxPatience,
    bobPhase: spec.bobPhase,
    warnedRed: false
  };
  waiting.push(p);

  if (p.fromFloor === 1) {
    state.walkingIds.add(p.id);
    state.walkers.push({
      passenger: p, floor: 1, x: 14, startX: 14,
      targetX: layout.lobbyW - 22 - (waiting.length - 1) * 22,
      dir: 1, speed: 165, walkPhase: 0, isBoarding: false
    });
  }
}

function spawnOpeningPassengers(count) {
  for (const spec of state.passengerTimeline.opening(count, state.timeElapsed)) spawnPassenger(spec);
}

function addPopup(x, y, text, color = '#34d399') {
  if (state.isDemo) return;
  state.popups.push({ x, y, text, color, life: 1.25, maxLife: 1.25 });
}

function spawnSparks(x, y, count = 12, color = '#fbbf24') {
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
