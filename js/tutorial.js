// =========================================================================
// 10. НАВЧАННЯ: ПЕРШИЙ УРОК, ПІДКАЗКИ ПЕРШИХ ЗМІН І ШПАРГАЛКА
// =========================================================================
// Урок не відкриває вікон. Він підсвічує потрібне місце, а час стоїть, доки гравець не зробить хід.
// Розклад зміни залежить лише від ігрового часу, тому зупинка не змінює пасажирів у дуелі.
let coach = null; // null у демо та в меню
// Якщо пам'ять браузера недоступна, урок хоча б не повторюється до перезавантаження сторінки
let lessonPassed = false;
let hintsInMemory = null;

function loadHints() {
  try {
    const saved = JSON.parse(lsGet(LS_HINTS, 'null'));
    return saved && typeof saved === 'object' ? saved : hintsInMemory;
  } catch { return hintsInMemory; }
}
function saveHints() {
  hintsInMemory = coach.hints;
  lsSet(LS_HINTS, JSON.stringify(coach.hints));
}

function startCoach() {
  coach = {
    lesson: null, note: null, hint: null, gap: HINT_GAP, cardKey: null, // null: картка з минулої зміни ще може бути на екрані
    hints: loadHints(),
    clock: 0, shownNow: new Map(), // коли в цій грі востаннє показано кожну підказку
    idleMoney: 0, // скільки секунд поспіль вистачає на наступний ліфт
    emptySeen: new Set(), // які шахти гравець бачив порожніми
    lockedAtStart: state.shafts.filter(s => s.locked).map(s => s.index)
  };
  if (!lessonPassed && !lsGet(LS_TUT, '')) startLesson();
  updateCoach(0);
}

function stopCoach() {
  coach = null;
  document.getElementById('coachCard').classList.add('hidden');
}

function startLesson() {
  coach.lesson = { deliveredBefore: state.delivered, targetId: null };
  coach.hint = null;
}

function finishLesson(skipped) {
  coach.lesson = null;
  coach.note = skipped ? null : { ...LESSON_TEXTS.done(hasShop()), ttl: 5 };
  coach.gap = HINT_GAP;
  lessonPassed = true;
  lsSet(LS_TUT, '1');
  if (!coach.hints) { coach.hints = {}; saveHints(); }
}

// ---------- Урок ----------
function getActiveShafts() { return state.shafts.filter(s => hasLift(s) && !s.blackoutPaused); }
function isHeadingTo(shaft, floor) {
  return (shaft.state === 'moving' && shaft.targetFloor === floor) || shaft.queue.includes(floor)
    || (shaft.state === 'doors_open' && Math.abs(shaft.y - floor) < 0.06);
}

// Що гравцеві робити просто зараз: { text, target }. Рахується зі стану гри, тому урок не ламається,
// коли гравець робить не те, що підсвічено. null - поки що нікого везти
function getLessonStep() {
  const active = getActiveShafts();
  const broken = active.find(s => s.state === 'broken');
  if (broken) return { text: LESSON_TEXTS.broken(), target: { shaftIdx: broken.index, floor: broken.y } };

  const loaded = active.find(s => s.passengers.length > 0);
  if (loaded) {
    const going = loaded.passengers.find(p => isHeadingTo(loaded, p.toFloor));
    if (going) return { text: LESSON_TEXTS.riding(hasShop()), target: null };
    const floor = loaded.passengers[0].toFloor;
    return { text: LESSON_TEXTS.deliver(floor), target: { shaftIdx: loaded.index, floor } };
  }

  const waiting = state.waitingByFloor.flat();
  let p = waiting.find(w => w.id === coach.lesson.targetId);
  if (!p) {
    // Наочніше, коли ліфт справді їде, тому краще не перший поверх. Восьмий трохи закриває картка уроку.
    // І хай пасажир чекає сам: тоді на поверсі й у шахті видно лише один номер
    const clear = waiting.filter(w => w.fromFloor !== 1 && w.fromFloor !== NUM_FLOORS);
    p = clear.find(w => state.waitingByFloor[w.fromFloor].length === 1) || clear[0] || waiting.find(w => w.fromFloor !== 1) || waiting[0];
    coach.lesson.targetId = p ? p.id : null;
  }
  if (!p) return null;
  if (active.some(s => isHeadingTo(s, p.fromFloor))) return { text: LESSON_TEXTS.coming(getMischief('dark')), target: null };
  const shaft = active[0];
  const isHere = shaft.state === 'idle' && Math.abs(shaft.y - p.fromFloor) < 0.06;
  return {
    text: isHere ? LESSON_TEXTS.openHere() : LESSON_TEXTS.pickup(p.fromFloor),
    target: { shaftIdx: shaft.index, floor: p.fromFloor, lobby: true }
  };
}

