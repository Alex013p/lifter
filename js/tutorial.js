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
  try { return JSON.parse(lsGet(LS_HINTS, 'null')) || hintsInMemory; } catch { return hintsInMemory; }
}
function saveHints() {
  hintsInMemory = coach.hints;
  lsSet(LS_HINTS, JSON.stringify(coach.hints));
}

function startCoach() {
  coach = {
    lesson: null, note: null, hint: null, gap: HINT_GAP, cardKey: null, // null: картка з минулої зміни ще може бути на екрані
    hints: loadHints(),
    shownNow: new Set(),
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
  coach.note = skipped ? null : { ...LESSON_TEXTS.done(), ttl: 5 };
  coach.gap = HINT_GAP;
  lessonPassed = true;
  lsSet(LS_TUT, '1');
  if (!coach.hints) { coach.hints = {}; saveHints(); }
}

// ---------- Урок ----------
function getActiveShafts() { return state.shafts.filter(s => !s.locked && !s.blackoutPaused); }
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
    if (going) return { text: LESSON_TEXTS.riding(), target: null };
    const floor = loaded.passengers[0].toFloor;
    return { text: LESSON_TEXTS.deliver(floor), target: { shaftIdx: loaded.index, floor } };
  }

  const waiting = state.waitingByFloor.flat();
  let p = waiting.find(w => w.id === coach.lesson.targetId);
  if (!p) {
    // Наочніше, коли ліфт справді їде, тому краще не перший поверх. Восьмий трохи закриває картка уроку
    p = waiting.find(w => w.fromFloor !== 1 && w.fromFloor !== NUM_FLOORS) || waiting.find(w => w.fromFloor !== 1) || waiting[0];
    coach.lesson.targetId = p ? p.id : null;
  }
  if (!p) return null;
  if (active.some(s => isHeadingTo(s, p.fromFloor))) return { text: LESSON_TEXTS.coming(), target: null };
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
// Наступна зачинена шахта або null. Коли шахти відкриватимуться по одній, engine.js матиме власні
// getNextShaftOffer, unlockShaft і getShaftW. Доти підходить теперішня третя шахта
function getShaftOffer() {
  if (typeof getNextShaftOffer === 'function') return getNextShaftOffer();
  const shaft = state.shafts.find(s => s.locked);
  return shaft ? { shaftIdx: shaft.index, cost: getShaft3Cost(state.mode) } : null;
}
function openOfferedShaft(shaftIdx) {
  if (typeof unlockShaft === 'function') unlockShaft(shaftIdx, false);
  else unlockShaft3(false);
}
function getTargetWidth(shaftIdx) {
  return typeof getShaftW === 'function' ? getShaftW(shaftIdx) : layout.shaftW;
}

// Наступний клас для найслабшого ліфта або null
function getLiftOffer() {
  const open = state.shafts.filter(s => !s.locked);
  const weakest = open.reduce((a, b) => (BRAND_MAP[b.brandId].tier < BRAND_MAP[a.brandId].tier ? b : a));
  const cur = BRAND_MAP[weakest.brandId];
  const next = ELEVATOR_BRANDS[cur.tier + 1];
  return next ? { shaftIdx: weakest.index, cost: getLiftPrice(cur, next, state.mode) } : null;
}

// Підказки, які зараз доречні. Порядок - від найтерміновішої
function findHints() {
  const out = [];
  const active = getActiveShafts();

  const broken = active.find(s => s.state === 'broken');
  if (broken) out.push({ id: 'broken', kind: 'broken', target: { shaftIdx: broken.index, floor: broken.y } });

  const red = state.waitingByFloor.flat().find(p => p.patience / p.maxPatience < 0.25);
  if (red) out.push({ id: 'red', kind: 'red', target: { floor: red.fromFloor, lobby: true } });

  const shaft = getShaftOffer();
  if (shaft && state.coins >= shaft.cost) {
    out.push({ id: `shaft${shaft.shaftIdx}`, kind: 'shaft', action: () => openOfferedShaft(shaft.shaftIdx) });
  }

  // У спринті, а також із єдиним ліфтом спершу вигідніша нова шахта, тому кращу кабіну радимо після неї
  const lift = getLiftOffer();
  const shaftFirst = shaft && (state.mode === 'shift' || state.shafts.filter(s => !s.locked).length === 1);
  if (lift && state.coins >= lift.cost && !shaftFirst) {
    out.push({ id: 'lift', kind: 'lift', action: () => openShop('lifts', lift.shaftIdx) });
  }

  const floorsWaiting = state.waitingByFloor.filter(q => q.length > 0).length;
  if (floorsWaiting >= 2 && active.some(s => s.state === 'moving' && s.queue.length === 0)) out.push({ id: 'queue', kind: 'queue' });
  return out;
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
  if (state.shafts.some(s => !s.locked && BRAND_MAP[s.brandId].tier > 0)) learnHint('lift');
  for (const i of coach.lockedAtStart) if (!state.shafts[i].locked) learnHint(`shaft${i}`);
}

