// =========================================================================
// 4. UNIVERSAL LEADERBOARD SERVICE (Firebase REST + LocalStorage)
// =========================================================================
let playerNickname = lsGet(LS_NICK, '');
let currentLbTab = 'shift';
let currentLbScope = 'global';
// За що дають місця. Стоїть під вкладками: у хардкорі в рядку є і час, і очки
const LB_RULES = {
  shift: 'Хто набрав найбільше очок за 3 хвилини',
  hardcore: 'Хто набрав найбільше очок, доки тримався',
  career: "Хто набрав найбільше очок за всю кар'єру"
};
let lbRenderId = 0; // щоб повільна відповідь для старої вкладки не затерла нову

const LB_FETCH_LIMIT = 200;   // скільки найкращих записів тягнемо з бази. Рахунок гравця ліги лежить там двічі
const LB_SEED_LIMIT = 200;    // скільки записів тягнемо для зміни дня
const LB_SHOW_LIMIT = 30;     // скільки рядків показуємо
const LB_SEND_LIMIT = 5;      // скільки ненадісланих результатів відправляємо за раз
const LB_TIMEOUT_MS = 8000;

// Правила бази знають лише спринт і кар'єру, тому хардкор лежить у гілці спринту, а впізнає його гра за літерою X:
// з неї починаються і id запису, і код зміни. Далі в id стоїть рахунок, тому найкращі записи - останні за абеткою.
// У полі score в них нуль, щоб хардкор не витісняв спринт із його найкращих записів, а в полі ліфта - скільки протримано,
// «1:47» (docs/firebase.md). З літери H починалися записи хардкору до 7.37.0: правила були інші, тому їх уже не читаємо
const HARDCORE_MARK = 'X';
function isHeldTime(text) { return /^\d+:\d\d$/.test(text); }
const SHIFT_MAX_DELIVERED = 200; // більше на запис спринту чи хардкору правила бази не приймають
// Після скидання 26.12.2026 гра сама складає id і ставить у ньому позначку: на початку, а в хардкорі після рахунку.
// Від першого скидання до другого позначкою було саме «_», а дефіса в решті id немає. Записи без нинішньої позначки -
// це результати до скидання або зі старої версії, яку хтось ще не закрив. Таблиця їх пропускає
const SEASON_MARK = '_-';
const ID_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
function makeRecordId(mode, score) {
  const head = (mode === 'hardcore' ? HARDCORE_MARK + String(Math.min(999999, score)).padStart(6, '0') : '') + SEASON_MARK;
  return head + Array.from({ length: 20 - head.length }, () => ID_CHARS[Math.floor(Math.random() * ID_CHARS.length)]).join('');
}
// Чи належить запис цій таблиці. Заразом відсіює записи ліги (id з літери L): це копії результатів зміни дня
function isBoardId(id, isHardcore) { return isHardcore ? id[0] === HARDCORE_MARK && id.startsWith(SEASON_MARK, 7) : id.startsWith(SEASON_MARK); }
function readHardcoreScore(id) { return Number(id.slice(1, 7)); }

function fetchWithTimeout(url, options = {}) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, LB_TIMEOUT_MS);
  return fetch(url, ctrl ? { ...options, signal: ctrl.signal } : options).finally(() => clearTimeout(timer));
}

