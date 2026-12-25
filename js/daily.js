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
  dailyTop = null;
  return next;
}

// Дні поспіль, які ще можна продовжити: останню зміну зіграно сьогодні або вчора
function getDailyStreak() {
  const saved = loadDaily();
  return saved && saved.day >= getDailyDay() - 1 ? saved.streak : 0;
}

function refreshDailyCard() {
  const today = getDailyDay(), saved = loadDaily();
  document.getElementById('dailyCardDate').textContent = getDailyDate(today);
  document.getElementById('dailyCardDesc').textContent = saved && saved.day === today ? `Твій рахунок: ${saved.best}` : 'Одна на добу, однакова для всіх.';
  refreshAlbumButton();
  refreshDailyTop();
}

// Рекорд дня зі спільного рейтингу. Питаємо не частіше ніж раз на хвилину, без зв'язку рядка просто немає
const DAILY_TOP_PAUSE_MS = 60000;
let dailyTop = null; // { code, at, best }

async function refreshDailyTop() {
  if (!LeaderboardService.isCloud || document.hidden || !document.body.classList.contains('in-menu')) return;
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
  // Сьогоднішню дуель щойно дограно: суперник лишається й тоді, коли грають ще раз з альбому
  const played = state && state.gameOver && state.dailyDay && state.seed === seed ? state.duel : null;
  startGame('shift', { seed, duel: challenge ? challenge.duel : played });
}
