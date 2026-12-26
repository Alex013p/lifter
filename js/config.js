// =========================================================================
// 0. CLOUD LEADERBOARD CONFIG (Optional Firebase Realtime DB REST URL)
// =========================================================================
const GAME_VERSION = '7.53.0';
// Відбиток усіх картинок з img/look. Поки вони ті самі, телефон не качає їх заново з кожною версією. Рахує bump.mjs
const LOOK_VERSION = '8af99955';
const PUBLIC_URL = 'https://alex013p.github.io/lifter/';
// Адреса не секретна: базу захищають правила docs/firebase.rules.json.
// На своєму комп'ютері рейтинг вимкнено, щоб перевірки не засмічували таблицю гравців.
const FIREBASE_DB_URL = ['localhost', '127.0.0.1'].includes(window.location.hostname) ? '' : 'https://lifter-rate-default-rtdb.europe-west1.firebasedatabase.app';
// Лічильник гравців працює лише на сайті гри: пробні версії й автоматичні перевірки псували б числа.
const STATS_DB_URL = window.location.href.startsWith(PUBLIC_URL) && !navigator.webdriver ? FIREBASE_DB_URL : '';

// =========================================================================
// 1. CONSTANTS, INLINE VECTOR SVG ICONS, DETERMINISTIC PRNG & CONFIG
// =========================================================================
const NUM_FLOORS = 8;
const NUM_SHAFTS = 3;
const SHIFT_DURATION = 180;
const CAREER_DAY_DURATION = 75;
const COMBO_DURATION = 6.0;
// Зміна дня з усім, що на ній тримається: дні поспіль, лікарняний, рекорд дня, ліга під'їзду. Зараз вимкнено, щоб
// меню було простіше. true повертає все, як було: збереження гравців лишаються на місці, playtest перевіряє обидва стани
const DAILY_ON = false;
// Трейлер на першому екрані (js/trailer.js): відео, кадр для картки, тривалість. Замінив файл - збільш version,
// інакше телефон покаже старий із пам'яті. Як підготувати файл - docs/style.md
const TRAILER = { video: 'video/trailer.mp4', poster: 'video/trailer.webp', seconds: 48, version: 1 };

// Ключі на _v8 з'явилися ввечері 26.12.2026, коли власник удруге попросив почати з нуля в усіх (див. dropOldSaves). Далі їх не перейменовуй
const LS_TUT = 'liftrush_tut_v8';
const LS_HINTS = 'liftrush_hints_v8'; // які підказки вже показано. Немає ключа - гравець навчився ще до них
const LS_NICK = 'liftrush_nick_v8';
const LS_NICK_OWN = 'liftrush_nick_own_v8'; // які нікнейми зайняв цей телефон і його мітка (js/nick.js)
const LS_LB = 'liftrush_lb_v8';
const LS_CAREER_SAVE = 'liftrush_career_save_v8';
const LS_CAREER_CHALLENGE_SAVE = 'liftrush_career_challenge_v8'; // кар'єра з виклику друга, окремо від власної
const LS_OWN_HASH = 'liftrush_own_hash_v8'; // код останньої власної зміни, щоб не плутати його з викликом
const LS_DAILY = 'liftrush_daily_v8'; // зміна дня: останній день, рекорд за нього, дні поспіль, лікарняний
const LS_STATS = 'liftrush_stats_v8'; // що лічильник гравців сьогодні вже порахував на цьому телефоні
const LS_ALBUM = 'liftrush_album_v8'; // альбом мешканців: чиї фото вже є й скільки разів кого возили
const LS_BOOK = 'liftrush_book_v8'; // трудова книжка: найдальший день кар'єри, найкращі зірки за кожен тиждень, скільки разів її пройдено
const LS_LEAGUE = 'liftrush_league_v8'; // ліга під'їзду: її код і назва, мітка гравця, що вже надіслано
const LS_LEAGUE_DAYS = 'liftrush_league_days_v8'; // найкращий результат кожної зміни дня за два тижні
const LS_PLAYED = 'liftrush_played_v8'; // хоч одну гру дограно: замість меню новачка відкрито повне
const LS_MUTE = 'liftrush_mute_v6';
const LS_MUSIC = 'liftrush_music_v6'; // '0' - гравець вимкнув лише музику

// Кольори екрана гри: темний каркас будинку, теплий відблиск на його краях, бурштин головного й світлі написи
const FRAME_DARK = '#0e1020', FRAME_EDGE = 'rgba(255,205,150,0.2)', AMBER = '#ffb75e', AMBER_INK = '#23130a', CREAM = '#ffe9cf';
// Добре, погано, довідка. Ті самі, що --good, --bad і --calm у css/panel.css. Правила - docs/brandbook.md
const GOOD = '#9fe6b8', BAD = '#ff9f97', CALM = '#9ccbff';

// Числа для гравця: від 10 000 тисячі відділено нерозривним пробілом, дріб - через кому
function formatNum(n) {
  const [whole, part] = String(n).split('.');
  return (whole.length > 4 ? whole.replace(/\B(?=(\d{3})+$)/g, '\u00a0') : whole) + (part ? `,${part}` : '');
}

const SVG_ICONS = {
  heartFull: '<svg class="heart" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
  heartShield: '<svg class="heart is-gold" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
  heartEmpty: '<svg class="heart is-empty" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
  bolt: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  // Місця в таблиці лідерів: корона й медаль. Число поверх них пише js/leaderboard.js
  placeCrown: '<svg viewBox="0 0 34 30" fill="currentColor" aria-hidden="true"><path d="M5 27 2.6 9.8l8 5.4L17 4.6l6.4 10.6 8-5.4L29 27z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="2.8" cy="8.6" r="2.4"/><circle cx="17" cy="3.4" r="2.8"/><circle cx="31.2" cy="8.6" r="2.4"/></svg>',
  placeMedal: '<svg viewBox="0 0 34 34" fill="currentColor" aria-hidden="true"><path d="M7 1h7l5 11h-7zM27 1h-7l-5 11h7z" opacity="0.5"/><circle cx="17" cy="21.5" r="11.5"/></svg>',
  crown: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d="M3 18h18l-2-11-4.5 4.5L12 6l-2.5 5.5L5 7l-2 11z"/></svg>',
  box: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',
  wrench: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
  lock: '<svg class="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  cat: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 3l4 4a11 11 0 0 1 8 0l4-4v10a8 8 0 0 1-16 0z"/><path d="M9 12v1.5M15 12v1.5M10.5 17l1.5 1 1.5-1"/></svg>',
  lampOff: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 22h4M8.2 14.5a6.5 6.5 0 0 1-2-6.6M9 4a6.5 6.5 0 0 1 7.6 9.6"/><path d="M3 3l18 18"/></svg>',
  people: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  clock: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2.5"/></svg>',
  door: '<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="12" y1="2" x2="12" y2="22"/><path d="M8 12H6M18 12h-2"/></svg>',
  coffee: '<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/></svg>',
  toolkit: '<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
  tutTouch: '<svg class="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/><path d="M5 19h14"/></svg>',
  tutUsers: '<svg class="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  tutWrench: '<svg class="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
  tutWorse: '<svg class="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M12 7v9M8.5 12.5L12 16l3.5-3.5"/></svg>',
  tutShop: '<svg class="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>'
};