const LeaderboardService = {
  isCloud: Boolean(FIREBASE_DB_URL && FIREBASE_DB_URL.trim().startsWith('http')),
  // Звідки взято останній показаний список: 'cloud', 'local' або 'offline' (хмара ввімкнена, але не відповіла)
  lastSource: 'local',
  // Надсилання результатів: таблиця чекає, доки воно скінчиться, а звіт про зміну - ні
  pendingSubmit: Promise.resolve(),
  baseUrl() {
    return FIREBASE_DB_URL.trim().replace(/\/+$/, '');
  },
  // Записи без ts - це вигадані гравці, яких старі версії гри зберігали разом зі справжніми. Хардкор без часу - це старі правила
  getLocal() {
    try {
      const records = JSON.parse(localStorage.getItem(LS_LB));
      if (Array.isArray(records)) return records.filter(r => r && r.ts && typeof r.nickname === 'string' && (r.mode !== 'hardcore' || isHeldTime(r.bestLift)));
    } catch {}
    return [];
  },
  saveLocal(records) {
    lsSet(LS_LB, JSON.stringify(records));
  },
  // Чи могла гра дати такий результат. Межі з запасом: за зміну приходить до 141 людини, за день кар'єри в середньому до 71,
  // а чистий рейс - це троє. Ті самі межі - у правилах бази (docs/firebase.rules.json). У хардкорі бот довозив щонайбільше 250
  isRealistic(rec) {
    const day = rec.day || 1, isCareer = rec.mode === 'career', maxDelivered = isCareer ? day * 80 : rec.mode === 'hardcore' ? 400 : SHIFT_MAX_DELIVERED;
    if (day > (isCareer ? LAST_CAREER_DAY + 1 : 1) || rec.delivered > maxDelivered || rec.cleanTrips * 3 > rec.delivered) return false;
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
      seed: typeof raw.seed === 'string' ? raw.seed.slice(mode === 'hardcore' ? 1 : 0, 6) : '', // у хардкорі перша літера - позначка режиму
      score,
      delivered,
      cleanTrips: num(raw.cleanTrips) || 0,
      day,
      bestLift: typeof raw.bestLift === 'string' ? raw.bestLift.slice(0, 24) : ''
    };
    return this.isRealistic(rec) && (mode !== 'hardcore' || isHeldTime(rec.bestLift)) ? rec : null;
  },
  // Повертає список записів або null, якщо хмара не відповіла.
  async fetchCloud(mode, seedFilter) {
    const isHardcore = mode === 'hardcore', text = s => encodeURIComponent(JSON.stringify(s));
    try {
      const q = seedFilter
        ? `orderBy=${text('seed')}&equalTo=${text(seedFilter)}&limitToLast=${LB_SEED_LIMIT}`
        : isHardcore
          ? `orderBy=${text('$key')}&startAt=${text(HARDCORE_MARK)}&endAt=${text(`${HARDCORE_MARK}~`)}&limitToLast=${LB_FETCH_LIMIT}`
          : `orderBy=${text('score')}&limitToLast=${LB_FETCH_LIMIT}`;
      const res = await fetchWithTimeout(`${this.baseUrl()}/scores/${isHardcore ? 'shift' : mode}.json?${q}`);
      if (!res.ok) return null;
      const data = await res.json();
      if (!data) return [];
      if (typeof data !== 'object') return null;
      return Object.entries(data).filter(([id]) => isBoardId(id, isHardcore))
        .map(([id, r]) => this.cleanCloudRecord(isHardcore ? { ...r, score: readHardcoreScore(id) } : r, mode)).filter(Boolean);
    } catch {
      return null;
    }
  },
  // До версії 7.45.0 новачок грав під готовим нікнеймом «Диспетчер 4721». Щойно впише власний, його рекорди переходять на нього.
  // Видалити рядок із бази не можна, тому результат надсилаємо ще раз, а старий двійник ховає hideReadyTwins
  // Так само переходять і результати під нікнеймом lost, який виявився чужим: у базу вони ще не йшли
  claimReadyRecords(nickname, lost = '') {
    const nick = nickname.trim().slice(0, 16);
    if (!nick || isReadyNickname(nick)) return;
    const isOld = r => isReadyNickname(r.nickname) || (lost && getNickKey(r.nickname) === getNickKey(lost));
    const records = this.getLocal();
    if (!records.some(isOld)) return;
    const kept = new Map(); // для кожної зміни один запис на нікнейм, як і в submit
    for (const r of records) {
      const isReady = isOld(r);
      const rec = isReady ? { ...r, nickname: nick } : r;
      if (isReady && rec.sent) { delete rec.sent; rec.pending = true; }
      const key = [rec.mode, rec.seed, rec.nickname.toLowerCase()].join('|'), prev = kept.get(key);
      if (!prev || rec.score > prev.score) kept.set(key, rec);
    }
    this.saveLocal([...kept.values()]);
    if (this.isCloud) this.flushPending();
  },
  // Той самий результат під готовим і під власним нікнеймом - це один гравець. Тоді ховаємо всі рядки готового
  // нікнейма: у базі могли лишитися й гірші спроби, які телефон уже замінив кращими
  hideReadyTwins(records) {
    const key = r => [r.seed, r.score, r.delivered, r.cleanTrips].join('|');
    const named = new Set(records.filter(r => !isReadyNickname(r.nickname)).map(key));
    const renamed = new Set(records.filter(r => isReadyNickname(r.nickname) && named.has(key(r))).map(r => r.nickname));
    return records.filter(r => !renamed.has(r.nickname));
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
    if (this.isCloud) await this.flushPending();
    let records = this.isCloud ? await this.fetchCloud(mode, seedFilter) : null;
    if (records) {
      this.lastSource = 'cloud';
    } else {
      this.lastSource = this.isCloud ? 'offline' : 'local';
      records = this.getLocal().filter(r => r.mode === mode && (!seedFilter || r.seed === seedFilter));
    }
    return this.bestPerPlayer(this.hideReadyTwins(records))
      .sort((a, b) => b.score - a.score)
      .slice(0, LB_SHOW_LIMIT);
  },
  // Надсилає результати, які ще не в хмарі, зокрема зіграні без інтернету. Черга одна, тому дублів немає.
  flushPending() {
    this.pendingSubmit = this.pendingSubmit.then(() => this.sendPending()).catch(() => {});
    return this.pendingSubmit;
  },
  async sendPending() {
    if (this.getLocal().some(r => r.pending)) await NickService.confirm();
    // Найкращі першими: за найкращим таблиця впізнає гравця, який змінив готовий нікнейм
    for (const rec of this.getLocal().filter(r => r.pending).sort((a, b) => b.score - a.score).slice(0, LB_SEND_LIMIT)) {
      // Чужий нікнейм у таблицю не потрапляє, навіть якщо гравець уже встиг його змінити: такий результат переходить на нинішній
      const answer = isReadyNickname(rec.nickname) ? 'mine' : await NickService.check(rec.nickname);
      if (answer === 'offline') return;
      if (answer === 'taken') {
        if (hasNickname() && await NickService.confirm() === 'mine') this.claimReadyRecords(playerNickname, rec.nickname);
        continue;
      }
      const { nickname, mode, seed, score, bestLift, day } = rec, isHardcore = mode === 'hardcore', branch = isHardcore ? 'shift' : mode;
      // За довгий хардкор довозять і понад 200 людей: зайвих у базу не пишемо, а рейсів має бути не більше, ніж людей на них
      const delivered = isHardcore ? Math.min(SHIFT_MAX_DELIVERED, rec.delivered) : rec.delivered, cleanTrips = Math.min(rec.cleanTrips, Math.floor(delivered / 3));
      let status;
      try {
        const res = await fetchWithTimeout(`${this.baseUrl()}/scores/${branch}/${makeRecordId(mode, score)}.json`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          // Час ставить сервер Firebase: годиннику телефона правила не довіряють.
          body: JSON.stringify({ nickname, mode: branch, seed: isHardcore ? HARDCORE_MARK + seed : seed, score: isHardcore ? 0 : score, bestLift, delivered, cleanTrips, day, ts: { '.sv': 'timestamp' } })
        });
        status = res.status;
      } catch { return; } // немає зв'язку: спробуємо наступного разу
      if (status === 429 || status >= 500) return;
      // Прийнято або відхилено правилами: удруге не надсилаємо. Таблицю читаємо знову, бо за цей час вона могла змінитися.
      const local = this.getLocal();
      const same = local.find(r => r.ts === rec.ts && r.mode === mode && r.seed === seed && r.nickname === nickname && r.score === score);
      if (same) { delete same.pending; same.sent = true; this.saveLocal(local); }
    }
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
    // У хмару йде найкращий результат гравця в цій зміні, лише раз і лише з очками, щоб не засмічувати базу.
    const best = idx >= 0 ? local[idx] : entry;
    if (this.isCloud && best.score > 0 && !best.sent) best.pending = true;
    this.saveLocal(local);
    if (this.isCloud) this.flushPending();
    return isNewLocal;
  }
};

