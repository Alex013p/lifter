// =========================================================================
// 4c. LEAGUE: A WEEK OF DAILY SHIFTS FOR ONE GROUP OF FRIENDS
// =========================================================================
// Ліга не потребує власних правил бази: її записи лежать серед записів спринту. Замість коду зміни в них
// стоїть код таблиці тижня: 5 символів із коду ліги й номера тижня та цифра дня (1 - понеділок, 7 - неділя,
// 0 - «гравець тут»). Сам код ліги в базу не потрапляє, тому чужий за записами ліги не знайде.
// Запис починається з літери L і мітки гравця: за нею нікнейм можна змінити посеред тижня.
const LEAGUE_NAME = "Наш під'їзд";
const LEAGUE_NAME_MAX = 24;
const LEAGUE_BEST_DAYS = 5;        // скільки найкращих днів тижня йде в залік
const LEAGUE_FETCH_LIMIT = 1000;
const LEAGUE_PAUSE_MS = 60000;     // меню питає базу не частіше
const LEAGUE_LATE_MS = 15 * 60000; // зміну почато до півночі, а дограно після неї
const LEAGUE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LEAGUE_ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

let leagueInvite = null;  // { code, name }: ліга, куди кличе посилання
let leagueWeeks = {};     // { код таблиці: { at, rows } }: що відповіла база
let leagueRenderId = 0;
let leagueLeaveAsked = false;
let leagueSyncing = Promise.resolve();

function randomChars(chars, n) { return Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join(''); }

// 01.01.1970 був четвер, тому понеділок - це день, для якого (day + 3) ділиться на 7
function getWeekStart(day = getDailyDay()) { return day - (day + 3) % 7; }

function getLeaguePrefix(code, weekStart) {
  let n = hashSeedStr(`${code}:${weekStart}`);
  let out = String.fromCharCode(65 + n % 26); // перша літера відрізняє таблицю від коду зміни дня, де самі цифри
  n = Math.floor(n / 26);
  for (let i = 0; i < 4; i++) { out += (n % 36).toString(36).toUpperCase(); n = Math.floor(n / 36); }
  return out;
}

function cleanLeagueName(name) {
  return String(name || '').replace(/[\s\p{C}]+/gu, ' ').trim().slice(0, LEAGUE_NAME_MAX).trim() || LEAGUE_NAME;
}

// { code, name, tag, from: тиждень вступу, here: 'тиждень:нікнейм', sent: { день: рахунок }, seen: переглянутий підсумок тижня }
function loadLeague() {
  try {
    const l = JSON.parse(lsGet(LS_LEAGUE, ''));
    if (!l || !/^[A-Z0-9]{6}$/.test(l.code) || !/^[A-Za-z0-9]{9}$/.test(l.tag) || !Number.isFinite(l.from)) return null;
    return { ...l, name: cleanLeagueName(l.name), sent: l.sent || {} };
  } catch { return null; }
}
function saveLeague(league) { lsSet(LS_LEAGUE, league ? JSON.stringify(league) : ''); }

function joinLeague(code, name) {
  const from = getWeekStart();
  saveLeague({ code, name: cleanLeagueName(name), tag: randomChars(LEAGUE_ID_CHARS, 9), from, here: '', sent: {}, seen: from });
  leagueWeeks = {};
  setLeagueInvite(null);
}

// ---------- Посилання ----------
// Апостроф і дужки кодуємо теж: на них частина чатів обриває посилання
function getLeagueUrl(league) {
  const name = encodeURIComponent(league.name).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return getShareUrl(`#liga=${league.code}&name=${name}`);
}

function parseLeagueInvite() {
  const [, code, name] = /^#liga=([a-z0-9]{6})(?:&name=([^&]*))?/i.exec(window.location.hash || '') || [];
  return code ? { code: code.toUpperCase(), name: cleanLeagueName(safeDecode(name || '')) } : null;
}