function closeHint() {
  coach.hint = null;
  coach.gap = HINT_GAP;
}

function updateHints(dt) {
  if (!coach.hints) return;
  learnFromPlay();
  const possible = findHints();

  if (coach.hint) {
    const h = coach.hint;
    const fresh = possible.find(p => p.id === h.id);
    h.ttl -= dt;
    h.age += dt;
    if (fresh) { h.target = fresh.target; h.action = fresh.action; }
    // Підказка зникає разом із приводом, але не раніше, ніж її встигнуть прочитати
    const isOver = !fresh && h.kind !== 'queue' && h.age > 2.5;
    if (!fresh && h.kind === 'broken') learnHint('broken');
    else if (h.ttl <= 0 || isOver) closeHint();
    return;
  }

  coach.gap -= dt;
  if (coach.gap > 0) return;
  const next = possible.find(p => !coach.shownNow.has(p.id) && (coach.hints[p.id] || 0) < HINT_MAX_SHOWS);
  if (!next) return;
  coach.hint = { ...next, ttl: HINT_TEXTS[next.kind].ttl, age: 0 };
  coach.shownNow.add(next.id);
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
  if (coach.note) {
    coach.note.ttl -= dt;
    if (coach.note.ttl <= 0) coach.note = null;
    renderCoachCard(coach.note, null, '✕');
    return;
  }
  updateHints(dt);
  const h = coach.hint;
  coach.target = h && h.target;
  renderCoachCard(h && HINT_TEXTS[h.kind], h && HINT_TEXTS[h.kind].btn, '✕');
}

function drawCoachTarget(c) {
  if (!coach || !coach.target || !state || state.paused || state.gameOver) return;
  const { shaftIdx, floor, lobby } = coach.target;
  const y = floorToY(floor) - layout.floorH * 0.5 + 2;
  const h = layout.floorH - 8;
  const pulse = (Math.sin(performance.now() / 260) + 1) * 0.5;

  c.save();
  if (lobby) {
    c.strokeStyle = `rgba(251, 191, 36, ${0.35 + pulse * 0.4})`;
    c.lineWidth = 2;
    c.beginPath(); c.roundRect(3, y, layout.lobbyW - 6, h, 8); c.stroke();
  }
  if (shaftIdx !== undefined) {
    const x = getShaftX(shaftIdx) + 4, w = Math.max(0, getTargetWidth(shaftIdx) - 8);
    c.fillStyle = `rgba(251, 191, 36, ${0.12 + pulse * 0.16})`;
    c.strokeStyle = '#fbbf24';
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
  document.getElementById('tutorialOverlay').classList.remove('hidden');
}

function closeHelp() {
  tutActive = false;
  document.getElementById('tutorialOverlay').classList.add('hidden');
  if (state && !state.gameOver && !state.cardOffer && document.getElementById('shopModal').classList.contains('hidden') && document.getElementById('pauseOverlay').classList.contains('hidden')) {
    state.paused = false;
  }
}

document.getElementById('helpRows').innerHTML = HELP_ROWS.map(r => `
  <div class="flex items-start gap-3">
    <span class="w-7 h-7 shrink-0 flex items-center justify-center text-sky-300">${SVG_ICONS[r.iconKey]}</span>
    <p class="text-[13px] text-slate-200 leading-snug">${r.text}</p>
  </div>
`).join('');

document.getElementById('btnHelp').addEventListener('click', () => { sfx.click(); openHelp(); });
document.getElementById('btnHelpClose').addEventListener('click', () => { sfx.click(); closeHelp(); });
document.getElementById('btnHelpLesson').addEventListener('click', () => {
  sfx.click();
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
