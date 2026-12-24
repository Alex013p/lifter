// =========================================================================
// 4. UNIVERSAL LEADERBOARD SERVICE (Firebase REST + LocalStorage + Seed)
// =========================================================================
const SEED_RECORDS = [
  { nickname: 'Олександр', mode: 'shift',  seed: 'TOP1', score: 5650,  bestLift: 'KONE DX',        delivered: 112, day: 1 },
  { nickname: 'Ілля',      mode: 'shift',  seed: 'TOP2', score: 4280,  bestLift: 'Schindler 5500', delivered: 94,  day: 1 },
  { nickname: 'Марина',    mode: 'shift',  seed: 'TOP3', score: 3150,  bestLift: 'Otis Gen3',      delivered: 76,  day: 1 },
  { nickname: 'Дмитро',    mode: 'shift',  seed: 'TOP4', score: 2240,  bestLift: 'Хунь-Янь-3000',  delivered: 58,  day: 1 },
  { nickname: 'Тарас',     mode: 'shift',  seed: 'TOP5', score: 1650,  bestLift: 'СовЛіфт-79',     delivered: 44,  day: 1 },
  { nickname: 'Олександр', mode: 'career', seed: 'CAR1', score: 12400, bestLift: 'KONE DX',        delivered: 245, day: 7 },
  { nickname: 'Марина',    mode: 'career', seed: 'CAR2', score: 8650,  bestLift: 'Schindler 5500', delivered: 180, day: 5 },
  { nickname: 'Ілля',      mode: 'career', seed: 'CAR3', score: 5400,  bestLift: 'Otis Gen3',      delivered: 122, day: 4 },
  { nickname: 'Тарас',     mode: 'career', seed: 'CAR4', score: 3400,  bestLift: 'Хунь-Янь-3000',  delivered: 82,  day: 2 }
];

let playerNickname = lsGet(LS_NICK, '');
let currentLbTab = 'shift';
let currentLbScope = 'global';
let lbRenderId = 0; // щоб повільна відповідь для старої вкладки не затерла нову

const LB_FETCH_LIMIT = 100;   // скільки найкращих записів тягнемо з бази
const LB_SEED_LIMIT = 200;    // скільки записів тягнемо для однієї зміни
const LB_SHOW_LIMIT = 30;     // скільки рядків показуємо
const LB_TIMEOUT_MS = 8000;

function fetchWithTimeout(url, options = {}) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, LB_TIMEOUT_MS);
  return fetch(url, ctrl ? { ...options, signal: ctrl.signal } : options).finally(() => clearTimeout(timer));
}

