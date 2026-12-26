// =========================================================================
// 4c. АЛЬБОМ МЕШКАНЦІВ
// =========================================================================
// Мешканців збирають у кар'єрі. Підвіз сусіда додому чи з дому стільки разів, скільки треба, - фото лишається назавжди,
// навіть після програшу. У спринті їздять ті самі люди, але поїздки там не рахуються.
// Альбом не дає ні очок, ні грошей, тому рейтинг і дуелі від нього не залежать. Самі мешканці - RESIDENTS у js/config.js.

// { rides: { grandma: 3 }, photos: ['grandma'], seen: ['grandma'], counted: { main: { seed: 'ABCD', day: 2, rides: { grandma: 1 } } } }:
// скільки разів возили, чиї фото зібрано, чиї з них гравець уже бачив в альбомі й що зараховано за нинішній день кожної кар'єри.
// Зібране фото не зникне, навіть якщо згодом зміниться потрібна кількість поїздок
function loadAlbum() {
  let saved = null;
  try { saved = JSON.parse(lsGet(LS_ALBUM, 'null')); } catch {}
  const { rides, photos, seen, counted } = saved || {};
  return {
    rides: Object.fromEntries(Object.entries(rides && typeof rides === 'object' ? rides : {}).filter(([, n]) => Number.isFinite(n) && n > 0)),
    photos: Array.isArray(photos) ? photos : [],
    seen: Array.isArray(seen) ? seen : [],
    counted: counted && typeof counted === 'object' ? counted : {}
  };
}
function saveAlbum(album) { lsSet(LS_ALBUM, JSON.stringify(album)); }

function getAlbumCount(album = loadAlbum()) {
  return { have: RESIDENTS.filter(r => album.photos.includes(r.id)).length, total: RESIDENTS.length };
}
function getNewResidents(album = loadAlbum()) {
  return RESIDENTS.filter(r => album.photos.includes(r.id) && !album.seen.includes(r.id)).map(r => r.id);
}
function hasNewResidents() { return getNewResidents().length > 0; }
// Скільки поїздок лишилося до фото
function getRidesLeft(r, album) { return Math.max(1, r.need - (album.rides[r.id] || 0)); }
// З ким уже знайомі й кому до фото лишилося найменше поїздок, або null
function getClosestResident(album = loadAlbum()) {
  return RESIDENTS.filter(r => album.rides[r.id] && !album.photos.includes(r.id))
    .sort((a, b) => getRidesLeft(a, album) - getRidesLeft(b, album))[0] || null;
}

// Недограний день кар'єри починається знову з тими самими пасажирами: досить вийти в меню чи перезавантажити сторінку.
// Тому зараховуємо лише те, чого за цей день ще не було. true - поїздка нова
function countDayRide(album, id) {
  const { seed, day, careerSlot, dayRides } = state;
  if (dayRides.day !== day) Object.assign(dayRides, { day, rides: {} });
  const now = dayRides.rides[id] = (dayRides.rides[id] || 0) + 1;
  const last = album.counted[careerSlot], rides = last && last.seed === seed && last.day === day ? { ...last.rides } : {};
  if (now <= (rides[id] || 0)) return false;
  album.counted[careerSlot] = { seed, day, rides: { ...rides, [id]: now } };
  return true;
}

// Пасажир вийшов на своєму поверсі. Записуємо одразу: гру можуть закрити будь-якої миті
function meetResident(p) {
  if (state.mode !== 'career') return;
  const who = RESIDENTS.find(r => r.arch === p.arch && (r.floor === p.fromFloor || r.floor === p.toFloor));
  if (!who) return;
  const album = loadAlbum(), counts = countDayRide(album, who.id);
  if (counts) album.rides[who.id] = (album.rides[who.id] || 0) + 1;
  const isNew = counts && !album.photos.includes(who.id) && album.rides[who.id] >= who.need;
  if (isNew) album.photos.push(who.id);
  saveAlbum(album);
  if (!isNew) return;
  state.newResidents.push(who.id);
  sfx.fanfare('photo');
  showToast(`Нове фото в альбомі: ${who.title}`);
}

