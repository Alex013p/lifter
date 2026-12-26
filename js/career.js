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

// Що зроблено за день, який щойно закінчився. Відлік - від ранкового знімка, тому рахуємо до нового збереження
function getDayResult() {
  const morning = state.checkpoint || { delivered: 0, totalEarned: 0 };
  return { day: state.day, delivered: state.delivered - morning.delivered, earned: state.totalEarned - morning.totalEarned, lost: state.dayLost };
}

// ---------- Вигляд зірок і книжки ----------
const STAR_PATH = 'M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3l-5.3-5 7.2-.9z';
// Рядок із трьох зірок, перші count світяться
function renderStars(count) {
  return `<span class="stars" role="img" aria-label="Зірок: ${count} з ${WEEK_STARS.length}">${WEEK_STARS.map((_, i) =>
    `<svg viewBox="0 0 24 24" class="${i < count ? 'is-on' : ''}" aria-hidden="true"><path d="${STAR_PATH}"/></svg>`).join('')}</span>`;
}

// Чого забракло до наступної зірки, або похвала
function getStarsHint({ lost, stars }) {
  const goal = WEEK_STARS[stars];
  if (goal === undefined) return 'Жодного втраченого!';
  return lost === null ? '' : `Втрачено ${lost}. Для ${stars === 1 ? '★★' : '★★★'} - ${goal ? `не більше ${goal}` : 'жодного'}.`;
}

// Десять тижнів із зірками. current - тиждень, який гравець проходить зараз
function renderBookWeeks(stars, current = 0) {
  return `<div class="book-weeks">${Array.from({ length: CAREER_WEEKS }, (_, i) =>
    `<div class="${i + 1 === current ? 'is-now' : ''}"><span>${i + 1}</span>${renderStars(stars[i] || 0)}</div>`).join('')}</div>`;
}

// Трудова книжка у вікні кар'єри. Новачкові показувати ще нічого
function renderBook() {
  const book = loadBook(), el = document.getElementById('modeBook'), show = shownMode === 'career' && book.day > 1;
  el.classList.toggle('hidden', !show);
  if (!show) return;
  const post = getPost(getWeeksDone(book.day, book.wins > 0));
  el.innerHTML = `
    <div class="book-head"><b>${post.name}</b><span>${sumStars(book.stars)} із ${MAX_CAREER_STARS} зірок</span></div>
    ${renderBookWeeks(book.stars)}
    <p>${book.wins ? "Кар'єру пройдено." : `Найдалі: ${formatCareerDay(book.day).toLowerCase()}.`} <br>★ тиждень пройдено, ★★ не більше ${WEEK_STARS[1]} втрат, ★★★ жодної</p>`;
}

// Звіт кар'єри: порівнюємо з найдальшим днем за всі попередні спроби, а потім кажемо, скільки лишилося до нової посади
function getCareerGoals({ day: realDay, bestDay, won, stars }) {
  if (won) return { title: CAREER_POSTS.at(-1).name, text: sumStars(stars) === MAX_CAREER_STARS ? `Усі ${MAX_CAREER_STARS} зірок. Кращого диспетчера немає!` : `Зірок ${sumStars(stars)} із ${MAX_CAREER_STARS}. Решту добереш у новій кар'єрі.`, part: 1, isRecord: false };
  const day = Math.min(realDay, LAST_CAREER_DAY); // старі збереження бувають і за 50-м днем
  const next = getNextPost(getWeeksDone(Math.max(day, bestDay))), postLeft = next.weeks * WEEK_DAYS.length - day + 1;
  // Головний диспетчер уже дійшов до кінця, рекорд і посаду йому не перевершити: рахуємо лише до фіналу
  if (loadBook().wins) return { title: `До фіналу забракло ${formatDays(LAST_CAREER_DAY - day + 1)}`, text: '', part: (day - 1) / LAST_CAREER_DAY, isRecord: false };
  const post = `${next.goal} забракло ${formatDays(postLeft)}`;
  if (day < bestDay) return { title: `До рекорду забракло ${formatDays(bestDay - day)}`, text: post, part: day / bestDay, isRecord: false };
  return { title: post, text: day > bestDay || day === 1 ? '' : 'Рекорд повторено', part: (day - 1) / (next.weeks * WEEK_DAYS.length), isRecord: day > Math.max(1, bestDay) };
}
