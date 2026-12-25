// =========================================================================
// 4c. АЛЬБОМ МЕШКАНЦІВ
// =========================================================================
// Підвіз сусіда додому чи з дому стільки разів, скільки треба, - фото лишається назавжди, навіть після програшу.
// Альбом не дає ні очок, ні грошей, тому рейтинг і дуелі від нього не залежать. Самі мешканці - RESIDENTS у js/config.js.

// { rides: { grandma: 3 }, photos: ['grandma'], seen: ['grandma'] }: скільки разів возили, чиї фото зібрано
// й чиї з них гравець уже бачив в альбомі. Зібране фото не зникне, навіть якщо згодом зміниться потрібна кількість поїздок
function loadAlbum() {
  let saved = null;
  try { saved = JSON.parse(lsGet(LS_ALBUM, 'null')); } catch {}
  const { rides, photos, seen } = saved || {};
  return {
    rides: Object.fromEntries(Object.entries(rides && typeof rides === 'object' ? rides : {}).filter(([, n]) => Number.isFinite(n) && n > 0)),
    photos: Array.isArray(photos) ? photos : [],
    seen: Array.isArray(seen) ? seen : []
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
// Рідкісний сусід цієї зміни, чийого фото ще немає, або null
function getMissingRare(code, album = loadAlbum()) {
  const guest = getRareGuest(code);
  return guest ? RESIDENTS.find(r => r.arch === guest.arch && !album.photos.includes(r.id)) || null : null;
}
// Код нового власного спринту. Якщо за ним їде рідкісний сусід, який уже є в альбомі, беремо інший код, де їде той,
// кого ще бракує: інакше на останнє фото довелося б чекати десятки змін. Самі пасажири й далі залежать лише від коду
function pickSprintCode() {
  const album = loadAlbum(), first = generateSeedCode();
  if (!getRareGuest(first) || !RESIDENTS.some(r => ARCHETYPES[r.arch].rare && !album.photos.includes(r.id))) return first;
  let code = first;
  for (let i = 0; i < 60 && !getMissingRare(code, album); i++) code = generateSeedCode();
  return code;
}
// З ким уже знайомі й кому до фото лишилося найменше поїздок, або null
function getClosestResident(album = loadAlbum()) {
  return RESIDENTS.filter(r => album.rides[r.id] && !album.photos.includes(r.id))
    .sort((a, b) => getRidesLeft(a, album) - getRidesLeft(b, album))[0] || null;
}

// Пасажир вийшов на своєму поверсі. Записуємо одразу: гру можуть закрити будь-якої миті
function meetResident(p) {
  const who = RESIDENTS.find(r => r.arch === p.arch && (r.floor === p.fromFloor || r.floor === p.toFloor));
  if (!who) return;
  const album = loadAlbum();
  album.rides[who.id] = (album.rides[who.id] || 0) + 1;
  const isNew = !album.photos.includes(who.id) && album.rides[who.id] >= who.need;
  if (isNew) album.photos.push(who.id);
  saveAlbum(album);
  if (!isNew) return;
  state.newResidents.push(who.id);
  sfx.fanfare();
  showToast(`Нове фото в альбомі: ${who.title}`, true);
}

function announceRareGuest(p) {
  sfx.eventChime();
  sfx.vibrate([20, 40, 20]);
  showToast(`Рідкісний сусід на ${p.fromFloor}-му поверсі: ${ARCHETYPES[p.arch].label}`, true);
}

// ---------- Вікно альбому ----------
// Тло світлини - справжня стіна поверху, де живе сусід. wall - яку частину коридору видно, у відсотках
const ALBUM_WALLS = [64, 12, 88, 40];
const residentPhoto = (r, i, locked) => `
  <span class="album-photo${locked ? ' is-locked' : ''}" ${locked ? '' : `style="background-image:url('img/look/floor${r.floor}-amb.webp?v=${GAME_VERSION}');background-position:${ALBUM_WALLS[i % ALBUM_WALLS.length]}% 100%"`}>
    <img src="img/look/${r.arch}-photo.webp?v=${GAME_VERSION}" alt="" draggable="false">
  </span>`;

function formatRides(n) {
  const tens = n % 100, ones = n % 10;
  if (tens >= 11 && tens <= 14) return `${n} поїздок`;
  return `${n} ${ones === 1 ? 'поїздка' : ones >= 2 && ones <= 4 ? 'поїздки' : 'поїздок'}`;
}

// Другий дотик подвійного влучив би вже у відкрите вікно (альбом, ліга): у «Їдемо» чи в чужу картку. Перші миті його не рахуємо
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
  document.getElementById('albumModal').classList.remove('hidden');
  document.getElementById('albumGrid').scrollTop = 0;
  windowTapAt = performance.now();
  refreshAlbumButton();
}

function closeAlbum() { document.getElementById('albumModal').classList.add('hidden'); }

function renderAlbum(album) {
  const { have, total } = getAlbumCount(album);
  document.getElementById('albumCount').textContent = have === total ? "Увесь під'їзд у зборі!" : `${have} із ${total} мешканців`;
  document.getElementById('albumFill').style.width = `${Math.round(100 * have / total)}%`;
  const grid = document.getElementById('albumGrid');
  grid.innerHTML = RESIDENTS.map((r, i) => {
    const locked = !album.photos.includes(r.id), { rare } = ARCHETYPES[r.arch];
    return `
    <button class="photo-card album-card${rare ? ' is-rare' : ''}" data-resident="${i}">
      ${residentPhoto(r, i, locked)}
      ${locked ? `<span class="album-left">${rare ? '★' : `${Math.min(r.need - 1, album.rides[r.id] || 0)} із ${r.need}`}</span>` : ''}
      <span class="album-name">${r.title}</span>
      ${albumFresh.includes(r.id) ? '<span class="album-new">Нове!</span>' : ''}
    </button>`;
  }).join('');
  grid.querySelectorAll('[data-resident]').forEach(btn => btn.addEventListener('click', () => { if (takeWindowTap()) openResident(Number(btn.dataset.resident)); }));
  refreshAlbumHint(album);
}

// Окремо від карток: альбом могли лишити відкритим до півночі
function refreshAlbumHint(album) {
  const { have, total } = getAlbumCount(album);
  document.getElementById('btnAlbumDaily').textContent = DAILY_ON ? 'Їдемо' : 'Спринт';
  if (!DAILY_ON) {
    document.getElementById('albumHint').textContent = have === total ? 'Усі фото зібрано. А рекорд спринту вже побито?'
      : 'Решта мешканців їздить у кожній зміні, а рідкісні сусіди ★ - лише іноді у звичайному спринті.';
    return;
  }
  const code = getDailyCode(), missing = getMissingRare(code, album), guest = getRareGuest(code);
  document.getElementById('albumHint').textContent = missing ? 'Сьогодні в зміні дня їде рідкісний сусід. Устигнеш забрати?'
    : have === total ? 'Усі фото зібрано. А рекорд дня вже побито?'
    : guest ? `Сьогодні в зміні дня знову їде ${ARCHETYPES[guest.arch].label.replace(/^[СГ]/, c => c.toLowerCase())}.`
    : 'Сьогодні рідкісних сусідів немає. Решта мешканців їздить у кожній зміні.';
}

function openResident(i) {
  const r = RESIDENTS[i], album = loadAlbum(), rides = album.rides[r.id] || 0, known = album.photos.includes(r.id);
  const how = ARCHETYPES[r.arch].rare
    ? (DAILY_ON ? 'Рідкісний сусід. Їздить лише в зміні дня, раз на тиждень.' : 'Рідкісний сусід. Іноді приїздить у звичайному спринті, тож не проґав!')
    : `Живе на ${r.floor}-му поверсі. Вози додому або з дому: до фото ще ${formatRides(getRidesLeft(r, album))}.`;
  document.getElementById('residentCard').innerHTML = `
    ${residentPhoto(r, i, !known)}
    <span class="resident-name">${known ? r.name : r.title}</span>
    <span class="resident-where">${known ? `${/\d/.test(r.title) ? '' : `${r.title}, `}${r.floor}-й поверх` : 'Фото ще немає'}</span>
    <span class="resident-joke">${known ? r.joke : how}</span>
    ${known && rides ? `<span class="resident-rides">${formatRides(rides)} з тобою</span>` : ''}`;
  document.getElementById('residentView').classList.remove('hidden');
}
function closeResident() { document.getElementById('residentView').classList.add('hidden'); }

// Меню: скільки зібрано, чи є нові картки й чи їде сьогодні хтось рідкісний
function refreshAlbumButton() {
  const album = loadAlbum(), { have, total } = getAlbumCount(album);
  // На стіні меню висить останнє зібране фото, а доки їх немає - силует першого сусіда
  const last = RESIDENTS.find(r => r.id === album.photos.filter(id => RESIDENTS.some(q => q.id === id)).pop());
  document.getElementById('albumBtnPhoto').innerHTML = residentPhoto(last || RESIDENTS[0], RESIDENTS.indexOf(last || RESIDENTS[0]), !last);
  document.getElementById('albumBtnCount').textContent = `${have} із ${total}`;
  document.getElementById('albumBtnNew').classList.toggle('hidden', !hasNewResidents());
  document.getElementById('dailyRareNote').classList.toggle('hidden', !getMissingRare(getDailyCode(), album));
  refreshAlbumHint(album);
}

// Звіт: нові фото цієї гри, рідкісний сусід, якого не довезли, або той, кому до фото лишилося найменше
function renderEndAlbum() {
  const album = loadAlbum(), fresh = state.newResidents, { have, total } = getAlbumCount(album);
  const missed = state.mode === 'shift' ? getMissingRare(state.seed, album) : null, next = missed || getClosestResident(album);
  document.getElementById('toastContainer').innerHTML = ''; // про нове фото тепер каже сам звіт
  document.getElementById('btnEndAlbum').classList.toggle('hidden', !fresh.length && !next);
  if (!fresh.length && !next) return;
  const shown = fresh.length ? RESIDENTS.filter(r => fresh.includes(r.id)).slice(-3) : [next];
  document.getElementById('endAlbumPhotos').innerHTML = shown.map(r => residentPhoto(r, RESIDENTS.indexOf(r), !fresh.length)).join('');
  document.getElementById('endAlbumTitle').textContent = fresh.length > 1 ? `Нових фото в альбомі: ${fresh.length}`
    : fresh.length ? `Нове фото: ${shown[0].title}` : missed ? 'Рідкісний сусід без фото' : `До альбому: ${next.title}`;
  document.getElementById('endAlbumText').textContent = fresh.length ? `Уже ${have} із ${total} мешканців`
    : missed ? `${missed.title}. Переграй, і фото буде твоє` : `До фото ще ${formatRides(getRidesLeft(next, album))}`;
}