function announceRareGuest(p) {
  sfx.eventChime('rare');
  sfx.vibrate([20, 40, 20]);
  const { superRare, fromWeek } = ARCHETYPES[p.arch];
  showToast(`${superRare ? 'Суперрідкість' : fromWeek ? 'Гість' : 'Рідкісний сусід'}, ${p.fromFloor}-й поверх: ${ARCHETYPES[p.arch].label}`);
}

// ---------- Вікно альбому ----------
// Тло світлини - справжня стіна поверху, де живе сусід. wall - яку частину коридору видно, у відсотках
const ALBUM_WALLS = [64, 12, 88, 40];
const residentPhoto = (r, i, locked) => `
  <span class="album-photo${locked ? ' is-locked' : ''}" ${locked ? '' : `style="background-image:url('img/look/floor${r.floor}-amb.webp?v=${LOOK_VERSION}');background-position:${ALBUM_WALLS[i % ALBUM_WALLS.length]}% 100%"`}>
    <img src="img/look/${r.arch}-photo.webp?v=${LOOK_VERSION}" alt="" draggable="false">
  </span>`;

function formatRides(n) {
  const tens = n % 100, ones = n % 10;
  if (tens >= 11 && tens <= 14) return `${n} поїздок`;
  return `${n} ${ones === 1 ? 'поїздка' : ones >= 2 && ones <= 4 ? 'поїздки' : 'поїздок'}`;
}

// Другий дотик подвійного влучив би вже у відкрите вікно (альбом, ліга): у кнопку гри чи в чужу картку. Перші миті його не рахуємо
const WINDOW_TAP_GUARD_MS = 400;
let windowTapAt = -Infinity;
function isWindowFresh() { return performance.now() - windowTapAt < WINDOW_TAP_GUARD_MS; }
function takeWindowTap() {
  if (isWindowFresh()) return false;
  windowTapAt = performance.now();
  sfx.click();
  return true;
}

let albumFresh = []; // чиї картки ще позначено «Нове!», доки альбом відкрито

function openAlbum() {
  const album = loadAlbum();
  albumFresh = getNewResidents(album);
  saveAlbum({ ...album, seen: [...album.seen, ...albumFresh] });
  renderAlbum(album);
  closeResident();
  document.getElementById('btnAlbumCareer').textContent = isEveningOpen() ? 'Назад' : "Кар'єра"; // увечері гравець уже в кар'єрі
  document.getElementById('albumModal').classList.remove('hidden');
  document.getElementById('albumGrid').scrollTop = 0;
  windowTapAt = performance.now();
  refreshAlbumButton();
}

function closeAlbum() {
  document.getElementById('albumModal').classList.add('hidden');
  if (isEveningOpen()) renderEveningAlbum(); // нові фото вже побачено
}

// Дошка розкладена за тим, як важко когось зустріти
const ALBUM_SECTIONS = [
  { title: 'Сусіди', has: a => !a.rare },
  { title: 'Рідкісні ★', has: a => a.rare && !a.superRare && !a.fromWeek },
  { title: 'Суперрідкісні ★★', has: a => a.superRare },
  { title: 'Для тих, хто далеко пройшов', has: a => a.fromWeek }
];