// Час стоїть, лише доки всі ліфти чекають на перший хід гравця
function lessonHoldsTime() {
  if (!coach || !coach.lesson || !state || state.gameOver) return false;
  if (getActiveShafts().some(s => s.state !== 'idle' || s.queue.length > 0)) return false;
  const step = getLessonStep();
  return Boolean(step && step.target);
}

// ---------- Підказки ----------
function getEmptyShaft() { return state.shafts.find(s => !s.locked && !hasLift(s)); }
// Наступний клас для найслабшого ліфта або null. Порожні шахти мають власну підказку
function getLiftOffer() {
  const weakest = state.shafts.filter(hasLift).reduce((a, b) => (getLiftTier(b) < getLiftTier(a) ? b : a));
  const offer = getNextLiftOffer(weakest.index);
  return offer && { shaftIdx: weakest.index, cost: offer.cost };
}

// Лагодити можна й під час блекауту, тому вимкнені шахти теж рахуються
function getBrokenShaft() { return state.shafts.find(s => !s.locked && s.state === 'broken'); }

// Підказки, які зараз доречні. Порядок - від найтерміновішої
function findHints() {
  const out = [];
  const active = getActiveShafts();

  const broken = getBrokenShaft();
  if (broken) out.push({ id: 'broken', kind: 'broken', target: { shaftIdx: broken.index, floor: broken.y } });

  const red = state.waitingByFloor.flat().find(p => p.patience / p.maxPatience < 0.25);
  if (red) out.push({ id: 'red', kind: 'red', target: { floor: red.fromFloor, lobby: true } });

  const floorsWaiting = state.waitingByFloor.filter(q => q.length > 0).length;
  const queue = floorsWaiting >= 2 && active.some(s => s.state === 'moving' && s.queue.length === 0) ? [{ id: 'queue', kind: 'queue' }] : [];
  // Поки шахта порожня, інших покупок не радимо: спершу ліфт у неї
  const empty = getEmptyShaft();
  if (empty) return [...out, { id: 'empty', kind: 'empty', shaftIdx: empty.index }, ...queue];

  // Порядок купівель перевірено ботом-новачком: друга шахта, кращий ліфт, третя шахта, далі знову ліфти (docs/balance.md)
  const shaft = getNextShaftOffer(), lift = getLiftOffer();
  const open = state.shafts.filter(hasLift);
  const canLift = lift && state.coins >= lift.cost && open.length > 1;
  if (canLift) out.push({ id: 'lift', kind: 'lift', shaftIdx: lift.shaftIdx }); // кнопка під цією шахтою пульсує
  if (shaft && state.coins >= shaft.cost) {
    out.push({ id: `shaft${shaft.shaftIdx}`, kind: 'shaft', action: () => unlockShaft(shaft.shaftIdx) });
  }
  // Перший кращий ліфт уже є, а гроші знову назбиралися й лежать. Наприкінці спринту купувати вже пізно
  const isLate = state.mode === 'shift' && state.timeLeft < 25;
  const hasBetter = open.some(s => getLiftTier(s) > 0);
  if (canLift && hasBetter && !isLate && coach.idleMoney >= HINT_IDLE_MONEY) out.push({ id: 'spend', kind: 'spend', shaftIdx: lift.shaftIdx });
  // Без апгрейдів кар'єру не пройти, але спершу шахти й кращі ліфти
  if (state.mode === 'career' && !shaft && open.every(s => getLiftTier(s) > 0)
    && BUILDING_UPGRADES.some(u => state.upgrades[u.id] < u.maxLvl && state.coins >= getUpgradeCost(u, state.upgrades[u.id], state.mode))) {
    out.push({ id: 'upgrade', kind: 'upgrade' }); // пульсує кнопка з грошима
  }
  return [...out, ...queue];
}

function learnHint(id) {
  if (coach.hint && coach.hint.id === id) closeHint();
  if (!coach.hints || coach.hints[id] >= HINT_MAX_SHOWS) return;
  coach.hints[id] = HINT_MAX_SHOWS;
  saveHints();
}

