// =========================================================================
// 6c. КАР'ЄРА: РОБОЧІ ТИЖНІ, ЗІРКИ, ПОСАДИ Й ТРУДОВА КНИЖКА
// =========================================================================
// Кар'єра - 10 тижнів по 5 днів. Хто витримав п'ятницю останнього тижня, той її пройшов.
// Числа й тексти - CAREER_WEEKS, WEEK_STARS, CAREER_POSTS і WEEK_NOTES у js/config.js.
const LAST_CAREER_DAY = CAREER_WEEKS * WEEK_DAYS.length;

// Старі збереження можуть бути й далі за останній день: для них це теж остання п'ятниця
function getCareerWeek(day) { return Math.ceil(Math.min(day, LAST_CAREER_DAY) / WEEK_DAYS.length); }
function getWeekDayName(day) { return WEEK_DAYS[(Math.min(day, LAST_CAREER_DAY) - 1) % WEEK_DAYS.length]; }
function formatCareerDay(day) { return `Тиждень ${getCareerWeek(day)}, ${getWeekDayName(day)}`; }

// Скільки зірок дає тиждень. lost - null: тиждень почався ще до версії, яка рахує зірки, тож точно відомо лише, що його пройдено
function getWeekStars(lost) {
  return lost === null ? 1 : WEEK_STARS.filter(maxLost => lost <= maxLost).length;
}
function sumStars(stars) { return stars.reduce((sum, n) => sum + (n || 0), 0); }
const MAX_CAREER_STARS = CAREER_WEEKS * WEEK_STARS.length;

// Посада за кількістю пройдених тижнів. Остання - лише для того, хто пройшов усю кар'єру
function getPost(weeksDone) { return CAREER_POSTS.filter(p => weeksDone >= p.weeks).pop(); }
function getNextPost(weeksDone) { return CAREER_POSTS.find(p => weeksDone < p.weeks) || null; }
function getWeeksDone(day, won = false) { return won ? CAREER_WEEKS : Math.min(CAREER_WEEKS - 1, Math.floor((day - 1) / WEEK_DAYS.length)); }

// ---------- Трудова книжка ----------
// { day: 23, stars: [3, 2, 1], wins: 0 }: найдальший день, найкращі зірки кожного тижня за всі кар'єри й скільки разів її пройдено.
// Це пам'ять, а не перевага: нова кар'єра завжди починається з нуля. Виклики друзів теж ідуть у книжку, як і в альбом
function loadBook() {
  let saved = null;
  try { saved = JSON.parse(lsGet(LS_BOOK, 'null')); } catch {}
  if (!saved || typeof saved !== 'object') return createBook();
  const count = (n, max) => (Number.isFinite(n) ? Math.max(0, Math.min(max, Math.floor(n))) : 0);
  const stars = Array.isArray(saved.stars) ? saved.stars : [];
  return {
    day: count(saved.day, LAST_CAREER_DAY),
    stars: Array.from({ length: CAREER_WEEKS }, (_, i) => count(stars[i], WEEK_STARS.length)),
    wins: count(saved.wins, Infinity)
  };
}
// Книжки ще немає: найдальший день беремо з давніх рекордів і збережень, а за пройдені тоді тижні - по одній зірці
function createBook() {
  const days = [
    ...LeaderboardService.getLocal().filter(r => r.mode === 'career').map(r => r.day),
    ...Object.keys(CAREER_SLOTS).map(slot => (loadCareerSave(slot) || {}).day)
  ].filter(Number.isFinite);
  const day = Math.min(LAST_CAREER_DAY, Math.max(0, ...days));
  return { day, stars: createWeekStars(day), wins: 0 };
}
function createWeekStars(day) { return Array.from({ length: CAREER_WEEKS }, (_, i) => (day > (i + 1) * WEEK_DAYS.length ? 1 : 0)); }

function recordCareerDay(day) {
  const book = loadBook();
  book.day = Math.max(book.day, Math.min(day, LAST_CAREER_DAY));
  lsSet(LS_BOOK, JSON.stringify(book));
}
function recordCareerWeek(week, stars, won) {
  const book = loadBook();
  book.stars[week - 1] = Math.max(book.stars[week - 1], stars);
  if (won) book.wins++;
  lsSet(LS_BOOK, JSON.stringify(book));
}

// ---------- Кінець дня ----------
// Викликає js/engine.js, доки state.day - ще день, який щойно закінчився. Повертає підсумок тижня { week, lost, stars, post }
// або null, якщо тиждень триває. post - нова посада або null
function closeCareerDay() {
  const isLast = state.day >= LAST_CAREER_DAY, week = getCareerWeek(state.day), lost = state.weekLost;
  if (!isLast && state.day % WEEK_DAYS.length) return null;
  const stars = getWeekStars(lost);
  state.stars[week - 1] = stars;
  state.weekLost = 0;
  state.won = isLast;
  recordCareerWeek(week, stars, isLast);
  return { week, lost, stars, post: CAREER_POSTS.find(p => p.weeks === week) || null };
}