// Найкращий власний запис гравця в режимі або null
function getOwnRecord(mode, nickname) {
  try {
    const nick = nickname.trim().slice(0, 16).toLowerCase();
    return LeaderboardService.getLocal()
      .filter(r => r.score > 0 && r.mode === mode && r.nickname.toLowerCase() === nick)
      .sort((a, b) => b.score - a.score)[0] || null;
  } catch { return null; } // пошкоджена таблиця в пам'яті не має ховати звіт
}
function getOwnBest(mode, nickname) {
  const record = getOwnRecord(mode, nickname);
  return record && record.score;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
}

// Другий ряд вкладок має лише зміна дня, бо її код в усіх однаковий. Таблиці окремої звичайної зміни немає:
// у ній майже завжди був би один гравець, а з викликом друга результат порівнює звіт
function getLbSeed() {
  if (!DAILY_ON || currentLbTab !== 'shift') return null;
  return state && !state.isDemo && state.dailyDay ? state.seed : getDailyCode();
}

// Яку вкладку відкрити з меню: режим останньої гри, інакше режим, у який кличе друг
function getLastPlayedMode() {
  if (lastEndSummary) return lastEndSummary.mode;
  if (incomingChallenge) return incomingChallenge.mode;
  const last = LeaderboardService.getLocal().filter(r => LB_RULES[r.mode]).sort((a, b) => b.ts - a.ts)[0];
  return last ? last.mode : 'shift';
}

