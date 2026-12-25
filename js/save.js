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
  const titleEl = document.getElementById('careerCardTitle');
  const descEl = document.getElementById('careerCardDesc');
  const resetBtn = document.getElementById('btnResetCareerSave');
  resetBtn.classList.toggle('hidden', !save);
  if (save) {
    titleEl.textContent = challenge ? `▶ ПРОДОВЖИТИ ВИКЛИК (ДЕНЬ ${save.day})` : `▶ ПРОДОВЖИТИ (ДЕНЬ ${save.day})`;
    descEl.textContent = `День ${save.day} • Сердець: ${save.hearts} • ${save.coins} ₴ • Рахунок ${save.score}`;
  } else if (challenge) {
    const own = loadCareerSave('main');
    titleEl.textContent = "КАР'ЄРА: ВИКЛИК ДРУГА";
    descEl.textContent = own
      ? `Окрема гра з дня 1. Власний прогрес (день ${own.day}) не зміниться.`
      : "Та сама кар'єра, що й у друга: день 1, 5 сердець ОСББ.";
  } else {
    titleEl.textContent = "КАР'ЄРА";
    descEl.textContent = 'Нескінченні дні, 5 сердець ОСББ. Поступово збери елітний парк ліфтів «Сяйво Люкс»!';
  }
}
