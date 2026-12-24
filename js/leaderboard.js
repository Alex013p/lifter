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

const LeaderboardService = {
  isCloud: Boolean(FIREBASE_DB_URL && FIREBASE_DB_URL.trim().startsWith('http')),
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
  async fetchRecords(mode, seedFilter = null) {
    let records = this.getLocal();
    if (this.isCloud) {
      try {
        const base = FIREBASE_DB_URL.replace(/\/+$/, '');
        const res = await fetch(`${base}/scores/${mode}.json`);
        if (res.ok) {
          const data = await res.json();
          if (data && typeof data === 'object') {
            const cloudList = Object.values(data).filter(r => r && typeof r.score === 'number');
            if (cloudList.length > 0) records = cloudList;
          }
        }
      } catch {}
    }
    return records
      .filter(r => r.mode === mode && (!seedFilter || r.seed === seedFilter))
      .sort((a, b) => b.score - a.score)
      .slice(0, 30);
  },
  async submit(rec) {
    if (!this.isRealistic(rec)) return false;
    const nick = (rec.nickname || 'Диспетчер').trim().slice(0, 16) || 'Диспетчер';
    const entry = { ...rec, nickname: nick, ts: Date.now() };

    const local = this.getLocal();
    const idx = local.findIndex(r => r.mode === entry.mode && r.nickname.toLowerCase() === nick.toLowerCase() && (r.seed === entry.seed || !entry.seed));
    let isNewLocal = false;
    if (idx >= 0) {
      if (entry.score > local[idx].score) { local[idx] = entry; isNewLocal = true; }
    } else {
      const bestSameNick = local.find(r => r.mode === entry.mode && r.nickname.toLowerCase() === nick.toLowerCase());
      if (!bestSameNick || entry.score > bestSameNick.score) isNewLocal = true;
      local.push(entry);
    }
    this.saveLocal(local);

    if (this.isCloud) {
      try {
        const base = FIREBASE_DB_URL.replace(/\/+$/, '');
        await fetch(`${base}/scores/${entry.mode}.json`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry)
        });
      } catch {}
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

async function renderLeaderboardModal() {
  const listEl = document.getElementById('leaderboardList');
  const badgeEl = document.getElementById('lbStorageBadge');
  badgeEl.textContent = LeaderboardService.isCloud ? 'Хмара' : 'Локально';

  const activeSeed = (state && !state.isDemo) ? state.seed : (incomingChallenge ? incomingChallenge.seed : null);
  const seedBtn = document.getElementById('lbScopeSeed');
  seedBtn.textContent = activeSeed ? `Зміна #${activeSeed}` : 'Ця зміна';

  listEl.innerHTML = '<div class="p-6 text-center text-xs text-slate-400">Завантаження рейтингу...</div>';
  const filtered = await LeaderboardService.fetchRecords(currentLbTab, currentLbScope === 'seed' ? activeSeed : null);
  const myNick = (playerNickname || '').trim().toLowerCase();
  document.getElementById('lbPlayerSummary').textContent = `Ваш нік: ${playerNickname || 'Диспетчер'}`;

  if (filtered.length === 0) {
    listEl.innerHTML = '<div class="p-6 text-center text-xs text-slate-400">У цій зміні ще немає записів. Зіграйте першими!</div>';
    return;
  }

  listEl.innerHTML = filtered.map((r, i) => {
    const isMe = myNick && r.nickname.toLowerCase() === myNick;
    const rankColor = i === 0 ? 'text-amber-300' : i === 1 ? 'text-slate-200' : i === 2 ? 'text-orange-300' : 'text-slate-400';
    const rowCls = isMe ? 'bg-amber-500/18 border-amber-400/55' : 'bg-slate-950/70 border-white/10';
    const meTag = isMe ? '<span class="text-[10px] text-amber-300 font-extrabold">(Ви)</span>' : '';
    const dayPart = r.mode === 'career' ? ` • День ${r.day}` : '';
    const seedPart = r.seed ? ` • #${escapeHtml(r.seed)}` : '';
    return `
      <div class="flex items-center justify-between px-3.5 py-2.5 rounded-2xl border ${rowCls}">
        <div class="flex items-center gap-2.5 min-w-0">
          <span class="w-7 text-center font-mono-led font-extrabold text-sm ${rankColor}">#${i + 1}</span>
          <div class="min-w-0">
            <div class="font-bold text-sm text-white truncate">${escapeHtml(r.nickname)} ${meTag}</div>
            <div class="text-[11px] text-slate-400">${escapeHtml(r.bestLift)} • Пасажирів: ${r.delivered}${dayPart}${seedPart}</div>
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