function lsGet(k, fallback) { try { const v = localStorage.getItem(k); return v !== null ? v : fallback; } catch { return fallback; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch {} }

// Скидання 26.12.2026 (двічі: 7.31.0 і 7.50.0): рекорди, кар'єра, альбом, нікнейм, навчання й лічильник гравців у всіх починаються з нуля.
// Нові збереження лежать під новими ключами, тому старі можна прибирати під час кожного запуску: нових це не зачепить. Навіть якщо
// стара версія гри ще відкрита в іншій вкладці й запише щось під старим ключем, нова цього не прочитає. Налаштування звуку лишаються.
const OLD_LS = [
  'liftrush_tut_v6', 'liftrush_hints_v6', 'liftrush_nick_v6', 'liftrush_lb_v6_s2', 'liftrush_career_save_v6', 'liftrush_career_challenge_v6', 'liftrush_own_hash_v6',
  'liftrush_daily_v6', 'liftrush_album_v1', 'liftrush_book_v1', 'liftrush_league_v1', 'liftrush_league_days_v1', 'liftrush_played_v1', 'liftrush_stats_v6', 'liftrush_safe_v6',
  'liftrush_tut_v7', 'liftrush_hints_v7', 'liftrush_nick_v7', 'liftrush_lb_v7', 'liftrush_career_save_v7', 'liftrush_career_challenge_v7', 'liftrush_own_hash_v7',
  'liftrush_daily_v7', 'liftrush_album_v7', 'liftrush_book_v7', 'liftrush_league_v7', 'liftrush_league_days_v7', 'liftrush_played_v7', 'liftrush_stats_v7'
];
function dropOldSaves() {
  const old = OLD_LS.map(key => [key, lsGet(key, '')]).filter(([, value]) => value);
  if (!old.length) return;
  // Код власної старої гри міг лишитися в адресі сторінки. Без старих збережень гра прийняла б його за виклик друга
  const { hash, pathname, search } = window.location;
  const isOwn = old.some(([key, value]) => {
    if (key.startsWith('liftrush_own_hash')) return value === hash;
    if (!key.startsWith('liftrush_career_save')) return false;
    try { return hash === `#career=${JSON.parse(value).seed}`; } catch { return false; }
  });
  if (hash && isOwn) { try { history.replaceState(history.state, '', pathname + search); } catch {} }
  for (const key of OLD_LS) { try { localStorage.removeItem(key); } catch {} }
}
dropOldSaves();

function hashSeedStr(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function createMulberry32(seedStr) {
  let a = hashSeedStr(seedStr);
  return function() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function generateSeedCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

const ELEVATOR_BRANDS = [
  {
    id: 'sovlift', tier: 0, name: 'СовЛіфт-79', short: 'СовЛіфт', origin: 'СРСР',
    costShift: 40, costCareer: 80, // лише для порожньої шахти: перший ліфт гравець має зі старту
    speed: 1.18, speedPct: 35, weightCap: 4, capPct: 50,
    doorTime: 0.92, breakdownRate: 0.046, relPct: 25,
    repairClicks: 4, repairFee: 15, tipMult: 1.0, tipPct: 30,
    accent: '#a3a375', lightRgb: '253, 224, 71', lightAlpha: 0.16
  },
  {
    id: 'huinyan', tier: 1, name: 'Хуйнянь-3000', short: 'Хуйнянь', origin: 'Економ',
    costShift: 110, costCareer: 200,
    speed: 1.58, speedPct: 52, weightCap: 5, capPct: 62,
    doorTime: 0.78, breakdownRate: 0.028, relPct: 48,
    repairClicks: 4, repairFee: 20, tipMult: 1.15, tipPct: 45,
    accent: '#94a3b8', lightRgb: '224, 242, 254', lightAlpha: 0.20
  },
  {
    id: 'otis', tier: 2, name: 'Вжух Про', short: 'Вжух Про', origin: 'Сучасний',
    costShift: 420, costCareer: 950,
    speed: 2.08, speedPct: 68, weightCap: 6, capPct: 75,
    doorTime: 0.60, breakdownRate: 0.010, relPct: 74,
    repairClicks: 4, repairFee: 10, tipMult: 1.35, tipPct: 65,
    accent: '#38bdf8', lightRgb: '56, 189, 248', lightAlpha: 0.26
  },
  {
    id: 'schindler', tier: 3, name: 'Шеф-700', short: 'Шеф-700', origin: 'Бізнес',
    costShift: 850, costCareer: 3200,
    speed: 2.68, speedPct: 84, weightCap: 7, capPct: 88,
    doorTime: 0.46, breakdownRate: 0.003, relPct: 90,
    repairClicks: 5, repairFee: 0, tipMult: 1.70, tipPct: 82,
    accent: '#f43f5e', lightRgb: '244, 63, 94', lightAlpha: 0.30
  },
  {
    id: 'kone', tier: 4, name: 'Сяйво Люкс', short: 'Сяйво Люкс', origin: 'Преміум',
    costShift: 1650, costCareer: 9500,
    speed: 3.35, speedPct: 100, weightCap: 8, capPct: 100,
    doorTime: 0.34, breakdownRate: 0.0005, relPct: 100,
    repairClicks: 5, repairFee: 0, tipMult: 2.20, tipPct: 100,
    accent: '#22d3ee', lightRgb: '34, 211, 238', lightAlpha: 0.36
  }
];
const BRAND_MAP = Object.fromEntries(ELEVATOR_BRANDS.map(b => [b.id, b]));

// Назви в грі вигадані. Старі записи рейтингу зберегли колишні назви, тому в таблиці показуємо нинішні
const OLD_LIFT_NAMES = new Map([
  ['Хунь-Янь-3000', 'huinyan'], ['Otis Gen3', 'otis'], ['OT1S Gen3', 'otis'],
  ['Schindler 5500', 'schindler'], ['Schindl3r 5500', 'schindler'], ['KONE DX', 'kone'], ['K0NE DX', 'kone']
]);
function getCurrentLiftName(name) { return OLD_LIFT_NAMES.has(name) ? BRAND_MAP[OLD_LIFT_NAMES.get(name)].name : name; }

// Як виклик друга називає режим: «побий рекорд у ...» і «... пасажирами»
const MODE_NAMES = {
  shift:    { where: 'спринті', same: 'спринт із тими самими' },
  hardcore: { where: 'хардкорі', same: 'хардкор із тими самими' },
  career:   { where: "кар'єрі", same: "кар'єра з тими самими" }
};

// Пояснення режиму перед грою, показує js/modes.js. Хардкор живе у вікні спринту
const MODE_INFO = {
  shift: { title: 'Спринт', lines: [
    `Маєш <b>${SHIFT_DURATION / 60} хвилини</b>, щоб набрати якнайбільше очок.`,
    'Хто не дочекався ліфта, забирає <b>50 очок</b>.',
    'Поділися рахунком, і друг возитиме <b>тих самих пасажирів</b>.'
  ] },
  hardcore: { title: 'Хардкор', lines: [
    'Тут <b>програють усі</b>. Питання лише, скільки ти протримаєшся.',
    'Хто не дочекався, пише <b>скаргу</b>, і ліфт гіршає. Гіршати вже нікуди - кінець.',
    'Кожні 30 секунд додається <b>нова капость</b>.'
  ] },
  career: { title: "Кар'єра", lines: [
    '<b>10 тижнів по 5 днів</b>, і що далі, то важче.',
    "Хто не дочекався ліфта, забирає <b>одне серце з 5</b>, а завершений день одне повертає. Без сердець кар'єра закінчується.",
    '<b>Прогрес зберігається</b> на початку кожного дня.'
  ] }
};

function getBrandCost(brand, mode) { return mode === 'career' ? brand.costCareer : brand.costShift; }
// Гра починається з однією шахтою, решту відкривають по черзі. Перше число - для стартової шахти
const SHAFT_COSTS = { shift: [0, 80, 200], career: [0, 100, 450] };
function getShaftCost(mode, shaftIdx) { return SHAFT_COSTS[mode === 'career' ? 'career' : 'shift'][shaftIdx]; }

const TRADE_IN_RATE = 0.25;
// За найстаріший ліфт не повертають нічого, а в порожній шахті (curBrand немає) повертати ще нема за що
function getTradeIn(brand, mode) { return brand && brand.tier > 0 ? Math.floor(getBrandCost(brand, mode) * TRADE_IN_RATE) : 0; }
function getLiftPrice(curBrand, nextBrand, mode) { return Math.max(0, getBrandCost(nextBrand, mode) - getTradeIn(curBrand, mode)); }

const BUILDING_UPGRADES = [
  {
    id: 'doors', name: 'Змастити двері', iconKey: 'door', maxLvl: 3,
    baseShift: 90, multShift: 1.7, baseCareer: 180, multCareer: 1.8,
    desc: 'За рівень: посадка на 15% швидша і +3 с терпіння кожному, хто сів.'
  },
  {
    id: 'coffee', name: 'Кавомат у холі', iconKey: 'coffee', maxLvl: 3,
    baseShift: 140, multShift: 1.7, baseCareer: 280, multCareer: 1.8,
    desc: 'За рівень: терпіння всіх пасажирів +15%.'
  },
  {
    id: 'toolkit', name: 'Валіза механіка', iconKey: 'toolkit', maxLvl: 3,
    baseShift: 120, multShift: 1.7, baseCareer: 240, multCareer: 1.8,
    desc: 'За рівень: поломок на 20% менше, ремонт швидший, запчастини вдвічі дешевші.'
  }
];
// Що дає один рівень апгрейду, крім швидших дверей і ремонту. Дешевшими ці апгрейди не робити:
// новачок бере їх раніше за кращий ліфт і програє швидше (docs/balance.md)
const UPGRADE_FX = {
  coffeePatience: 0.15,  // на таку частку терплячіші всі пасажири
  doorsCalm: 3,          // на стільки секунд більше терпіння отримує пасажир, коли сідає
  toolkitBreakdown: 0.2  // на таку частку рідше ламаються ліфти
};
function getUpgradeCost(upg, lvl, mode) {
  const base = mode === 'career' ? upg.baseCareer : upg.baseShift;
  const mult = mode === 'career' ? upg.multCareer : upg.multShift;
  return Math.round((base * Math.pow(mult, lvl)) / 10) * 10;
}

// Ранги у звіті: від найвищого до найнижчого, from - найменший рахунок для рангу
const RANKS = {
  shift:    [{ id: 'S', from: 8500 },  { id: 'A', from: 6000 },  { id: 'B', from: 3000 }, { id: 'C', from: 0 }],
  hardcore: [{ id: 'S', from: 11000 }, { id: 'A', from: 6000 },  { id: 'B', from: 2500 }, { id: 'C', from: 0 }], // протримано приблизно дві з половиною хвилини, дві й півтори
  career:   [{ id: 'S', from: 250000 }, { id: 'A', from: 60000 }, { id: 'B', from: 15000 }, { id: 'C', from: 0 }] // пройдено приблизно вісім тижнів, три й один
};
function getRank(mode, score) { return RANKS[mode].find(r => score >= r.from); }
function getNextRank(mode, score) { return RANKS[mode].filter(r => r.from > score).pop() || null; }

const ARCHETYPES = {
  manager:     { label: 'Менеджер',    weight: 1, patience: 27, boardMult: 1.0,  tipMult: 1.15 },
  grandma:     { label: 'Бабуся',      weight: 1, patience: 38, boardMult: 1.35, tipMult: 0.95 },
  student:     { label: 'Студент',     weight: 1, patience: 28, boardMult: 0.80, tipMult: 1.0  },
  courier:     { label: "Кур'єр",      weight: 1, patience: 19, boardMult: 0.85, tipMult: 1.50 },
  fashionista: { label: 'Модниця',     weight: 1, patience: 25, boardMult: 1.0,  tipMult: 1.20 },
  builder:     { label: 'Будівельник', weight: 2, patience: 31, boardMult: 1.15, tipMult: 1.25 },
  vip:         { label: 'VIP',         weight: 1, patience: 20, boardMult: 0.90, tipMult: 2.00, isVip: true },
  // Рідкісні сусіди: їздять лише в кар'єрі, по одному раз на кілька днів (RARE_GUEST нижче)
  osbbhead:    { label: 'Голова ОСББ',       weight: 1, patience: 45, boardMult: 1.0,  tipMult: 1.0, rare: true },
  sofa:        { label: 'Сусід із диваном',  weight: 3, patience: 50, boardMult: 1.35, tipMult: 1.0, rare: true },
  dogwalker:   { label: 'Сусідка з таксою',  weight: 1, patience: 45, boardMult: 1.0,  tipMult: 1.0, rare: true },
  plumber:     { label: 'Сантехнік',         weight: 1, patience: 45, boardMult: 1.0,  tipMult: 1.0, rare: true },
  robe:        { label: 'Сусід у халаті',    weight: 1, patience: 45, boardMult: 1.0,  tipMult: 1.0, rare: true },
  dad:         { label: 'Тато з донькою',    weight: 1, patience: 45, boardMult: 1.0,  tipMult: 1.0, rare: true },
  ficus:       { label: 'Сусідка з фікусом', weight: 2, patience: 45, boardMult: 1.35, tipMult: 1.0, rare: true },
  mushroomer:  { label: 'Грибник',           weight: 1, patience: 45, boardMult: 1.0,  tipMult: 1.0, rare: true },
  bassist:     { label: 'Контрабасист',      weight: 2, patience: 45, boardMult: 1.35, tipMult: 1.0, rare: true },
  fisher:      { label: 'Рибалка',           weight: 1, patience: 45, boardMult: 1.0,  tipMult: 1.0, rare: true },
  bride:       { label: 'Наречена',          weight: 1, patience: 45, boardMult: 1.0,  tipMult: 1.0, rare: true },
  cook:        { label: 'Кухар',             weight: 1, patience: 45, boardMult: 1.0,  tipMult: 1.0, rare: true },
  // Суперрідкісні й ті, хто вперше приїздить лише з певного тижня кар'єри (SPECIAL_GUEST нижче)
  cat:         { label: 'Кіт Батон', weight: 1, patience: 45, boardMult: 1.0, tipMult: 1.0, rare: true, superRare: true },
  astronaut:   { label: 'Космонавт', weight: 1, patience: 45, boardMult: 1.0, tipMult: 1.0, rare: true, superRare: true },
  santa:       { label: 'Сусід-Миколай', weight: 1, patience: 45, boardMult: 1.0, tipMult: 1.0, rare: true, superRare: true },
  flamingo:    { label: 'Сусідка з фламінго', weight: 1, patience: 45, boardMult: 1.0, tipMult: 1.0, rare: true, superRare: true },
  knight:      { label: 'Лицар', weight: 1, patience: 45, boardMult: 1.0, tipMult: 1.0, rare: true, superRare: true },
  newcomer:    { label: 'Новосел', weight: 2, patience: 45, boardMult: 1.35, tipMult: 1.0, rare: true, fromWeek: 2 },
  inspector:   { label: 'Інспекторка', weight: 1, patience: 45, boardMult: 1.0, tipMult: 1.0, rare: true, fromWeek: 3 },
  dispatcher:  { label: 'Диспетчерка', weight: 1, patience: 45, boardMult: 1.0, tipMult: 1.0, rare: true, fromWeek: 4 },
  blogger:     { label: 'Блогерка', weight: 1, patience: 45, boardMult: 1.0, tipMult: 1.0, rare: true, fromWeek: 5 },
  architect:   { label: 'Архітектор', weight: 1, patience: 45, boardMult: 1.0, tipMult: 1.0, rare: true, fromWeek: 6 },
  opera:       { label: 'Оперна співачка', weight: 1, patience: 45, boardMult: 1.0, tipMult: 1.0, rare: true, fromWeek: 8 },
  liftman:     { label: 'Легендарний ліфтер', weight: 1, patience: 45, boardMult: 1.0, tipMult: 1.0, rare: true, fromWeek: 10 }
};
// Сусіди, що їздять лише в кар'єрі. like - кого вони заступають на своєму поверсі (floor у RESIDENTS): терпіння, вага,
// швидкість посадки й чайові ті самі, тому баланс від них не міняється
const CAREER_NEIGHBOURS = {
  schoolgirl: { label: 'Школярка', like: 'student' },
  runner:     { label: 'Бігун',    like: 'manager' },
  gardener:   { label: 'Дачник',   like: 'grandma' },
  doctor:     { label: 'Лікарка',  like: 'fashionista' },
  coder:      { label: 'Айтівець', like: 'student' }
};
for (const [arch, who] of Object.entries(CAREER_NEIGHBOURS)) ARCHETYPES[arch] = { ...ARCHETYPES[who.like], ...who };
const REGULAR_ARCH_KEYS = ['manager', 'grandma', 'student', 'courier', 'fashionista', 'builder'];
const RARE_ARCH_KEYS = Object.keys(ARCHETYPES).filter(a => ARCHETYPES[a].rare && !ARCHETYPES[a].superRare && !ARCHETYPES[a].fromWeek);
const SUPER_ARCH_KEYS = Object.keys(ARCHETYPES).filter(a => ARCHETYPES[a].superRare);
const LATE_ARCH_KEYS = Object.keys(ARCHETYPES).filter(a => ARCHETYPES[a].fromWeek);

// Рідкісний сусід у кар'єрі. Від дня firstDay кожні everyDays днів приїздить рівно один, усі по черзі.
// from і spread - на якій секунді дня з'являється: так, щоб його встигли довезти до вечора
const RARE_GUEST = { firstDay: 2, everyDays: 2, from: 10, spread: 25 };
// На вільні дні між рідкісними приїздять особливі: один суперрідкісний на superEvery таких днів,
// а пізні вперше у свій тиждень (fromWeek, у тижні weekDays днів), далі з шансом lateChance повертається хтось із них
const SPECIAL_GUEST = { superEvery: 5, weekDays: 5, lateChance: 0.4 };

// Альбом мешканців. floor - де сусід живе, need - скільки поїздок туди або звідти треба для фото.
// Числа підібрано ботом: приблизно одне нове фото на день кар'єри. id назавжди: він у збереженні.
// Нову картку додавай сюди, решту зробить js/album.js
const RESIDENTS = [
  { id: 'grandma',     arch: 'grandma',     floor: 6, need: 1, title: 'Бабуся з 6-го', name: 'Баба Галя', joke: "Знає, хто коли прийшов і з ким. Камери в під'їзді їй не потрібні." },
  { id: 'courier',     arch: 'courier',     floor: 3, need: 10, title: "Кур'єр",        name: 'Тарас', joke: 'Піца ще гаряча. А от за морозиво вже не ручиться.' },
  { id: 'manager',     arch: 'manager',     floor: 4, need: 3, title: 'Менеджер',      name: 'Ігор', joke: "П'ять дзвінків за ранок. Усі п'ять могли бути листами." },
  { id: 'student',     arch: 'student',     floor: 5, need: 5, title: 'Студент',       name: 'Данило', joke: 'Сесія завтра. Конспект почне шукати сьогодні.' },
  { id: 'fashionista', arch: 'fashionista', floor: 2, need: 7, title: 'Модниця',       name: 'Аліна', joke: 'Живе на другому, але сходи не пасують до цих туфель.' },
  { id: 'builder',     arch: 'builder',     floor: 8, need: 9, title: 'Будівельник',   name: 'Степан', joke: 'Ремонт на 8-му закінчить до свят. До яких саме, не каже.' },
  { id: 'vip',         arch: 'vip',         floor: 7, need: 20, title: 'VIP',           name: 'Пан Едуард', joke: 'Ніхто не знає, ким він працює. Він теж уникає цього питання.' },
  { id: 'osbbhead',    arch: 'osbbhead',    floor: 8, need: 1, title: 'Голова ОСББ',   name: 'Лариса Петрівна', joke: 'Їде з перевіркою. Папка порожня, але цього ніхто не знає.' },
  { id: 'sofa',        arch: 'sofa',        floor: 7, need: 1, title: 'Сусід із диваном', name: 'Максим', joke: 'Виміряв диван. Виміряв двері. Ліфт виміряти забув.' },
  { id: 'dogwalker',   arch: 'dogwalker',   floor: 5, need: 1, title: 'Сусідка з таксою', name: 'Оксана і Пиріжок', joke: 'Пиріжок міг би сходами, але в нього лапки.' },
  { id: 'plumber',     arch: 'plumber',     floor: 6, need: 1, title: 'Сантехнік',     name: 'Дядько Микола', joke: "Обіцяв прийти з дев'ятої до шостої. І справді прийшов!" },
  { id: 'robe',        arch: 'robe',        floor: 4, need: 1, title: 'Сусід у халаті', name: 'Віктор', joke: 'Вийшов на хвилинку викинути сміття. А двері зачинилися.' },
  { id: 'schoolgirl',  arch: 'schoolgirl',  floor: 3, need: 6, title: 'Школярка',      name: 'Соломійка', joke: 'Портфель важчий за неї. Щоденник чомусь забула вдома.' },
  { id: 'runner',      arch: 'runner',      floor: 6, need: 6, title: 'Бігун',         name: 'Роман', joke: 'Пробіг десять кілометрів. На шостий поверх уже ліфтом.' },
  { id: 'gardener',    arch: 'gardener',    floor: 2, need: 6, title: 'Дачник',        name: 'Дід Василь', joke: "Кабачки вродили. Тепер вони є в усього під'їзду." },
  { id: 'doctor',      arch: 'doctor',      floor: 5, need: 6, title: 'Лікарка',       name: 'Ірина', joke: 'Їде з нічної зміни. Кнопку ліфта знаходить не дивлячись.' },
  { id: 'coder',       arch: 'coder',       floor: 7, need: 6, title: 'Айтівець',      name: 'Остап', joke: 'Працює з дому. Ліфтом їздить, щоб побачити людей.' },
  { id: 'dad',         arch: 'dad',         floor: 3, need: 1, title: 'Тато з донькою', name: 'Назар і Софійка', joke: 'Донька засинає лише в ліфті. Можна ще одне коло?' },
  { id: 'ficus',       arch: 'ficus',       floor: 2, need: 1, title: 'Сусідка з фікусом', name: 'Віра', joke: 'Фікус переріс квартиру. Тепер шукають більшу, для нього.' },
  { id: 'mushroomer',  arch: 'mushroomer',  floor: 6, need: 1, title: 'Грибник',       name: 'Дядько Юрко', joke: 'Повний кошик. Де саме збирав, не скаже навіть ліфтеру.' },
  { id: 'bassist',     arch: 'bassist',     floor: 8, need: 1, title: 'Контрабасист',  name: 'Лев', joke: 'Грає тихо. Так каже він, а не сусіди.' },
  { id: 'fisher',      arch: 'fisher',      floor: 4, need: 1, title: 'Рибалка',       name: 'Семен', joke: 'Риба була отакенна. Телефон саме тоді розрядився.' },
  { id: 'bride',       arch: 'bride',       floor: 5, need: 1, title: 'Наречена',      name: 'Марта', joke: 'Гості чекають, букет є. Наречений досі паркується.' },
  { id: 'cook',        arch: 'cook',        floor: 7, need: 1, title: 'Кухар',         name: 'Андрій', joke: 'Борщ на плиті. До кипіння лишилося сім поверхів.' },
  { id: 'cat', arch: 'cat', floor: 5, need: 1, title: 'Кіт', name: 'Батон', joke: 'Кнопку натискає сам. Як саме, ніхто ще не бачив.' },
  { id: 'astronaut', arch: 'astronaut', floor: 8, need: 1, title: 'Космонавт', name: 'Сашко', joke: 'Готується до польоту. Вище восьмого поки не літав.' },
  { id: 'santa', arch: 'santa', floor: 2, need: 1, title: 'Сусід-Миколай', name: 'Пан Геннадій', joke: 'Свято давно минуло. Костюм здавати завтра. Знову завтра.' },
  { id: 'flamingo', arch: 'flamingo', floor: 3, need: 1, title: 'Сусідка з фламінго', name: 'Жанна', joke: 'Відпустка за два місяці. Фламінго надула вже сьогодні.' },
  { id: 'knight', arch: 'knight', floor: 4, need: 1, title: 'Лицар', name: 'Ярема', joke: 'Їде на фестиваль. Кінь чекає на парковці.' },
  { id: 'newcomer', arch: 'newcomer', floor: 7, need: 1, title: 'Новосел', name: 'Богдан', joke: 'Переїжджає вже тиждень. На всіх коробках написано «Різне».' },
  { id: 'inspector', arch: 'inspector', floor: 6, need: 1, title: 'Інспекторка', name: 'Тамара Ігорівна', joke: 'Шукала, до чого причепитися. Потім просто каталася.' },
  { id: 'dispatcher', arch: 'dispatcher', floor: 2, need: 1, title: 'Диспетчерка', name: 'Пані Зоя', joke: 'Її голос знають усі з кнопки виклику. Ліфтом їде вперше.' },
  { id: 'blogger', arch: 'blogger', floor: 8, need: 1, title: 'Блогерка', name: 'Кіра', joke: "Знімає «Топ-10 ліфтів міста». Твій поки що дев'ятий." },
  { id: 'architect', arch: 'architect', floor: 5, need: 1, title: 'Архітектор', name: 'Пан Аркадій', joke: 'Проєктував цей будинок. Вихід на дах шукає досі.' },
  { id: 'opera', arch: 'opera', floor: 3, need: 1, title: 'Оперна співачка', name: 'Пані Квітка', joke: 'Розспівується в ліфті. Каже, кращої акустики немає.' },
  { id: 'liftman', arch: 'liftman', floor: 4, need: 1, title: 'Легендарний ліфтер', name: 'Дід Панас', joke: 'Возив людей, коли кнопок ще не було. Тисне тобі руку.' }
];

// Рядок угорі альбому. Про рідкісних і пізніх мешканців розповідають їхні картки (openResident у js/album.js)
const ALBUM_HELP = "Вози сусідів у кар'єрі додому або з дому, і їхні фото з'являться тут. Торкнися картки, щоб дізнатися більше.";

// Складність кар'єри за днями. Між рядками числа щодня міняються на однаковий крок, після останнього - вже не міняються.
// interval - раз на скільки секунд з'являється пасажир. Частіше ніж раз на 1.15 с не роби: на поверсі лише шість місць,
// і встигнути забрати всіх не зміг би ніхто. patience - яка частка звичайного терпіння лишилася в мешканців,
// wear - додаток до шансу поломки на поверх, однаковий для всіх ліфтів.
// Усе залежить лише від дня, а не від покупок, тому однакове для всіх гравців. Числа підібрано ботом:
// після будь-якої зміни в кар'єрі запусти curve.mjs зі скіла balance-sim
const CAREER_DAYS = [
  { day: 1,  interval: 3.80, patience: 1.00, wear: -0.02 }, // тижні 1-2: спокійний початок, ліфти ламаються рідше
  { day: 11, interval: 1.80, patience: 1.00, wear: 0 },     // тижні 3-4: мешканці щодня нетерплячіші, ліфти зношуються
  { day: 21, interval: 1.15, patience: 0.58, wear: 0.02 },  // тижні 5-7: майже рівна дорога, далі важчає лише від терпіння
  { day: 36, interval: 1.15, patience: 0.49, wear: 0.02 },  // тижні 8-10: найважче
  { day: 50, interval: 1.15, patience: 0.24, wear: 0.02 }
];

const SHIFT_PHASES = [
  { end: 25,  name: 'Перші сусіди',   interval: 3.40, bias: 'morning', vip: 0.12 },
  { end: 45,  name: 'Ранковий виїзд', interval: 2.35, bias: 'morning', vip: 0.12 },
  { end: 95,  name: 'Денний рух',     interval: 1.95, bias: 'mixed',   vip: 0.18 },
  { end: 140, name: 'Вечірній наплив',interval: 1.70, bias: 'evening', vip: 0.24 },
  { end: 185, name: 'Фінальний аврал',interval: 1.35, bias: 'mixed',   vip: 0.32 }
];

// Хардкор: спринт навпаки. Гравець починає з трьох найкращих ліфтів і тримається, скільки зможе. Хто не дочекався, пише скаргу,
// і ліфт міняють на клас гірший. Гірше за СовЛіфт не буває, тому скарга, коли всі три вже такі, закінчує гру.
// Кожні wave секунд додається капость, і жодна не минає. Програють усі, навіть найкращий бот. Числа підібрано ботом (docs/balance.md)
const HARDCORE = {
  lifts: ['kone', 'schindler', 'otis'],
  wave: 30,
  // Раз на скільки секунд з'являється пасажир: число на кожен відрізок між капостями. Коли капості скінчилися, щоразу ще частіше
  intervals: [1.5, 1.35, 1.2, 1.1, 1, 0.9, 0.85, 0.8], intervalStep: 0.9,
  patienceStep: 0.93, // з кожним відрізком нові пасажири нетерплячіші у стільки разів
  vip: 0.15, vipStep: 0.03,
  minSeats: 3,        // менше місць у кабіні не лишається, хоч би що в ній везли
  complaintGap: 3,    // дві скарги поспіль не ближче, ніж за стільки секунд, щоб гравець бачив, який ліфт погіршав
  // Коли гіршати вже нікуди, починається остання мить. Усі потерплять ще щонайменше lastCalm секунд, а кожен довезений
  // додає решті lastGain. Без цього гра від передостанньої скарги до кінця тривала б рівно complaintGap, хоч як грай
  lastCalm: 10, lastGain: 1,
  catDelay: 3,        // за скільки секунд після своєї появи кіт уперше стрибає на пульт
  newsTime: 8         // скільки секунд рядок угорі розповідає про нову капость
};
// Капості хардкору. Порядок вирішує код зміни. name і desc бачить гравець, tag - підпис рядка на картинці «Протокол зміни».
// fx: doors, speed, patience і wear діють так само, як у картках дня. Решта: cat - раз на скільки секунд кіт збиває ліфт із дороги,
// dark - не видно, кому на який поверх, boxes - скільки місць займають речі, crowd - множник часу між пасажирами
const MISCHIEFS = [
  { id: 'doors', iconKey: 'door',     name: 'Двері заїдають',      desc: 'ліфт довго стоїть',        tag: 'двері',    fx: { doors: 3.5 } },
  { id: 'cat',   iconKey: 'cat',      name: 'Кіт на пульті',       desc: 'сам обирає поверхи',       tag: 'кіт',      fx: { cat: 7 } },
  { id: 'dark',  iconKey: 'lampOff',  name: "У під'їзді темно",    desc: 'куди везти, видно в шахті', tag: 'темно',   fx: { dark: 1 } },
  { id: 'boxes', iconKey: 'box',      name: 'Хтось переїжджає',    desc: 'у ліфті менше місць',      tag: 'речі',     fx: { boxes: 2 } },
  { id: 'slow',  iconKey: 'bolt',     name: 'Напруга впала',       desc: 'ліфти вдвічі повільніші',  tag: 'напруга',  fx: { speed: 0.5 } },
  { id: 'rust',  iconKey: 'wrench',   name: 'Майстер у відпустці', desc: 'ліфти часто ламаються',    tag: 'поломки',  fx: { wear: 0.09 } },
  { id: 'crowd', iconKey: 'people',   name: 'Сходи фарбують',      desc: 'усі йдуть до ліфтів',      tag: 'натовп',   fx: { crowd: 0.85 } },
  { id: 'rush',  iconKey: 'clock',    name: 'Усі спізнюються',     desc: 'терпіння менше',           tag: 'поспіх',   fx: { patience: 0.82 } }
];

const OSBB_EVENTS = [
  { id: 'blackout', iconKey: 'bolt',  title: 'Блекаут',          sub: 'Їде 1 ліфт', bonus: 'Чайові ×1,5', color: AMBER, dur: 15 },
  { id: 'vip_wave', iconKey: 'crown', title: 'VIP-делегація',    sub: 'Їдуть нагору', color: AMBER, dur: 15 },
  { id: 'delivery', iconKey: 'box',   title: 'Година доставок',  sub: '', bonus: 'Чайові ×1,5', color: AMBER, dur: 15 }
];

// Після дня afterDay кар'єра стає важкою: екран картки дня про це попереджає, а подій ОСББ дві за день замість однієї.
// Пауза між ними - від eventGapMin, у секундах. Решта складності - у CAREER_DAYS
const CAREER_LATE = { afterDay: 10, eventGapMin: 18, eventGapSpread: 9 };

// Кар'єра - CAREER_WEEKS робочих тижнів по п'ять днів. Після останньої п'ятниці її пройдено. Логіка - у js/career.js
const CAREER_WEEKS = 10;
const WEEK_DAYS = ['понеділок', 'вівторок', 'середа', 'четвер', "п'ятниця"];
// Зірки за тиждень: перша - пройдено, друга - втрачено не більше трьох людей, третя - жодної. Підібрано ботом, див. docs/balance.md
const WEEK_STARS = [Infinity, 3, 0];
// Посади: після скількох пройдених тижнів їх дають. id назавжди
const CAREER_POSTS = [
  { id: 'trainee', weeks: 0, name: 'Стажер', of: 'стажера' },
  { id: 'dispatcher', weeks: 3, name: 'Диспетчер', of: 'диспетчера', goal: 'До диспетчера' },
  { id: 'senior', weeks: 6, name: 'Старший диспетчер', of: 'старшого диспетчера', goal: 'До старшого диспетчера' },
  { id: 'chief', weeks: CAREER_WEEKS, name: 'Головний диспетчер', goal: 'До головного диспетчера' }
];
// Що каже Лариса Петрівна, голова ОСББ, після кожного тижня. Остання записка - для того, хто пройшов кар'єру
const WEEK_NOTES = [
  'Тиждень минув, а будинок стоїть. Для початку непогано.',
  'Далі мешканці щодня нетерплячіші. Я, до речі, теж.',
  "Відтепер ти диспетчер. Ключ від щитової під килимком.",
  'Надійшло дванадцять скарг. Одинадцять - від однієї людини.',
  'Половину шляху пройдено. Премію обговоримо в другій половині.',
  'Тепер ти старший диспетчер. Молодших немає, зате звучить солідно.',
  'Попереду три найважчі тижні. Сходи якраз на ремонті, тож уся надія на тебе.',
  'Питають, хто так добре возить. Кажу, що це я тебе навчила.',
  "Останній тиждень! У п'ятницю чекаю з ключами від усіх ліфтів.",
  'Тримай ключі від усіх ліфтів. А я нарешті йду у відпустку.'
];
// Що вона пише в наказі про звільнення, коли кар'єру програно (js/fired.js)
const FIRED_NOTES = [
  'Трудову книжку віддам, щойно приїде ліфт.',
  'На твоє місце беремо сходи. Вони ніколи не спізнюються.',
  'Скарг назбиралася ціла папка. Нарешті вона не порожня.',
  'Ключі від ліфтів залиш на вахті. І килимок теж.',
  'Нічого особистого. Просто мешканці дійшли пішки.',
  'Ліфти за тобою сумуватимуть. Мешканці - ні.'
];

// Картка дня: перед кожним днем кар'єри, починаючи з другого, гравець бере одну з трьох.
// Щоразу пропонуємо по одній з кожної групи: ризик, спокій і послуга за гроші. Картка діє один день.
// plus і minus - що побачить гравець, fx - що вона робить насправді. hard - не випадає у 2-й і 3-й день. Без картки діють числа з CARD_FX_NONE.
const CARD_FX_NONE = {
  tips: 1, score: 1,      // множники чайових і очок за доставку
  patience: 1,            // терпіння тих, хто прийде цього дня
  speed: 1, doors: 1,     // швидкість ліфтів і тривалість стоянки з відчиненими дверима
  breakdown: 1, wear: 0,  // множник шансу поломки й додаток до нього
  heartLoss: 1, shield: 0 // скільки сердець коштує втрачений пасажир і скільки втрат минеться без цього
};
const CARD_GROUPS = [
  { id: 'risk', label: 'Ризик', cards: [
    { id: 'rush', name: 'Усі спізнюються', short: 'Усі спішать', plus: 'Чайові +30%', minus: 'Терпіння -15%', fx: { tips: 1.3, patience: 0.85 } },
    { id: 'inspection', name: 'Комісія в будинку', short: 'Комісія', plus: 'Очки за доставку +50%', minus: 'Кожна втрата коштує 2 серця', hard: true, fx: { score: 1.5, heartLoss: 2 } },
    { id: 'savings', name: 'Економія на запчастинах', short: 'Економія', plus: 'Чайові +40%', minus: 'Ліфти ламаються значно частіше', hard: true, fx: { tips: 1.4, wear: 0.025 } },
    { id: 'sticky', name: 'Двері заїдають', short: 'Тугі двері', plus: 'Очки за доставку +30%', minus: 'Посадка на 30% довша', fx: { score: 1.3, doors: 1.3 } }
  ] },
  { id: 'calm', label: 'Спокій', cards: [
    { id: 'dayoff', name: 'Нікому не горить', short: 'Спокій', plus: 'Терпіння +20%', minus: 'Чайові -25%', fx: { patience: 1.2, tips: 0.75 } },
    { id: 'mechanic', name: 'Черговий механік', short: 'Механік', plus: 'Поломок удвічі менше', minus: 'Очки за доставку -20%', fx: { breakdown: 0.5, score: 0.8 } },
    { id: 'polite', name: 'Ввічливі сусіди', short: 'Чемність', plus: 'Посадка на 35% швидша', minus: 'Чайові -20%', fx: { doors: 0.65, tips: 0.8 } }
  ] },
  { id: 'paid', label: 'За гроші', cards: [
    { id: 'insurance', name: 'Страховка ОСББ', short: 'Страховка', plus: 'Перші 2 втрати пробачено', price: 1.2, fx: { shield: 2 } },
    { id: 'turbo', name: 'Турборежим', short: 'Турбо', plus: 'Ліфти на 20% швидші', price: 1, fx: { speed: 1.2 } },
    { id: 'treat', name: 'Кава для всіх', short: 'Кава всім', plus: 'Терпіння +25%', price: 1, fx: { patience: 1.25 } },
    { id: 'crew', name: 'Бригада на день', short: 'Бригада', plus: 'Жодної поломки', price: 1, fx: { breakdown: 0 } },
    { id: 'party', name: 'Свято двору', short: 'Свято', plus: 'Очки за доставку +50%', price: 1.2, fx: { score: 1.5 } }
  ] }
];
const CARD_MAP = Object.fromEntries(CARD_GROUPS.flatMap(g => g.cards.map(c => [c.id, { ...c, group: g }])));
// Ціна росте разом із денним заробітком, щоб гроші мали сенс і тоді, коли всі ліфти вже куплено
const CARD_PRICE = { base: 60, power: 1.7 };
function getCardPrice(card, day) {
  return card.price ? Math.round(card.price * CARD_PRICE.base * Math.pow(day, CARD_PRICE.power) / 10) * 10 : 0;
}

// Картинка «Протокол зміни»: сітка показує, як ішла зміна. У спринті це вся зміна підряд, у кар'єрі рядок - це день,
// а в хардкорі - капость. Рівні: 1 - хтось нервував, 2 - хтось пішов. Малює js/protocol.js
const TRACK_ROWS = 5, TRACK_COLS = 9;
const TRACK_NERVOUS = 1, TRACK_LOST = 2;

// Репліка мешканця на картинці. clean - нікого не втрачено, few - дехто пішов, many - пішов щонайменше кожен дев'ятий
const PROTOCOL_QUOTES = {
  clean: [
    { arch: 'grandma', text: 'Ліфт довіз, але сумку притиснуло дверима' },
    { arch: 'student', text: 'Встигаю на першу пару. Викладач не повірить' },
    { arch: 'courier', text: 'Піца доїхала гарячою. Такого ще не було' },
    { arch: 'fashionista', text: 'Зачіска не встигла зіпсуватися' },
    { arch: 'manager', text: 'Нарада ще не почалася, а я вже тут. Що тепер робити?' },
    { arch: 'builder', text: 'Плитка доїхала ціла. Навіть я здивувався' },
    { arch: 'vip', text: 'Килимової доріжки не було, але я пробачаю' }
  ],
  few: [
    { arch: 'grandma', text: "Дехто пішов сходами. Кажуть, для здоров'я" },
    { arch: 'student', text: 'Поки чекав, вивчив два білети з трьох' },
    { arch: 'courier', text: 'Піца ще тепла. Якщо їсти швидко' },
    { arch: 'fashionista', text: 'Поки чекала, тричі нафарбувала губи' },
    { arch: 'manager', text: 'На нараду спізнився, зате з поважної причини' },
    { arch: 'builder', text: 'Сусід пішов пішки. Я з цементом не ризикнув' },
    { arch: 'vip', text: 'Довелося чекати. Мені. Чекати!' }
  ],
  many: [
    { arch: 'grandma', text: 'Поки дочекалася ліфта, онук закінчив університет' },
    { arch: 'student', text: 'Тепер знаю на ім\'я кожну сходинку' },
    { arch: 'courier', text: 'Замовляли обід. Приніс вечерю' },
    { arch: 'fashionista', text: 'Чекала так довго, ніби їду на Говерлу, а не на другий' },
    { arch: 'manager', text: 'Напишу скаргу в ОСББ. Великими літерами' },
    { arch: 'builder', text: 'Швидше було прибудувати ще один ліфт' },
    { arch: 'vip', text: 'Мій водій ніс мене сходами' }
  ]
};
// Хардкор: що каже той, чия скарга була останньою. arch - слова саме цього мешканця, mischief - слова будь-кого,
// якщо ця капость уже діяла. Їх може сказати і жінка, і чоловік
const HARDCORE_QUOTES = [
  { arch: 'grandma', text: 'За моїх часів СовЛіфт був один, і всі встигали' },
  { arch: 'grandma', text: 'Скаргу я написала ще до того, як вийшла з дому' },
  { arch: 'student', text: 'Поки чекав, закінчилася сесія' },
  { arch: 'student', text: 'Скаргу написав штучний інтелект. Я лише натиснув кнопку' },
  { arch: 'courier', text: 'Піца охолола. Зате закипів я' },
  { arch: 'courier', text: 'Адресу знайшов за хвилину. Ліфт шукаю досі' },
  { arch: 'fashionista', text: 'Одягнула каску. Виявилося, цього сезону це модно' },
  { arch: 'fashionista', text: 'Підбори зносилися ще до приїзду ліфта' },
  { arch: 'manager', text: 'Скаргу оформив таблицею, з графіками' },
  { arch: 'manager', text: 'Нараду проведемо на сходах. Тема одна: ліфт' },
  { arch: 'builder', text: 'Про всяк випадок: цей ліфт будував не я' },
  { arch: 'builder', text: 'Ліфт стоїть міцно. Кажу як будівельник' },
  { arch: 'vip', text: 'Тепер я знаю, де в цьому будинку сходи' },
  { arch: 'vip', text: 'Скаргу передасть мій помічник. Він теж чекає на ліфт' },
  { mischief: 'doors', text: 'Двері відчинялися довше, ніж я тут живу' },
  { mischief: 'cat', text: 'Кнопку натиснув кіт. Усі питання до нього' },
  { mischief: 'dark', text: 'Було темно. Скаржуся навпомацки' },
  { mischief: 'boxes', text: 'Замість мене поїхали коробки' },
  { mischief: 'slow', text: 'Їхали так довго, що встигли посваритися й помиритися' },
  { mischief: 'rust', text: 'Майстер у відпустці. Мені б теж туди, але ліфт не їде' },
  { mischief: 'crowd', text: 'Сходи пофарбовано. Мої черевики підтверджують' },
  { mischief: 'rush', text: 'Поспішати вже нікуди. Дякую' }
];

// Перший урок: гравець сам забирає і відвозить одного пасажира. Логіка в js/tutorial.js
const LESSON_TEXTS = {
  pickup:   f => ({ title: `На ${f}-му поверсі чекають`, desc: 'Тисни туди, де світиться, і ліфт поїде.' }),
  openHere: () => ({ title: 'Пасажир уже поруч', desc: 'Тисни на кабіну, і двері відчиняться.' }),
  coming:   dark => ({ title: 'Ліфт уже їде', desc: dark ? 'Темно! Куди везти, побачиш у шахті.' : 'Номер під обличчям - куди везти.' }),
  deliver:  f => ({ title: `Вези на ${f}-й поверх`, desc: 'Кружечок у шахті - поверх пасажира.' }),
  riding:   shop => ({ title: 'Їдемо', desc: shop ? 'Що швидше, то більші чайові.' : 'Що швидше, то більше очок.' }),
  broken:   () => ({ title: 'Ліфт зламався', desc: 'Натисни на кабіну кілька разів.' }),
  done:     shop => shop ? { title: 'Перші чайові!', desc: 'Купуй за них нові шахти й ліфти.' }
    : { title: 'Перший доїхав!', desc: 'Тепер керуй усіма трьома ліфтами.' }
};

// Підказки перших змін. Кожна з'являється вчасно, найбільше двічі, і зникає назавжди, щойно гравець зробив це сам.
// wait - скільки секунд тиші їй потрібно після попередньої картки, again - може повернутися в тій самій грі,
// shift, hardcore, career - що інакше в цьому режимі
const HINT_MAX_SHOWS = 2;
const HINT_GAP = 6;        // секунд тиші між підказками, якщо в підказки немає свого wait
const HINT_AGAIN = 30;     // за скільки секунд нагадати про гроші ще раз
const HINT_IDLE_MONEY = 12; // скільки секунд гроші мають лежати, щоб про них нагадати
const HINT_TEXTS = {
  broken: { title: 'Ліфт зламався', desc: 'Тисни на кабіну кілька разів, і він поїде далі.', ttl: 10, wait: 0 },
  red:    { title: 'Комусь уривається терпець', desc: 'Вези його першим. Піде - мінус серце.', ttl: 7, wait: 2,
    shift: { desc: 'Вези його першим. Піде - мінус 50 очок.' }, hardcore: { desc: 'Вези його першим. Піде - ліфт стане гіршим.' } },
  shaft:  { title: 'Вистачає на нову шахту', desc: 'Це місце для ще одного ліфта.', ttl: 14, wait: 2, again: true, btn: 'Відкрити' },
  empty:  { title: 'Шахта ще порожня', desc: 'Постав у неї ліфт кнопкою внизу.', ttl: 12, wait: 0, again: true },
  lift:   { title: 'Вистачає на кращий ліфт', desc: 'Тисни кнопку під шахтою: він швидший.', ttl: 14, wait: 2, again: true },
  spend:  { title: 'Гроші лежать без діла', desc: 'Кнопка під шахтою ставить іще кращий ліфт.', ttl: 10, again: true },
  upgrade: { title: 'Вистачає на апгрейд', desc: 'Тисни на гроші внизу, там апгрейди будинку.', ttl: 12, again: true },
  queue:  { title: 'Плануй наперед', desc: 'Поки ліфт їде, додай ще до трьох зупинок.', ttl: 8 }
};

// Шпаргалка за кнопкою «Як грати» на паузі
// hardcore - що каже рядок у хардкорі, де немає ні грошей, ні магазину
const HELP_ROWS = [
  { iconKey: 'tutTouch',  text: 'Тисни на поверх у шахті, і ліфт поїде туди. Наперед можна додати до трьох зупинок, а повторний дотик зупинку прибирає.' },
  { iconKey: 'tutUsers',  text: 'Номер під обличчям - куди везти, смужка - скільки людина ще чекатиме. Швидкі доставки поспіль - це комбо, до ×2 очок.' },
  { iconKey: 'crown',     text: "VIP і червоні сідають першими. Кур'єр поспішає, але платить більше. Будівельник займає два місця.",
    hardcore: { text: "VIP і червоні сідають першими. Кур'єр поспішає найдужче. Будівельник займає два місця." } },
  { iconKey: 'tutWrench', text: 'Ліфт іскрить - тисни на кабіну, доки не полагодиш. Далі він поїде сам.' },
  { iconKey: 'tutShop',   text: 'Кнопка під шахтою ставить ліфт за чайові: у порожню - перший, далі - кращий. Апгрейди будинку - за кнопкою з грошима.',
    hardcore: { iconKey: 'tutWorse', text: 'Хто не дочекався, пише скаргу, і ліфт гіршає. Згаснуть усі риски під шахтами - скарга закінчить гру.' } }
];
