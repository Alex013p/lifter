// =========================================================================
// 4c. ЛІЧИЛЬНИК ГРАВЦІВ: СКІЛЬКИ ПОЧАЛИ ЗМІНУ, ДОГРАЛИ Й ЗІГРАЛИ ЩЕ
// =========================================================================
// У базу йде лише «плюс один» до числа за день: ні ніка, ні позначки телефона, ні рахунку.
// Що сьогодні вже пораховано, пам'ятає сам телефон, тому одна людина за день - це одиниця, а не десять.
// Повтор зірваного дня кар'єри - та сама гра, а не «ще раз».
//   people - почали зміну, fresh - з них уперше, finished - дограли хоча б одну, again - дограли й почали ще
// Дограти - це дійти до звіту. Кар'єра може тривати довго, тому в ній досить і завершеного дня.

// { day, done: [пораховане за цей день], wait: { дата: [ще не надіслане] } }
function loadStats() {
  try {
    const s = JSON.parse(lsGet(LS_STATS, ''));
    if (s && Number.isFinite(s.day) && Array.isArray(s.done)) {
      return { day: s.day, done: s.done, wait: Object.fromEntries(Object.entries(s.wait || {}).filter(([, list]) => Array.isArray(list))) };
    }
  } catch {}
  return null;
}

function countStat(day, ...metrics) {
  const saved = loadStats();
  if (saved && saved.day === day + 1) return; // в іншій вкладці вже грають завтрашній день. Більша різниця - це збитий годинник
  const stats = saved && saved.day === day ? saved : { day, done: [], wait: saved ? saved.wait : {} };
  const added = metrics.filter(m => !stats.done.includes(m));
  if (!added.length) return;
  const date = new Date(day * 864e5).toISOString().slice(0, 10);
  stats.done.push(...added);
  stats.wait[date] = [...(stats.wait[date] || []), ...added];
  lsSet(LS_STATS, JSON.stringify(stats));
}

let statsQueue = Promise.resolve();
function flushStats() {
  statsQueue = statsQueue.then(sendStats).catch(() => {});
  return statsQueue;
}

async function sendStats() {
  for (const [date, metrics] of Object.entries((loadStats() || { wait: {} }).wait)) {
    const plusOne = Object.fromEntries(metrics.map(m => [m, { '.sv': { increment: 1 } }]));
    let status;
    try {
      const res = await fetchWithTimeout(`${STATS_DB_URL}/stats/${date}.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(plusOne)
      });
      status = res.status;
    } catch { return; } // немає зв'язку: спробуємо наступного разу
    if (status === 429 || status >= 500) return;
    // Прийнято або відхилено правилами: удруге не надсилаємо. Пам'ять читаємо знову, бо за цей час могло додатися нове.
    const stats = loadStats();
    if (!stats) return;
    stats.wait[date] = (stats.wait[date] || []).filter(m => !metrics.includes(m));
    if (!stats.wait[date].length) delete stats.wait[date];
    lsSet(LS_STATS, JSON.stringify(stats));
  }
}

// Лічильник ніколи не має зупинити гру, тому помилку в ньому гравець не помітить
function countShiftStart(isRetry) {
  if (!STATS_DB_URL) return;
  try {
    // Телефон без пам'яті щоразу здавався б новою людиною, тому його не рахуємо: setItem кине помилку
    localStorage.setItem(LS_STATS, localStorage.getItem(LS_STATS) || '{}');
    const day = state.statsDay = getDailyDay();
    const stats = loadStats();
    const isFresh = !stats && !lsGet(LS_TUT, '') && !LeaderboardService.getLocal().length;
    countStat(day, 'people', ...(isFresh ? ['fresh'] : []));
    if (stats && stats.day === day && stats.done.includes('finished') && !isRetry) countStat(day, 'again');
    flushStats();
  } catch {}
}

function countShiftEnd() {
  if (!STATS_DB_URL || !state.statsDay) return;
  try {
    countStat(state.statsDay, 'finished');
    // Кар'єру можна продовжити в тій самій вкладці й назавтра
    if (!state.gameOver) countStat(state.statsDay = getDailyDay(), 'people');
    flushStats();
  } catch {}
}
