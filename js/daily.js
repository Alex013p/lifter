// =========================================================================
// 4b. DAILY SHIFT: ONE CODE A DAY FOR EVERYONE, STREAK & BEST SCORE
// =========================================================================
// Код зміни дня - це дата за Києвом: 24.12.2026 -> 241226. Сервер не потрібен: в усіх гравців
// та сама дата, а отже ті самі пасажири. Випадкові коди мають 4 символи, тому не збігаються з датою.
const MONTHS_GENITIVE = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];

// Номер дня від 01.01.1970. Старі браузери знають Київ лише за давньою назвою
function getDailyDay(now = new Date()) {
  for (const timeZone of ['Europe/Kyiv', 'Europe/Kiev']) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now);
      const get = type => Number(parts.find(p => p.type === type).value);
      return Date.UTC(get('year'), get('month') - 1, get('day')) / 864e5;
    } catch {}
  }
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5;
}

function getDailyCode(day = getDailyDay()) {
  const d = new Date(day * 864e5);
  return [d.getUTCDate(), d.getUTCMonth() + 1, d.getUTCFullYear() % 100].map(n => String(n).padStart(2, '0')).join('');
}

function getDailyDate(day = getDailyDay()) {
  const d = new Date(day * 864e5);
  return `${d.getUTCDate()} ${MONTHS_GENITIVE[d.getUTCMonth()]}`;
}

// «1 день, 2 дні, 5 днів»
function formatCount(n, one, few, many) {
  const tens = n % 100, ones = n % 10;
  if (tens >= 11 && tens <= 14) return `${n} ${many}`;
  return `${n} ${ones === 1 ? one : ones >= 2 && ones <= 4 ? few : many}`;
}
function formatDays(n) { return formatCount(n, 'день', 'дні', 'днів'); }

// Один день ще не «поспіль», тому його не показуємо
function streakSuffix(streak) {
  return streak > 1 ? ` • ${formatDays(streak)} поспіль` : '';
}

// { day, best, streak }: останній зіграний день, найкращий рахунок за нього, скільки днів поспіль
function loadDaily() {
  try {
    const d = JSON.parse(lsGet(LS_DAILY, ''));
    return d && [d.day, d.best, d.streak].every(Number.isFinite) ? d : null;
  } catch { return null; }
}

// Зараховується лише дограна зміна. Повторна гра того самого дня поліпшує рахунок, а не лічильник
function recordDaily(day, score) {
  const prev = loadDaily();
  // Зміну почато до півночі, а в іншій вкладці вже дограно завтрашню: новіший запис не чіпаємо
  if (prev && prev.day === day + 1) return { day, best: score, streak: prev.streak };
  let next;
  if (prev && prev.day === day) next = { ...prev, best: Math.max(prev.best, score) };
  else next = { day, best: score, streak: prev && prev.day === day - 1 ? prev.streak + 1 : 1 };
  lsSet(LS_DAILY, JSON.stringify(next));
  return next;
}

function refreshDailyCard() {
  const today = getDailyDay();
  const saved = loadDaily();
  const streak = saved && saved.day >= today - 1 ? saved.streak : 0;
  document.getElementById('dailyCardDate').textContent = getDailyDate(today);
  let desc = 'Одна зміна на добу, однакова для всіх. Хто набере більше?';
  if (saved && saved.day === today) desc = `Рекорд за сьогодні: ${saved.best}${streakSuffix(streak)}`;
  else if (streak > 1) desc = `Уже ${formatDays(streak)} поспіль. Сьогоднішня зміна чекає!`;
  else if (streak === 1) desc = 'Вчорашню зміну пройдено, сьогоднішня вже чекає!';
  document.getElementById('dailyCardDesc').textContent = desc;
  refreshAlbumButton();
}

function startDailyShift() {
  const seed = getDailyCode();
  const challenge = incomingChallenge && incomingChallenge.mode === 'shift' && incomingChallenge.seed === seed ? incomingChallenge : null;
  // Сьогоднішню дуель щойно дограно: суперник лишається й тоді, коли грають ще раз з альбому
  const played = state && state.gameOver && state.dailyDay && state.seed === seed ? state.duel : null;
  startGame('shift', { seed, duel: challenge ? challenge.duel : played });
}