const LeaderboardService = {
  isCloud: Boolean(FIREBASE_DB_URL && FIREBASE_DB_URL.trim().startsWith('http')),
  // Звідки взято останній показаний список: 'cloud', 'local' або 'offline' (хмара ввімкнена, але не відповіла)
  lastSource: 'local',
  // Надсилання останнього результату: таблиця чекає на нього, а звіт про зміну - ні
  pendingSubmit: Promise.resolve(),
  baseUrl() {
    return FIREBASE_DB_URL.trim().replace(/\/+$/, '');
  },
  isDemoRecord(r) {
    return SEED_RECORDS.some(d => d.mode === r.mode && d.seed === r.seed && d.nickname === r.nickname && d.score === r.score);
  },
  getLocal() {
    try { const raw = localStorage.getItem(LS_LB); if (raw) return JSON.parse(raw); } catch {}
    return [...SEED_RECORDS];
  },
  saveLocal(records) {
    lsSet(LS_LB, JSON.stringify(records));
  },
  isRealistic(rec) {
    const cap = (rec.delivered || 0) * 135 + (rec.cleanTrips || 0) * 70 + (rec.day || 1) * 300 + 1200;
    return typeof rec.score === 'number' && rec.score >= 0 && rec.score <= cap;
  },
  // Запис із бази не вважаємо чистим: беремо лише потрібні поля й перевіряємо їхні типи.
  cleanCloudRecord(raw, mode) {
    if (!raw || typeof raw !== 'object') return null;
    const num = v => (typeof v === 'number' && isFinite(v) ? v : null);
    const score = num(raw.score), delivered = num(raw.delivered), day = num(raw.day);
    if (score === null || delivered === null || day === null) return null;
    if (typeof raw.nickname !== 'string' || !raw.nickname.trim()) return null;
    const rec = {
      nickname: raw.nickname.trim().slice(0, 16),
      mode,
      seed: typeof raw.seed === 'string' ? raw.seed.slice(0, 6) : '',
      score,
      delivered,
      cleanTrips: num(raw.cleanTrips) || 0,
      day,
      bestLift: typeof raw.bestLift === 'string' ? raw.bestLift.slice(0, 24) : ''
    };
    return this.isRealistic(rec) ? rec : null;
  },
  // Повертає список записів або null, якщо хмара не відповіла.
  async fetchCloud(mode, seedFilter) {
    try {
      const q = seedFilter
        ? `orderBy=${encodeURIComponent('"seed"')}&equalTo=${encodeURIComponent(JSON.stringify(seedFilter))}&limitToLast=${LB_SEED_LIMIT}`
        : `orderBy=${encodeURIComponent('"score"')}&limitToLast=${LB_FETCH_LIMIT}`;
      const res = await fetchWithTimeout(`${this.baseUrl()}/scores/${mode}.json?${q}`);
      if (!res.ok) return null;
      const data = await res.json();
      if (!data) return [];
      if (typeof data !== 'object') return null;
      return Object.values(data).map(r => this.cleanCloudRecord(r, mode)).filter(Boolean);
    } catch {
      return null;
    }
  },
  // Один рядок на гравця: його найкращий результат.
  bestPerPlayer(records) {
    const best = new Map();
    for (const r of records) {
      const key = String(r.nickname || '').toLowerCase();
      const prev = best.get(key);
      if (!prev || r.score > prev.score) best.set(key, r);
    }
    return [...best.values()];
  },
  async fetchRecords(mode, seedFilter = null) {
    if (this.isCloud) await this.pendingSubmit;
    let records = this.isCloud ? await this.fetchCloud(mode, seedFilter) : null;
    if (records) {
      this.lastSource = 'cloud';
    } else {
      this.lastSource = this.isCloud ? 'offline' : 'local';
      records = this.getLocal().filter(r => r && r.mode === mode && (!seedFilter || r.seed === seedFilter));
      // Коли хмара ввімкнена, вигаданих гравців не показуємо навіть без зв'язку.
      if (this.isCloud) records = records.filter(r => !this.isDemoRecord(r));
    }
    // Без хмари лишаємо всі рядки: тезка вигаданого гравця має бачити й свій результат.
    return (this.isCloud ? this.bestPerPlayer(records) : records)
      .sort((a, b) => b.score - a.score)
      .slice(0, LB_SHOW_LIMIT);
  },
  async submit(rec) {
    if (!this.isRealistic(rec)) return false;
    const nick = (rec.nickname || 'Диспетчер').trim().slice(0, 16) || 'Диспетчер';
    const entry = { ...rec, nickname: nick, ts: Date.now() };

    const local = this.getLocal();
    const idx = local.findIndex(r => r.mode === entry.mode && r.nickname.toLowerCase() === nick.toLowerCase() && (r.seed === entry.seed || !entry.seed));
    let isNewLocal = false;
    let improvesSeedBest = true; // чи варто слати результат у хмару
    if (idx >= 0) {
      if (entry.score > local[idx].score) { local[idx] = entry; isNewLocal = true; }
      else improvesSeedBest = false;
    } else {
      const bestSameNick = local.find(r => !this.isDemoRecord(r) && r.mode === entry.mode && r.nickname.toLowerCase() === nick.toLowerCase());
      if (!bestSameNick || entry.score > bestSameNick.score) isNewLocal = true;
      local.push(entry);
    }
    this.saveLocal(local);

    // У хмару йде лише новий найкращий результат гравця в цій зміні й лише з очками, щоб не засмічувати базу.
    if (this.isCloud && improvesSeedBest && entry.score > 0) {
      // Час ставить сервер Firebase: годиннику телефона правила не довіряють.
      this.pendingSubmit = fetchWithTimeout(`${this.baseUrl()}/scores/${entry.mode}.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...entry, ts: { '.sv': 'timestamp' } })
      }).catch(() => {});
    }
    return isNewLocal;
  }
};

// Власний рекорд гравця в режимі або null. Вигадані гравці не мають ts, тому тезка не отримає чужий рекорд
function getOwnBest(mode, nickname) {
  try {
    const nick = nickname.trim().slice(0, 16).toLowerCase();
    const scores = LeaderboardService.getLocal()
      .filter(r => r.ts && r.score > 0 && r.mode === mode && r.nickname.toLowerCase() === nick)
      .map(r => r.score);
    return scores.length ? Math.max(...scores) : null;
  } catch { return null; } // пошкоджена таблиця в пам'яті не має ховати звіт
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
}

// Чия таблиця «Ця зміна»: поточної гри, виклику друга, а в меню - зміни дня
function getLbSeed() {
  if (state && !state.isDemo) return state.seed;
  if (incomingChallenge) return incomingChallenge.seed;
  return currentLbTab === 'shift' ? getDailyCode() : null;
}

async function renderLeaderboardModal() {
  const renderId = ++lbRenderId;
  const listEl = document.getElementById('leaderboardList');

  const activeSeed = getLbSeed();
  document.getElementById('lbScopeSeed').textContent = activeSeed === getDailyCode() ? 'Зміна дня' : 'Ця зміна';

  listEl.innerHTML = '<div class="p-6 text-center text-xs text-slate-400">Завантаження рейтингу...</div>';
  const filtered = await LeaderboardService.fetchRecords(currentLbTab, currentLbScope === 'seed' ? activeSeed : null);
  if (renderId !== lbRenderId) return;
  const isOffline = LeaderboardService.lastSource === 'offline';
  const myNick = (playerNickname || '').trim().toLowerCase();
  document.getElementById('lbPlayerSummary').textContent = playerNickname ? `Ваш нік: ${playerNickname}` : 'Нікнейм ще не вказано';

  if (filtered.length === 0) {
    const emptyText = isOffline ? 'Спільний рейтинг зараз недоступний.'
      : currentLbScope === 'seed' ? 'У цій зміні ще немає записів. Зіграйте першими!'
      : 'Записів ще немає. Перше місце вільне!';
    listEl.innerHTML = `<div class="p-6 text-center text-xs text-slate-400">${emptyText}</div>`;
    return;
  }

  // Без зв'язку показуємо результати з цього телефона, але прямо про це кажемо.
  const offlineNote = isOffline ? '<div class="px-3 py-2 text-center text-xs text-slate-400">Спільний рейтинг зараз недоступний. Це результати з цього телефона.</div>' : '';
  listEl.innerHTML = offlineNote + filtered.map((r, i) => {
    const isMe = myNick && r.nickname.toLowerCase() === myNick;
    const rankColor = i === 0 ? 'text-amber-300' : i === 1 ? 'text-slate-200' : i === 2 ? 'text-orange-300' : 'text-slate-400';
    const rowCls = isMe ? 'bg-amber-500/18 border-amber-400/55' : 'bg-slate-950/70 border-white/10';
    const meTag = isMe ? '<span class="text-[10px] text-amber-300 font-extrabold">(Ви)</span>' : '';
    const dayPart = r.mode === 'career' ? ` • День ${r.day}` : '';
    return `
      <div class="flex items-center justify-between px-3.5 py-2.5 rounded-2xl border ${rowCls}">
        <div class="flex items-center gap-2.5 min-w-0">
          <span class="w-7 text-center font-mono-led font-extrabold text-sm ${rankColor}">#${i + 1}</span>
          <div class="min-w-0">
            <div class="font-bold text-sm text-white truncate">${escapeHtml(r.nickname)} ${meTag}</div>
            <div class="text-[11px] text-slate-400">${escapeHtml(r.bestLift)} • Пасажирів: ${r.delivered}${dayPart}</div>
          </div>
        </div>
        <div class="font-mono-led font-extrabold text-base text-emerald-400">${r.score}</div>
      </div>
    `;
  }).join('');
}

function getShareUrl(hash) {
  if (window.location.protocol === 'file:' || window.location.origin === 'null') {
    return `${PUBLIC_URL}${hash}`;
  }
  return `${window.location.origin}${window.location.pathname}${hash}`;
}

// Відкриває системне вікно «Поділитися». Де його немає або воно не відкрилося, копіює текст.
// Посилання лишається в самому тексті: якщо передати його окремо, частина застосунків губить решту.
async function shareText(text, copiedMsg) {
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch (err) {
      // Гравець сам закрив вікно або воно вже відкрите
      if (err && (err.name === 'AbortError' || err.name === 'InvalidStateError')) return;
    }
  }
  copyTextToClipboard(text, copiedMsg);
}

function copyTextToClipboard(text, toastMsg) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let copied = false;
  try { copied = document.execCommand('copy'); } catch {}
  document.body.removeChild(ta);
  if (copied) {
    showToast(toastMsg);
    return;
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(toastMsg)).catch(() => {});
    }
  } catch {}
}