// Гравець зробив щось сам - підказка про це вже не потрібна
function learnFromPlay() {
  if (state.shafts.some(s => s.queue.length > 0)) learnHint('queue');
  if (hasShop() && state.shafts.some(s => getLiftTier(s) > 0)) learnHint('lift'); // у хардкорі ліфти хороші одразу, купувати він не вчить
  if (hasShop() && state.shafts.some(s => getLiftTier(s) > 1)) learnHint('spend');
  if (BUILDING_UPGRADES.some(u => state.upgrades[u.id] > 0)) learnHint('upgrade');
  for (const s of state.shafts) {
    if (!s.locked && !hasLift(s)) coach.emptySeen.add(s.index);
    else if (coach.emptySeen.has(s.index)) learnHint('empty');
  }
  for (const i of coach.lockedAtStart) if (!state.shafts[i].locked) learnHint(`shaft${i}`);
}

function closeHint() {
  coach.hint = null;
  coach.gap = HINT_GAP;
}

function canShowHint({ id, kind }) {
  if ((coach.hints[id] || 0) >= HINT_MAX_SHOWS) return false;
  return !coach.shownNow.has(id) || (HINT_TEXTS[kind].again && coach.clock - coach.shownNow.get(id) >= HINT_AGAIN);
}

// Поломка не чекає: із зламаним ліфтом новачок не розуміє, чому нічого не їде. Перервана підказка повернеться згодом
function interruptCard() {
  const h = coach.hint;
  if (!h || h.kind === 'broken') return;
  coach.shownNow.delete(h.id);
  coach.hints[h.id]--;
  closeHint();
}

function updateHints(dt) {
  if (!coach.hints) return;
  coach.clock += dt;
  const lift = getLiftOffer();
  coach.idleMoney = lift && state.coins >= lift.cost ? coach.idleMoney + dt : 0;
  learnFromPlay();
  const possible = findHints();
  if (possible.some(p => p.kind === 'broken' && canShowHint(p))) interruptCard();

  if (coach.hint) {
    const h = coach.hint;
    const fresh = possible.find(p => p.id === h.id);
    h.ttl -= dt;
    h.age += dt;
    if (fresh) { h.target = fresh.target; h.action = fresh.action; h.shaftIdx = fresh.shaftIdx; }
    // Підказка зникає разом із приводом, але не раніше, ніж її встигнуть прочитати
    const isOver = !fresh && h.kind !== 'queue' && h.age > 2.5;
    if (!fresh && h.kind === 'broken') learnHint('broken');
    else if (h.ttl <= 0 || isOver) closeHint();
    return;
  }

  coach.gap -= dt;
  const next = possible.find(p => coach.gap <= HINT_GAP - (HINT_TEXTS[p.kind].wait ?? HINT_GAP) && canShowHint(p));
  if (!next) return;
  coach.hint = { ...next, ttl: HINT_TEXTS[next.kind].ttl, age: 0 };
  coach.shownNow.set(next.id, coach.clock);
  coach.hints[next.id] = (coach.hints[next.id] || 0) + 1;
  saveHints();
}

// ---------- Картка й підсвічування ----------
function renderCoachCard(text, btn, closeLabel) {
  const key = text ? `${text.title}|${text.desc}|${btn || ''}` : '';
  if (coach.cardKey === key) return;
  coach.cardKey = key;
  document.getElementById('coachCard').classList.toggle('hidden', !text);
  if (!text) return;
  document.getElementById('coachTitle').textContent = text.title;
  document.getElementById('coachDesc').textContent = text.desc;
  const action = document.getElementById('btnCoachAction');
  action.textContent = btn || '';
  action.classList.toggle('hidden', !btn);
  const close = document.getElementById('btnCoachClose');
  close.textContent = closeLabel;
  close.setAttribute('aria-label', closeLabel === '✕' ? 'Закрити підказку' : closeLabel);
}