function renderAlbum(album) {
  const { have, total } = getAlbumCount(album);
  document.getElementById('albumCount').textContent = have === total ? "Увесь під'їзд у зборі!" : `${have} із ${total} мешканців`;
  document.getElementById('albumFill').style.width = `${Math.round(100 * have / total)}%`;
  const grid = document.getElementById('albumGrid');
  // Один рядок про те, як збирати, решту каже кожна картка. Коли зібрано всіх, він уже не потрібен
  const help = have === total ? '' : `<p class="album-help">${ALBUM_HELP}</p>`;
  const card = (r, i) => {
    const locked = !album.photos.includes(r.id), { rare, superRare, fromWeek } = ARCHETYPES[r.arch];
    const badge = superRare ? '★★' : fromWeek ? `тиждень ${fromWeek}` : rare ? '★' : `${Math.min(r.need - 1, album.rides[r.id] || 0)} із ${r.need}`;
    return `
    <button class="photo-card album-card${rare ? ' is-rare' : ''}" data-resident="${i}">
      ${residentPhoto(r, i, locked)}
      ${locked ? `<span class="album-left">${badge}</span>` : ''}
      <span class="album-name">${r.title}</span>
      ${albumFresh.includes(r.id) ? '<span class="album-new">Нове!</span>' : ''}
    </button>`;
  };
  const house = loadBook().wins ? `<button class="photo-card album-house" id="btnAlbumHouse"><canvas></canvas><span class="album-name">Весь під'їзд</span></button>` : '';
  grid.innerHTML = help + house + ALBUM_SECTIONS.map(({ title, has }) => {
    const list = RESIDENTS.map((r, i) => [r, i]).filter(([r]) => has(ARCHETYPES[r.arch]));
    const got = list.filter(([r]) => album.photos.includes(r.id)).length;
    return `<h3 class="album-section">${title} <small>${got} із ${list.length}</small></h3>` + list.map(([r, i]) => card(r, i)).join('');
  }).join('') + (loadBook().wins ? '' : "<p class=\"album-house-note\">Спільне фото «Весь під'їзд» чекає на того, хто пройде кар'єру до кінця.</p>") + (have || Object.keys(album.rides).length ? '<button id="btnResetAlbum" class="link album-reset">Обнулити альбом</button>' : '');
  paintAlbumHouse(grid);
  const reset = document.getElementById('btnResetAlbum');
  if (reset) reset.addEventListener('click', () => askAlbumReset(reset));
  grid.querySelectorAll('[data-resident]').forEach(btn => btn.addEventListener('click', () => { if (takeWindowTap()) openResident(Number(btn.dataset.resident)); }));
  document.getElementById('albumHint').textContent = getAlbumHint(album);
}

// Фото вже не повернути, тому просить другого дотику. Рахуємо від останнього дотику, а не від першого:
// швидка серія, хоч яка довга, нічого не стирає
const ALBUM_RESET_ASK_MS = 4000;
let albumResetTapAt = -Infinity;
function askAlbumReset(btn) {
  const now = performance.now(), calm = now - Math.max(albumResetTapAt, windowTapAt) > 500;
  albumResetTapAt = now;
  if (!calm) return;
  sfx.click();
  if (btn.classList.contains('is-asking')) {
    lsSet(LS_ALBUM, '');
    state.newResidents = [];
    if (state.gameOver) renderEndAlbum(); // альбом відкрито зі звіту
    openAlbum();
    showToast('Альбом обнулено');
    return;
  }
  btn.classList.add('is-asking');
  btn.textContent = 'Стерти всі фото й поїздки? Торкнися ще раз';
  setTimeout(() => { btn.classList.remove('is-asking'); btn.textContent = 'Обнулити альбом'; }, ALBUM_RESET_ASK_MS);
}

// Під дошкою: до кого найближче
function getAlbumHint(album) {
  const { have, total } = getAlbumCount(album), next = getClosestResident(album);
  return have === total ? 'Усі фото зібрано. Сусіди й далі чекають на ліфт!'
    : next ? `${next.title}: до фото ще ${formatRides(getRidesLeft(next, album))}.`
    : have ? "Нові фото чекають на тебе в кар'єрі." : "Перше фото чекає на тебе в кар'єрі.";
}

// Хрестик на картці мешканця. Закриває її дотик будь-де (js/main.js), але гравець шукає саме його
const RESIDENT_CLOSE = '<button class="key key-close" aria-label="Закрити фото">✕</button>';

// Спільне фото всіх мешканців: його отримує той, хто пройшов кар'єру до кінця (js/career.js). До лічби «N із 24» не входить
const HOUSE_PHOTO_W = 1080, HOUSE_PHOTO_H = 690;
function drawHousePhoto(canvas) {
  canvas.width = HOUSE_PHOTO_W; canvas.height = HOUSE_PHOTO_H;
  const paint = () => paintHouse(canvas.getContext('2d'), 0, 0, HOUSE_PHOTO_W, HOUSE_PHOTO_H);
  paint();
  loadHousePics().then(paint);
}
function paintAlbumHouse(grid) {
  const btn = grid.querySelector('#btnAlbumHouse');
  if (!btn) return;
  drawHousePhoto(btn.querySelector('canvas'));
  btn.addEventListener('click', () => {
    if (!takeWindowTap()) return;
    document.getElementById('residentCard').innerHTML = `
      ${RESIDENT_CLOSE}<canvas class="house-photo"></canvas>
      <span class="resident-name">Весь під'їзд</span>
      <span class="resident-joke">Зібралися всі до одного. Цього разу ліфт чекав на них.</span>`;
    drawHousePhoto(document.querySelector('#residentCard canvas'));
    document.getElementById('residentView').classList.remove('hidden');
  });
}

