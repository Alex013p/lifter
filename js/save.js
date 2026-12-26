// Career Auto-Save Helpers
// Два окремі збереження: 'main' - власна кар'єра, 'challenge' - кар'єра з виклику друга.
// Виклик ніколи не пише у 'main', тому не може затерти власний прогрес гравця.
const CAREER_SLOTS = { main: LS_CAREER_SAVE, challenge: LS_CAREER_CHALLENGE_SAVE };

function loadCareerSave(slot = 'main') {
  try {
    const raw = localStorage.getItem(CAREER_SLOTS[slot]);
    const save = raw ? JSON.parse(raw) : null;
    return save && save.hearts > 0 ? save : null;
  } catch { return null; }
}
// Знімок кар'єри на початок дня. Продовження починає день заново, тому зберігаємо лише цей знімок:
// інакше заробіток недограного дня лишався б, і той самий день можна було б грати без кінця.
// Виняток - втрати, див. saveCareerLoss.
function commitCareerCheckpoint() {
  if (!state || state.isDemo || state.mode !== 'career') return;
  state.checkpoint = {
    seed: state.seed,
    duel: state.duel ? { nick: state.duel.nick, score: state.duel.score } : null,
    day: state.day,
    hearts: state.hearts,
    coins: state.coins,
    totalEarned: state.totalEarned,
    score: state.score,
    maxCombo: state.maxCombo,
    delivered: state.delivered,
    cleanTrips: state.cleanTrips,
    lost: state.lost,
    weekLost: state.weekLost,
    dayLost: state.dayLost,
    stars: [...state.stars],
    bestDay: state.bestDay,
    track: { fromDay: state.track.fromDay, marks: { ...state.track.marks } },
    upgrades: { ...state.upgrades },
    shafts: state.shafts.map(s => ({ brandId: s.brandId, locked: s.locked, totalCarried: s.totalCarried }))
  };
}
// Записує знімок, а не поточний стан гри
function saveCareerProgress() {
  if (!state || state.isDemo || state.mode !== 'career' || state.gameOver || !state.checkpoint) return;
  lsSet(CAREER_SLOTS[state.careerSlot], JSON.stringify(state.checkpoint));
}
// Втрачене серце записуємо у знімок одразу: день після перерви починається з ранку, але серця не повертаються.
// Разом із ним лічильник втрат і позначки в сітці протоколу, щоб звіт не розходився із серцями
function saveCareerLoss() {
  if (!state.checkpoint) return;
  state.checkpoint.hearts = state.hearts;
  state.checkpoint.lost = state.lost;
  state.checkpoint.weekLost = state.weekLost;
  state.checkpoint.dayLost = state.dayLost;
  state.checkpoint.track.marks = { ...state.track.marks };
  saveCareerProgress();
}
function clearCareerSave(slot = 'main') {
  try { localStorage.removeItem(CAREER_SLOTS[slot]); } catch {}
}

// Що запустить кнопка «Кар'єра»: власний прогрес, прогрес у виклику чи нову гру
function getCareerStartPlan() {
  const challenge = incomingChallenge && incomingChallenge.mode === 'career' ? incomingChallenge : null;
  if (!challenge) return { careerSlot: 'main', challenge: null, save: loadCareerSave('main') };
  const save = loadCareerSave('challenge');
  return { careerSlot: 'challenge', challenge, save: save && save.seed === challenge.seed ? save : null };
}
function refreshStartCareerCard() {
  const { challenge, save } = getCareerStartPlan();

  // Записка під викликом: що буде з власною кар'єрою
  const own = loadCareerSave('main'), note = document.getElementById('challengeNote');
  note.classList.toggle('hidden', !challenge);
  if (challenge) {
    note.textContent = save ? `Продовжиш: ${formatCareerDay(save.day).toLowerCase()}.`
      : own ? `Твоя кар'єра (${formatCareerDay(own.day).toLowerCase()}) не зміниться.`
      : 'Окрема гра з першого тижня, 5 сердець.';
  }
}

// «Почати кар'єру заново» стирає прогрес, тому просить другого натискання
let careerResetAskedAt = 0;
let careerResetTimer = null;
function resetCareerAsk(hide) {
  const btn = document.getElementById('btnResetCareerSave');
  careerResetAskedAt = 0;
  clearTimeout(careerResetTimer);
  btn.classList.toggle('hidden', hide);
  btn.classList.remove('is-asking');
  btn.textContent = getCareerStartPlan().challenge ? 'Почати виклик заново' : "Почати кар'єру заново";
}
function confirmCareerReset() {
  // Рахуємо від останнього дотику, а не від першого: швидка серія, хоч яка довга, нічого не стирає
  const now = performance.now(), asked = careerResetAskedAt;
  careerResetAskedAt = now;
  if (asked) return now - asked > 500;
  const btn = document.getElementById('btnResetCareerSave');
  btn.classList.add('is-asking');
  btn.textContent = 'Стерти прогрес? Тисни ще раз';
  careerResetTimer = setTimeout(() => resetCareerAsk(false), 4000);
  return false;
}