function setLeagueInvite(invite) {
  leagueInvite = invite;
  if (invite) {
    const mine = loadLeague();
    document.getElementById('leagueInviteText').innerHTML = `Тебе кличуть у лігу <b>«${escapeHtml(invite.name)}»</b>. Тисни «Їдемо»!${mine ? ` З ліги «${escapeHtml(mine.name)}» ти вийдеш.` : ''}`;
  }
}

function buildLeagueText(league, rows) {
  const top = rows && rows[0] && rows[0].total > 0 ? [`Зараз попереду ${rows[0].nick}: ${rows[0].total}.`] : [];
  return [
    `Кличу тебе в лігу «${league.name}» у грі «Година пік: ліфтер».`,
    'Щодня одна зміна на 3 хвилини, однакова для всіх. Найкращий за тиждень - Диспетчер тижня.',
    ...top,
    getLeagueUrl(league)
  ].join('\n');
}

function shareLeague() {
  const league = loadLeague();
  if (league) shareText(buildLeagueText(league, getLeagueRows(league, getWeekStart())), 'Запрошення скопійовано! Тепер надішли його друзям.');
}

// ---------- Надсилання ----------
// Найкращий власний результат зміни дня, зіграної саме того дня
function getOwnDailyRecord(day) {
  const nick = playerNickname.trim().toLowerCase(), code = getDailyCode(day);
  return LeaderboardService.getLocal()
    .filter(r => r.mode === 'shift' && r.seed === code && r.score > 0 && r.nickname.toLowerCase() === nick && LeaderboardService.isRealistic(r)
      && [r.ts, r.ts - LEAGUE_LATE_MS].some(ts => getDailyDay(new Date(ts)) === day))
    .reduce((a, r) => (a && a.score >= r.score ? a : r), null);
}

