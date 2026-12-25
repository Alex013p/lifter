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

// Чи це код сьогоднішньої зміни дня. Коли її вимкнено, такий код - звичайний спринт
function isDailyCode(seed) { return DAILY_ON && seed === getDailyCode(); }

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

// { day, best, streak, sick }: останній зіграний день, найкращий рахунок за нього, скільки днів поспіль
// і останній пропущений день, який закрив лікарняний (0 - такого ще не було, у старих збереженнях поля немає)
function loadDaily() {
  try {
    const d = JSON.parse(lsGet(LS_DAILY, ''));
    return d && [d.day, d.best, d.streak].every(Number.isFinite) ? { ...d, sick: Number.isFinite(d.sick) ? d.sick : 0 } : null;
  } catch { return null; }
}

// Лікарняний: один пропущений день на тиждень, від понеділка, як у лізі, не перериває серію. Закриває всі пропуски
// від останньої зміни до day й повертає останній із них, а якщо лікарняних не вистачило - null.
// Один зіграний день ще не серія, на нього не витрачаємо
function coverMissedDays(saved, day) {
  let sick = saved.sick;
  for (let missed = saved.day + 1; missed < day; missed++) {
    if (saved.streak < 2 || getWeekStart(missed) === getWeekStart(sick)) return null;
    sick = missed;
  }
  return sick;
}

// Зараховується лише дограна зміна. Повторна гра того самого дня поліпшує рахунок, а не лічильник
function recordDaily(day, score) {
  const prev = loadDaily();
  // Зміну почато до півночі, а в іншій вкладці вже дограно завтрашню: новіший запис не чіпаємо
  if (prev && prev.day === day + 1) return { day, best: score, streak: prev.streak };
  let next;
  if (prev && prev.day === day) next = { ...prev, best: Math.max(prev.best, score) };
  else {
    const sick = prev && prev.day < day ? coverMissedDays(prev, day) : null;
    next = sick === null ? { day, best: score, streak: 1, sick: prev ? prev.sick : 0 } : { day, best: score, streak: prev.streak + 1, sick };
  }
  lsSet(LS_DAILY, JSON.stringify(next));
  dailyTop = null;
  return next;
}

// Дні поспіль, які ще можна продовжити: останню зміну зіграно сьогодні або вчора чи пропуск закриває лікарняний
function getDailyStreak() {
  if (!DAILY_ON) return 0;
  const saved = loadDaily();
  return saved && coverMissedDays(saved, getDailyDay()) !== null ? saved.streak : 0;
}

// Є пропуск, який закриє лікарняний, щойно гравець дограє зміну
function isStreakOnSickLeave() {
  const saved = loadDaily();
  return Boolean(saved) && saved.day < getDailyDay() - 1 && getDailyStreak() > 1;
}

// Чи закриє лікарняний найближчий день, який ще можна пропустити
function getSickLeaveNote() {
  const saved = loadDaily();
  return getWeekStart(Math.max(saved.day + 1, getDailyDay())) === getWeekStart(saved.sick) ? 'Новий лікарняний у понеділок' : 'Є лікарняний на один день';
}

function refreshDailyCard() {
  const today = getDailyDay(), saved = loadDaily();
  document.getElementById('dailyCardDate').textContent = getDailyDate(today);
  document.getElementById('dailyCardDesc').textContent = saved && saved.day === today ? `Твій рахунок: ${saved.best}`
    : isStreakOnSickLeave() ? 'Лікарняний береже твою серію. Зіграй сьогодні!' : 'Одна на добу, однакова для всіх.';
  refreshAlbumButton();
  refreshDailyTop();
}

// Рекорд дня зі спільного рейтингу. Питаємо не частіше ніж раз на хвилину, без зв'язку рядка просто немає
const DAILY_TOP_PAUSE_MS = 60000;
let dailyTop = null; // { code, at, best }

async function refreshDailyTop() {
  if (!DAILY_ON || !LeaderboardService.isCloud || document.hidden || !document.body.classList.contains('in-menu')) return;
  const code = getDailyCode();
  if (!dailyTop || dailyTop.code !== code || performance.now() - dailyTop.at > DAILY_TOP_PAUSE_MS) {
    const asked = dailyTop = { code, at: performance.now(), best: dailyTop && dailyTop.code === code ? dailyTop.best : null };
    await LeaderboardService.pendingSubmit; // щойно зіграний результат теж має потрапити в рекорд
    const records = await LeaderboardService.fetchCloud('shift', code);
    if (records) asked.best = records.reduce((a, r) => (r.score > (a ? a.score : 0) ? r : a), null);
    if (dailyTop !== asked) return;
  }
  const { best } = dailyTop, el = document.getElementById('dailyTop');
  el.classList.toggle('hidden', !best);
  if (best) el.textContent = `Рекорд дня: ${best.score}, ${best.nickname.toLowerCase() === playerNickname.trim().toLowerCase() ? 'і він твій' : best.nickname}`;
}

function startDailyShift() {
  const seed = getDailyCode();
  const challenge = incomingChallenge && incomingChallenge.mode === 'shift' && incomingChallenge.seed === seed ? incomingChallenge : null;
  // Сьогоднішню дуель щойно дограно: суперник лишається й тоді, коли зміну дня починають ще раз
  const played = state && state.gameOver && state.dailyDay && state.seed === seed ? state.duel : null;
  startGame('shift', { seed, duel: challenge ? challenge.duel : played });
}