function updateCoach(dt) {
  if (!coach || !state || state.isDemo || state.paused) return;
  coach.target = null;
  if (state.gameOver) { renderCoachCard(null); return; }

  if (coach.lesson && state.delivered > coach.lesson.deliveredBefore) finishLesson(false);
  if (coach.lesson) {
    const step = getLessonStep();
    coach.target = step && step.target;
    renderCoachCard(step && step.text, null, 'Пропустити');
    return;
  }
  if (coach.note && coach.hints && getBrokenShaft() && canShowHint({ id: 'broken', kind: 'broken' })) {
    coach.note = null; // поломка важливіша за похвалу
  }
  if (coach.note) {
    coach.note.ttl -= dt;
    if (coach.note.ttl <= 0) coach.note = null;
    renderCoachCard(coach.note, null, '✕');
    return;
  }
  updateHints(dt);
  const h = coach.hint;
  coach.target = h && h.target;
  const text = h && { ...HINT_TEXTS[h.kind], ...HINT_TEXTS[h.kind][state.mode] };
  renderCoachCard(text, text && text.btn, '✕');
}

function drawCoachTarget(c) {
  if (!coach || !coach.target || !state || state.paused || state.gameOver) return;
  const { shaftIdx, floor, lobby } = coach.target;
  const y = floorToY(floor) - layout.floorH * 0.5 + 2;
  const h = layout.floorH - 8;
  const pulse = (Math.sin(performance.now() / 260) + 1) * 0.5;

  c.save();
  if (lobby) {
    c.strokeStyle = `rgba(255, 183, 94, ${0.35 + pulse * 0.4})`;
    c.lineWidth = 2;
    c.beginPath(); c.roundRect(3, y, layout.lobbyW - 6, h, 8); c.stroke();
  }
  if (shaftIdx !== undefined) {
    const x = getShaftX(shaftIdx) + 4, w = Math.max(0, getShaftW(shaftIdx) - 8);
    c.fillStyle = `rgba(255, 183, 94, ${0.12 + pulse * 0.16})`;
    c.strokeStyle = AMBER;
    c.lineWidth = 2.5 + pulse * 1.5;
    c.beginPath(); c.roundRect(x, y, w, h, 8); c.fill(); c.stroke();
    // Кола від дотику
    const wave = (performance.now() / 1100) % 1;
    c.strokeStyle = `rgba(255, 255, 255, ${0.9 * (1 - wave)})`;
    c.lineWidth = 2.5;
    c.beginPath(); c.arc(x + w / 2, y + h / 2, 7 + wave * Math.min(w, h) * 0.38, 0, Math.PI * 2); c.stroke();
    c.fillStyle = 'rgba(255, 255, 255, 0.92)';
    c.beginPath(); c.arc(x + w / 2, y + h / 2, 6, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

// ---------- Шпаргалка ----------
function openHelp() {
  if (!state || state.isDemo || state.gameOver) return;
  tutActive = true;
  state.paused = true;
  renderHelpRows();
  document.getElementById('tutorialOverlay').classList.remove('hidden');
}

function closeHelp() {
  tutActive = false;
  document.getElementById('tutorialOverlay').classList.add('hidden');
  if (state && !state.gameOver && !state.cardOffer && document.getElementById('shopModal').classList.contains('hidden') && document.getElementById('pauseOverlay').classList.contains('hidden')) {
    state.paused = false;
  }
}

function renderHelpRows() {
  document.getElementById('helpRows').innerHTML = HELP_ROWS.map(r => ({ ...r, ...r[state.mode] })).map(r => `
    <div class="flex items-start gap-3">
      <span class="w-7 h-7 shrink-0 flex items-center justify-center">${SVG_ICONS[r.iconKey]}</span>
      <p>${r.text}</p>
    </div>
  `).join('');
}

document.getElementById('btnHelp').addEventListener('click', () => { sfx.click(); openHelp(); });
document.getElementById('btnHelpClose').addEventListener('click', () => { sfx.click(); closeHelp(); });
document.getElementById('btnHelpLesson').addEventListener('click', () => {
  sfx.click();
  document.getElementById('pauseOverlay').classList.add('hidden'); // шпаргалку відкривають з паузи, а урок іде в самій грі
  closeHelp();
  if (!coach) return;
  coach.hints = {};
  coach.shownNow.clear();
  saveHints();
  startLesson();
});
document.getElementById('btnCoachClose').addEventListener('click', () => {
  if (!coach) return;
  sfx.click();
  if (coach.lesson) finishLesson(true);
  else if (coach.note) coach.note = null;
  else if (coach.hint) learnHint(coach.hint.id);
});
document.getElementById('btnCoachAction').addEventListener('click', () => {
  if (!coach || !coach.hint || !coach.hint.action || state.paused) return;
  sfx.click();
  const { action } = coach.hint;
  closeHint();
  action();
});