// true - запис прийнято або його відхилили правила, і вдруге пробувати немає сенсу
async function putLeagueRecord(league, weekStart, slot, rec) {
  const seed = getLeaguePrefix(league.code, weekStart) + slot;
  const { score, bestLift, delivered, cleanTrips } = rec;
  try {
    const res = await fetchWithTimeout(`${LeaderboardService.baseUrl()}/scores/shift/L${league.tag}${randomChars(LEAGUE_ID_CHARS, 10)}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: playerNickname.trim().slice(0, 16), mode: 'shift', seed, score, bestLift, delivered, cleanTrips, day: 1, ts: { '.sv': 'timestamp' } })
    });
    return res.status !== 429 && res.status < 500;
  } catch { return false; }
}

function markLeagueStale(league, weekStart) {
  const saved = leagueWeeks[getLeaguePrefix(league.code, weekStart)];
  if (saved) saved.at = -Infinity;
}

// Надсилає все, чого ліга ще не бачила: «гравець тут» раз на тиждень і рахунки цього й минулого тижня
async function sendLeague() {
  const league = loadLeague();
  if (!league || !LeaderboardService.isCloud || !playerNickname) return;
  const today = getDailyDay(), week = getWeekStart(today);
  // Поки запит летів, гравець міг вийти з ліги або перейти в іншу
  const remember = change => {
    const now = loadLeague();
    if (!now || now.tag !== league.tag) return false;
    change(now); saveLeague(now);
    return true;
  };
  const here = `${week}:${playerNickname}`;
  if (league.here !== here) {
    if (!await putLeagueRecord(league, week, 0, { score: 0, bestLift: '', delivered: 0, cleanTrips: 0 })) return;
    if (!remember(l => { l.here = here; markLeagueStale(l, week); })) return;
  }
  for (let day = Math.max(league.from, week - 7); day <= today; day++) {
    const rec = getOwnDailyRecord(day);
    if (!rec || rec.score <= (league.sent[day] || 0)) continue;
    const start = getWeekStart(day);
    if (!await putLeagueRecord(league, start, day - start + 1, rec)) return;
    const saved = remember(l => {
      l.sent = Object.fromEntries(Object.entries({ ...l.sent, [day]: rec.score }).filter(([d]) => d >= week - 7));
      markLeagueStale(l, start);
    });
    if (!saved) return;
  }
}
function syncLeague() {
  leagueSyncing = leagueSyncing.then(sendLeague).catch(() => {});
  return leagueSyncing;
}

// ---------- Таблиця ----------
// Рядки тижня: { nick, tags, days: [7 рахунків], total }, найкращі зверху
function buildLeagueRows(data, prefix, weekStart, today = getDailyDay()) {
  const byTag = new Map();
  for (const [id, raw] of Object.entries(data || {})) {
    const rec = LeaderboardService.cleanCloudRecord(raw, 'shift');
    if (!rec || !/^L[A-Za-z0-9]{19}$/.test(id) || rec.seed.length !== 6 || !rec.seed.startsWith(prefix)) continue;
    const slot = Number(rec.seed[5]), ts = Number(raw.ts) || 0;
    if (!(slot >= 0 && slot <= 7) || weekStart + slot - 1 > today) continue;
    const tag = id.slice(1, 10);
    const row = byTag.get(tag) || { tags: [tag], nick: '', ts: -1, days: Array(7).fill(0) };
    if (ts >= row.ts) { row.ts = ts; row.nick = rec.nickname; }
    if (slot) row.days[slot - 1] = Math.max(row.days[slot - 1], rec.score);
    byTag.set(tag, row);
  }
  // Той самий нікнейм на телефоні й комп'ютері - один гравець, як і в таблиці лідерів
  const byNick = new Map();
  for (const row of byTag.values()) {
    const key = row.nick.toLowerCase(), prev = byNick.get(key);
    if (prev) { prev.tags.push(...row.tags); prev.days = prev.days.map((s, i) => Math.max(s, row.days[i])); }
    else byNick.set(key, row);
  }
  return [...byNick.values()]
    .map(r => ({ nick: r.nick, tags: r.tags, days: r.days, total: [...r.days].sort((a, b) => b - a).slice(0, LEAGUE_BEST_DAYS).reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.total - a.total || a.nick.localeCompare(b.nick, 'uk'));
}

function getLeagueRows(league, weekStart) {
  const saved = leagueWeeks[getLeaguePrefix(league.code, weekStart)];
  return saved ? saved.rows : null;
}

async function fetchLeagueWeek(league, weekStart, maxAge) {
  const prefix = getLeaguePrefix(league.code, weekStart), saved = leagueWeeks[prefix];
  if (saved && performance.now() - saved.at < maxAge) return true;
  try {
    const q = `orderBy=${encodeURIComponent('"seed"')}&startAt=${encodeURIComponent(`"${prefix}0"`)}&endAt=${encodeURIComponent(`"${prefix}7"`)}&limitToLast=${LEAGUE_FETCH_LIMIT}`;
    const res = await fetchWithTimeout(`${LeaderboardService.baseUrl()}/scores/shift.json?${q}`);
    if (!res.ok) return false;
    leagueWeeks[prefix] = { at: performance.now(), rows: buildLeagueRows(await res.json(), prefix, weekStart) };
    return true;
  } catch { return false; }
}

// Надсилає своє й бере свіжу таблицю цього та минулого тижня. false - база не відповіла
async function loadLeagueTable(maxAge) {
  const league = loadLeague();
  if (!league || !LeaderboardService.isCloud) return false;
  await syncLeague();
  const week = getWeekStart();
  const [now] = await Promise.all([fetchLeagueWeek(league, week, maxAge), fetchLeagueWeek(league, week - 7, LEAGUE_PAUSE_MS * 10)]);
  return now;
}

// Хто виграв минулий тиждень. Сам із собою ніхто не змагається, тому потрібні хоча б двоє з очками
function getLeagueWinners(league) {
  const rows = (getLeagueRows(league, getWeekStart() - 7) || []).filter(r => r.total > 0);
  return rows.length > 1 ? rows.filter(r => r.total === rows[0].total) : [];
}

function isLeagueMe(league, row) { return row.tags.includes(league.tag); }

function getLeaguePlace(league) {
  const rows = getLeagueRows(league, getWeekStart());
  const me = rows ? rows.findIndex(r => isLeagueMe(league, r)) : -1;
  if (me < 0) return '';
  if (!rows[me].total) return 'Зіграй зміну дня, щоб отримати очки';
  const place = rows.findIndex(r => r.total === rows[me].total) + 1, others = rows.filter((r, i) => i !== me && r.total > 0);
  if (!others.length) return 'Поки що очки є лише в тебе';
  const gap = Math.abs(rows[me].total - (place > 1 ? rows[0].total : others[0].total));
  return `Місце ${place} з ${rows.length}, ${place > 1 ? `до першого ${gap}` : gap ? `відрив ${gap}` : 'очок порівну'}`;
}

// ---------- Меню й звіт ----------
function renderLeaguePlate() {
  const league = loadLeague(), week = getWeekStart();
  const winners = league && league.seen < week ? getLeagueWinners(league) : [];
  document.getElementById('leaguePlateTitle').textContent = league ? `Ліга «${league.name}»` : "Ліга під'їзду";
  document.getElementById('leaguePlateText').textContent = !league ? 'Збери друзів і виграй тиждень'
    : winners.length ? `Диспетчер тижня: ${winners.map(r => (isLeagueMe(league, r) ? 'ти!' : r.nick)).join(', ')}`
    : getLeaguePlace(league) || 'Таблиця цього тижня';
  document.getElementById('leaguePlateNew').classList.toggle('hidden', !winners.length);
}

async function refreshLeague() {
  renderLeaguePlate();
  if (document.hidden || !document.body.classList.contains('in-menu')) return;
  if (await loadLeagueTable(LEAGUE_PAUSE_MS)) renderLeaguePlate();
}

// Рядок у звіті: лише після зміни дня, бо інші зміни в лігу не йдуть
async function renderEndLeague() {
  const el = document.getElementById('endLeague'), league = loadLeague(), played = state;
  const counts = Boolean(league && state.dailyDay);
  document.getElementById('btnEndLb').textContent = counts ? 'Ліга' : 'Лідери';
  el.classList.toggle('hidden', !counts);
  if (!counts) return;
  el.textContent = 'Результат пішов у лігу';
  const ok = await loadLeagueTable(0);
  if (state !== played) return;
  const place = ok ? getLeaguePlace(league) : '';
  el.textContent = place ? `Ліга: ${place[0].toLowerCase()}${place.slice(1)}` : 'Результат піде в лігу, щойно буде зв\'язок';
}

// ---------- Вікно ----------
function openLeague() {
  const typed = readNickname();
  if (typed) { playerNickname = typed; lsSet(LS_NICK, typed); }
  document.getElementById('leagueNameInput').value = LEAGUE_NAME;
  document.getElementById('leagueModal').classList.remove('hidden');
  windowTapAt = performance.now();
  renderLeagueModal();
}
function closeLeague() {
  leagueRenderId++;
  document.getElementById('leagueModal').classList.add('hidden');
  guardMenuTap(); // другий дотик подвійного по ✕ влучив би в кнопку меню під вікном
  refreshMenu();
}

function resetLeagueLeave() {
  leagueLeaveAsked = false;
  document.getElementById('btnLeagueLeave').textContent = 'Вийти з ліги';
}

function renderLeagueRow(league, row, i, rows, weekDay, winners) {
  const me = isLeagueMe(league, row), today = row.days[weekDay];
  const lamps = row.days.map(s => `<i class="${s ? 'is-on' : ''}"></i>`).join('');
  const star = winners.some(w => w.nick.toLowerCase() === row.nick.toLowerCase()) ? '<span class="league-star" title="Диспетчер минулого тижня">★</span> ' : '';
  return `
    <div class="lb-row ${me ? 'is-me' : ''}">
      <span class="lb-place">${row.total ? rows.findIndex(r => r.total === row.total) + 1 : '-'}</span>
      <div class="min-w-0 flex-1">
        <div class="lb-nick truncate">${star}${escapeHtml(row.nick)}${me ? ' (ти)' : ''}</div>
        <div class="lb-info league-days"><span class="lamps" aria-hidden="true">${lamps}</span><span>${today ? `сьогодні ${today}` : 'сьогодні ще без очок'}</span></div>
      </div>
      <span class="lb-score">${row.total}</span>
    </div>`;
}

function renderLeagueTable(league, ok) {
  const week = getWeekStart(), weekDay = getDailyDay() - week, listEl = document.getElementById('leagueList');
  const rows = getLeagueRows(league, week), winners = getLeagueWinners(league), winEl = document.getElementById('leagueWinner');
  winEl.classList.toggle('hidden', !winners.length);
  if (winners.length) {
    winEl.innerHTML = `<b>★ Диспетчер минулого тижня</b><span>${winners.map(r => escapeHtml(r.nick)).join(', ')}, ${winners[0].total}</span>`;
    if (league.seen < week) saveLeague({ ...loadLeague(), seen: week });
  }
  if (!rows) {
    listEl.innerHTML = `<div class="lb-note">${ok === null ? 'Завантаження таблиці...' : 'Ліга зараз недоступна. Твої очки збережено, вони потраплять у таблицю, щойно буде зв\'язок.'}</div>`;
    return;
  }
  const here = new Set(rows.map(r => r.nick.toLowerCase()));
  const away = (getLeagueRows(league, week - 7) || []).filter(r => !here.has(r.nick.toLowerCase())).map(r => r.nick);
  const notes = [
    ...(ok === false ? ["Немає зв'язку, таблиця може бути застаріла."] : []),
    ...(rows.length < 2 && !away.length ? ['Поки що ти тут без суперників. Поклич друзів!'] : []),
    ...(away.length ? [`Цього тижня ще не заходили: ${away.join(', ')}`] : []),
    ...(/^Диспетчер \d{4}$/.test(playerNickname) ? [`Друзі бачать тебе як «${playerNickname}». Нікнейм можна змінити в меню.`] : [])
  ];
  listEl.innerHTML = rows.map((r, i) => renderLeagueRow(league, r, i, rows, weekDay, winners)).join('') + notes.map(n => `<div class="lb-note league-note">${escapeHtml(n)}</div>`).join('');
}

async function renderLeagueModal() {
  const renderId = ++leagueRenderId, league = loadLeague(), left = 7 - (getDailyDay() - getWeekStart());
  document.getElementById('leagueTitle').textContent = league ? league.name : "Ліга під'їзду";
  document.getElementById('leagueInside').classList.toggle('hidden', !league);
  document.getElementById('leagueOutside').classList.toggle('hidden', Boolean(league));
  if (!league) return;
  resetLeagueLeave();
  document.getElementById('leagueWeek').textContent = left === 1 ? 'Сьогодні фінал' : `До фіналу ${formatDays(left - 1)}`;
  renderLeagueTable(league, null);
  const ok = await loadLeagueTable(0);
  if (renderId === leagueRenderId) renderLeagueTable(loadLeague() || league, ok);
}

function createLeague() {
  if (!takeNickname()) { closeLeague(); return; }
  joinLeague(randomChars(LEAGUE_CHARS, 6), document.getElementById('leagueNameInput').value);
  shareLeague();
  renderLeagueModal();
}

function leaveLeague() {
  if (!leagueLeaveAsked) {
    leagueLeaveAsked = true;
    document.getElementById('btnLeagueLeave').textContent = 'Точно вийти?';
    return;
  }
  saveLeague(null);
  leagueWeeks = {};
  closeLeague();
  showToast('Ти вже не в лізі');
}

// «Їдемо» за запрошенням: одразу в лігу й у зміну дня
function startLeagueInvite() {
  if (!takeNickname()) return;
  joinLeague(leagueInvite.code, leagueInvite.name);
  startDailyShift();
}