function openResident(i) {
  const r = RESIDENTS[i], album = loadAlbum(), rides = album.rides[r.id] || 0, known = album.photos.includes(r.id);
  const { rare, superRare, fromWeek } = ARCHETYPES[r.arch];
  const how = superRare ? "Суперрідкісний сусід. Приїздить лише в кар'єрі, приблизно раз на два тижні. Довези його, і фото твоє!"
    : fromWeek ? `Уперше приїздить на ${fromWeek}-му тижні кар'єри. Протримайся й довези додому чи з дому, і фото твоє!`
    : rare ? "Рідкісний сусід. Приїздить лише в кар'єрі, раз на кілька днів, і його поверх світиться золотом. Довези його, і фото твоє!"
    : `Живе на ${r.floor}-му поверсі. Вози в кар'єрі додому або з дому: до фото ще ${formatRides(getRidesLeft(r, album))}.`;
  document.getElementById('residentCard').innerHTML = `
    ${RESIDENT_CLOSE}${residentPhoto(r, i, !known)}
    <span class="resident-name">${known ? r.name : r.title}</span>
    <span class="resident-where">${known ? `${/\d/.test(r.title) ? '' : `${r.title}, `}${r.floor}-й поверх` : 'Фото ще немає'}</span>
    <span class="resident-joke">${known ? r.joke : how}</span>
    ${known && rides ? `<span class="resident-rides">${formatRides(rides)} з тобою</span>` : ''}`;
  document.getElementById('residentView').classList.remove('hidden');
}
function closeResident() { document.getElementById('residentView').classList.add('hidden'); }

// Вікно кар'єри: скільки зібрано й чи є нові картки
function refreshAlbumButton() {
  const album = loadAlbum(), { have, total } = getAlbumCount(album);
  // На кнопці - останнє зібране фото, а доки їх немає - силует першого сусіда
  const last = RESIDENTS.find(r => r.id === album.photos.filter(id => RESIDENTS.some(q => q.id === id)).pop());
  document.getElementById('albumBtnPhoto').innerHTML = residentPhoto(last || RESIDENTS[0], RESIDENTS.indexOf(last || RESIDENTS[0]), !last);
  document.getElementById('albumBtnCount').textContent = have ? `${have} із ${total} фото` : 'Збирай фото сусідів';
  document.getElementById('albumBtnNew').classList.toggle('hidden', !hasNewResidents());
}

// Звіт кар'єри: нові фото цієї гри або той, кому до фото лишилося найменше. У звіті спринту альбому немає
function renderEndAlbum() {
  const album = loadAlbum(), fresh = state.newResidents, { have, total } = getAlbumCount(album), next = getClosestResident(album);
  const show = state.mode === 'career' && (fresh.length > 0 || Boolean(next));
  document.getElementById('btnEndAlbum').classList.toggle('hidden', !show);
  if (!show) return;
  const shown = fresh.length ? RESIDENTS.filter(r => fresh.includes(r.id)).slice(-3) : [next];
  document.getElementById('endAlbumPhotos').innerHTML = shown.map(r => residentPhoto(r, RESIDENTS.indexOf(r), !fresh.length)).join('');
  document.getElementById('endAlbumTitle').textContent = fresh.length > 1 ? `Нових фото в альбомі: ${fresh.length}`
    : fresh.length ? `Нове фото: ${shown[0].title}` : next.title;
  document.getElementById('endAlbumText').textContent = fresh.length ? `Уже ${have} із ${total} мешканців`
    : `До фото ще ${formatRides(getRidesLeft(next, album))}`;
}