// Три перші місця мають корону, срібну й бронзову медаль. Число лишається всюди: колір ніколи не говорить сам
const LB_PLACES = [['is-gold', 'placeCrown'], ['is-silver', 'placeMedal'], ['is-bronze', 'placeMedal']];
function renderLbPlace(i) {
  const [look, icon] = LB_PLACES[i] || [];
  return look ? `<span class="lb-place lb-award ${look}">${SVG_ICONS[icon]}<b>${i + 1}</b></span>` : `<span class="lb-place">${i + 1}</span>`;
}

async function renderLeaderboardModal() {
  const renderId = ++lbRenderId;
  const listEl = document.getElementById('leaderboardList');

  listEl.innerHTML = '<div class="lb-note">Завантаження рейтингу...</div>';
  const filtered = await LeaderboardService.fetchRecords(currentLbTab, currentLbScope === 'seed' ? getLbSeed() : null);
  if (renderId !== lbRenderId) return;
  const isOffline = LeaderboardService.lastSource === 'offline';
  const myNick = (playerNickname || '').trim().toLowerCase();

  if (filtered.length === 0) {
    const emptyText = isOffline ? 'Спільний рейтинг зараз недоступний.'
      : currentLbScope === 'seed' && getLbSeed() ? 'У цій зміні ще немає записів. Твій може бути першим!'
      : 'Записів ще немає. Перше місце вільне!';
    listEl.innerHTML = `<div class="lb-note">${emptyText}</div>`;
    return;
  }

  // Без зв'язку показуємо результати з цього телефона, але прямо про це кажемо.
  const offlineNote = isOffline ? '<div class="lb-note">Спільний рейтинг зараз недоступний. Це результати з цього пристрою.</div>' : '';
  listEl.innerHTML = offlineNote + filtered.map((r, i) => {
    const isMe = myNick && r.nickname.toLowerCase() === myNick;
    // Одного рядка досить: у кар'єрі важить, як далеко дійшли, у хардкорі - скільки протримано, у спринті - люди й ліфт
    const info = r.mode === 'career' ? (r.day === LAST_CAREER_DAY + 1 ? "Кар'єру пройдено" : formatCareerDay(r.day)) : r.mode === 'hardcore' ? `Протримано ${r.bestLift}` : `${formatCount(r.delivered, 'пасажир', 'пасажири', 'пасажирів')} • ${escapeHtml(getCurrentLiftName(r.bestLift))}`;
    return `
      <div class="lb-row ${isMe ? 'is-me' : ''}">
        ${renderLbPlace(i)}
        <div class="min-w-0 flex-1">
          <div class="lb-nick truncate">${escapeHtml(r.nickname)}${isMe ? ' (ти)' : ''}</div>
          <div class="lb-info">${info}</div>
        </div>
        <span class="lb-score">${formatNum(r.score)}</span>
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
// Картинку додаємо там, де телефон це вміє. Деякі застосунки беруть лише її, а текст гублять,
// тому виклик із посиланням спершу копіюємо: його можна вставити наступним повідомленням.
async function shareText(text, copiedMsg, picture = null) {
  if (navigator.share) {
    const withPicture = canSharePicture(picture);
    const copied = withPicture && copyTextToClipboard(text);
    try {
      await navigator.share(withPicture ? { files: [picture], text } : { text });
      if (copied) showToast('Якщо картинка дійшла без посилання, встав його: воно вже скопійоване.');
      return;
    } catch (err) {
      // Гравець сам закрив вікно або воно вже відкрите
      if (err && (err.name === 'AbortError' || err.name === 'InvalidStateError')) return;
    }
  }
  copyTextToClipboard(text, copiedMsg);
}

function canSharePicture(picture) {
  try { return Boolean(picture && navigator.canShare && navigator.canShare({ files: [picture] })); } catch { return false; }
}

// Без toastMsg копіює мовчки. Повертає true, якщо текст точно вже в буфері
function copyTextToClipboard(text, toastMsg = '') {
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
    if (toastMsg) showToast(toastMsg);
    return true;
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => { if (toastMsg) showToast(toastMsg); }).catch(() => {});
    }
  } catch {}
  return false;
}
