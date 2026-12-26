// =========================================================================
// 6b. CAREER EVENING AND DAY CARDS: ONE OF THREE BEFORE EACH DAY
// =========================================================================
// Три картки на день залежать лише від коду кар'єри й номера дня, тому друзі з однаковим кодом
// бачать той самий вибір, а перезавантаження його не змінює. Пасажирів і події картки не чіпають.
function getCardOffer(seedKey, day) {
  return CARD_GROUPS.map(group => {
    const rng = createMulberry32(`${seedKey}-cards-${group.id}`);
    const order = group.cards.map(card => ({ card, r: rng() }))
      .sort((a, b) => Boolean(a.card.hard) - Boolean(b.card.hard) || a.r - b.r);
    return order[(day - 2) % order.length].card.id; // по колу: та сама картка не випадає два дні поспіль
  });
}

// Дію картки дня в кар'єрі й капостей у хардкорі рахуємо однаково: множники множаться, решта (у CARD_FX_NONE там нуль) додається
function getCardFx(key) {
  const none = CARD_FX_NONE[key], active = !state ? [] : state.card ? [CARD_MAP[state.card]] : state.mischiefs;
  return active.reduce((v, { fx }) => (key in fx ? (none ? v * fx[key] : v + fx[key]) : v), none);
}

// Гра стоїть, доки гравець не вибере. Збережено вже ранковий стан, тому картка й гроші за неї
// до збереження не потрапляють: хто вийде посеред дня, вранці вибиратиме знову.
// Після дня спершу вечір із підсумком, картки - за кнопкою «Наступний день». finished - щойно пройдений день
// { today, healed, week } (див. getDayResult і closeCareerDay) або null, якщо гравець продовжує збережену кар'єру: тоді одразу картки
function offerDayCards(finished = null) {
  state.card = null;
  state.shield = 0;
  state.cardOffer = getCardOffer(`${state.mode}-${state.seed}`, state.day);
  state.paused = true;
  const guest = getCareerGuest(`${state.mode}-${state.seed}`, state.day);
  if (guest) loadRareLook(guest.arch); // доки гравець відпочиває й вибирає картку, картинки встигнуть завантажитися
  if (finished) showEvening(finished);
  else showCardPicker(true);
}

function pickDayCard(id) {
  if (!state || !state.cardOffer || !state.cardOffer.includes(id)) return false;
  const price = getCardPrice(CARD_MAP[id], state.day);
  if (state.coins < price) return false;
  state.coins -= price;
  state.card = id;
  state.shield = getCardFx('shield');
  state.cardOffer = null;
  state.paused = false;
  if (state.openingCount) { spawnOpeningPassengers(state.openingCount); state.openingCount = 0; }
  hideCardPicker();
  cardPickedAt = performance.now();
  return true;
}

// Назва картки для паузи. Скільки втрат ще пробачить страховка, показують золоті серця вгорі
function getDayCardLabel() { return state.card ? CARD_MAP[state.card].short : ''; }

const CARD_SHOW_GUARD = 600; // мс: екран з'являється посеред гри, тож дотик, призначений ліфту, не рахується
const CARD_CLOSE_DELAY = 400; // мс: другий дотик подвійного має влучити в цей екран, а не в шахту під ним
let cardsShownAt = 0;
let cardPickedAt = -Infinity;
let cardClosing = false;

function isCardTapEarly() { return cardClosing || isWindowFresh() || performance.now() - cardsShownAt < CARD_SHOW_GUARD; }

function closeCardsWith(btn, action) {
  if (isCardTapEarly()) return;
  cardClosing = true;
  btn.classList.add('is-picked');
  sfx.click();
  const game = state;
  setTimeout(() => {
    cardClosing = false;
    btn.classList.remove('is-picked');
    if (state === game && state.cardOffer) action();
    pauseIfHidden(); // гру згорнули, доки картка ще відкріплювалася
  }, CARD_CLOSE_DELAY);
}

function renderCard(id) {
  const card = CARD_MAP[id];
  const price = getCardPrice(card, state.day);
  const { id: kind, label } = card.group;
  return `
    <button data-day-card="${id}" ${state.coins < price ? 'disabled' : ''} class="day-card">
      <div class="day-card-head">
        <span class="paper-title">${card.name}</span>
        ${price ? `<span class="day-card-price">${formatNum(price)} ₴</span>` : `<span class="day-card-kind kind-${kind}">${label}</span>`}
      </div>
      <div class="good">▲ ${card.plus}</div>
      ${card.minus ? `<div class="bad">▼ ${card.minus}</div>` : ''}
    </button>
  `;
}

// ---------- Вечір після дня ----------
// Гра стоїть, скільки гравець захоче: підсумок дня, тиждень, зірки цієї кар'єри й альбом. Після п'ятниці замість днів тижня - підсумок тижня.
const WEEK_DAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт'];

function isEveningOpen() { return !document.getElementById('eveningModal').classList.contains('hidden'); }

function showEvening({ today, healed, week }) {
  cardsShownAt = performance.now();
  hideToast();
  document.getElementById('eveningTitle').textContent = formatCareerDay(today.day);
  document.getElementById('eveningInfo').textContent = `День пройдено: +250 очок${healed ? ', +1 ♥' : ''}.`;
  renderWeekNote(week);
  renderEveningDays(today.day, week);
  const isFirst = today.day === 1; // першого дня «усього» нічого не додає
  document.getElementById('eveningStats').innerHTML = [
    ['Довезено', formatNum(today.delivered), formatNum(state.delivered)],
    ['Зароблено', `${formatNum(today.earned)} ₴`, formatNum(state.totalEarned)],
    ['Втрачено', formatNum(today.lost), state.lost === null ? '' : formatNum(state.lost)]
  ].map(([label, now, total]) => `<div><span>${label}</span><b>${now}</b>${total && !isFirst ? `<small>усього ${total}</small>` : ''}</div>`).join('');
  renderEveningBook(today.day);
  renderEveningAlbum();
  document.getElementById('btnNextDay').textContent = week ? 'Наступний тиждень' : 'Наступний день';
  document.getElementById('eveningModal').classList.remove('hidden');
  document.getElementById('eveningModal').scrollTop = 0;
  updateHUD(true);
}

// П'ять днів тижня й зірки, на які він іде зараз
function renderEveningDays(day, week) {
  const el = document.getElementById('eveningDays'), index = (day - 1) % WEEK_DAYS.length;
  el.classList.toggle('hidden', Boolean(week));
  if (week) return;
  const lost = state.weekLost, stars = getWeekStars(lost);
  const hint = lost === null ? 'Тиждень триває.' : !lost ? 'За тиждень жодної втрати!'
    : stars > 1 ? `Втрат за тиждень: ${lost}. <span class="whitespace-nowrap">Для ★★ - до ${WEEK_STARS[1]}.</span>` : `Втрат за тиждень: ${lost}`;
  el.innerHTML = `
    <div class="evening-week">${WEEK_DAYS_SHORT.map((name, i) => `<span class="${i < index ? 'is-done' : i === index ? 'is-done is-now' : ''}">${name}</span>`).join('')}</div>
    <div class="evening-goal">${renderStars(stars)}<span>${hint}</span></div>`;
}

// Зірки й посада саме цієї кар'єри. Найкращі за всі спроби лежать у трудовій книжці
function renderEveningBook(day) {
  const weeksDone = getWeeksDone(day + 1), next = getNextPost(weeksDone);
  document.getElementById('eveningBook').innerHTML = `
    <div class="book-head"><b>${getPost(weeksDone).name}</b><span>${sumStars(state.stars)} із ${MAX_CAREER_STARS} зірок</span></div>
    ${renderBookWeeks(state.stars, getCareerWeek(day))}
    <p>${next.goal} ще ${formatDays(next.weeks * WEEK_DAYS.length - day)}</p>`;
}

// Рядок альбому: нове фото, особливий гість завтра (не щодня, лише суперрідкісний чи пізній) або той, до чийого фото найближче
function renderEveningAlbum() {
  const album = loadAlbum(), { have, total } = getAlbumCount(album);
  const fresh = RESIDENTS.filter(r => getNewResidents(album).includes(r.id)), closest = getClosestResident(album);
  const guest = getCareerGuest(`${state.mode}-${state.seed}`, state.day);
  const { superRare, fromWeek } = guest ? ARCHETYPES[guest.arch] : {};
  const awaited = (superRare || fromWeek) && !album.photos.includes(RESIDENTS.find(r => r.arch === guest.arch).id);
  const shown = fresh.at(-1) || closest || RESIDENTS.find(r => album.photos.includes(r.id)) || RESIDENTS[0];
  const text = fresh.length ? `${have} із ${total} фото`
    : awaited ? `${getWeekDayName(state.day) === WEEK_DAYS[0] ? 'У понеділок' : 'Завтра'} - рідкісний гість!`
    : closest ? `${closest.title}: ще ${formatRides(getRidesLeft(closest, album))}`
    : have ? `${have} із ${total} фото` : 'Збирай фото сусідів';
  document.getElementById('btnEveningAlbum').innerHTML = `
    ${residentPhoto(shown, RESIDENTS.indexOf(shown), !album.photos.includes(shown.id))}
    <span class="mode-album-text"><b>${fresh.length > 1 ? `Нових фото: ${fresh.length}` : fresh.length ? `Нове фото: ${shown.title}` : 'Альбом мешканців'}</b><span>${text}</span></span>
    <span class="end-album-go" aria-hidden="true">›</span>`;
}

document.getElementById('btnNextDay').addEventListener('click', () => {
  if (isCardTapEarly() || !state.cardOffer) return;
  sfx.click();
  document.getElementById('eveningModal').classList.add('hidden');
  showCardPicker();
});
document.getElementById('btnMenuFromEvening').addEventListener('click', e => closeCardsWith(e.currentTarget, returnToMenu));

// Підсумок тижня: зірки, чого забракло до наступної, нова посада й записка від голови ОСББ
function renderWeekNote(week) {
  const el = document.getElementById('eveningWeek');
  el.classList.toggle('hidden', !week);
  if (!week) return;
  el.innerHTML = `
    <span class="week-pic"><img src="img/look/osbbhead-photo.webp?v=${LOOK_VERSION}" alt="" draggable="false"></span>
    <div>
      ${renderStars(week.stars)}
      <h3>Тиждень ${week.week} пройдено</h3>
      <p>${week.post ? `<b class="accent">Нова посада: ${week.post.name.toLowerCase()}!</b> ` : ''}${getStarsHint(week)}</p>
      <p class="week-quote">«${WEEK_NOTES[week.week - 1]}»</p>
      <p class="week-who">Лариса Петрівна, ОСББ</p>
    </div>`;
}

// ---------- Ранок: вибір картки ----------
// isBack - гравець повернувся до кар'єри після перерви
function showCardPicker(isBack = false) {
  cardsShownAt = performance.now();
  hideToast();
  document.getElementById('cardsTitle').textContent = formatCareerDay(state.day);
  // Про важку частину кар'єри кажемо щоразу, коли гравець повертається в неї після перерви. Перед першим її днем про це пише Лариса Петрівна
  const info = state.day >= LAST_CAREER_DAY ? "Останній день: витримай його, і кар'єру пройдено!" : isBack && getLateDays(state.day) ? 'Мешканці щодня нетерплячіші.' : '';
  document.getElementById('cardsInfo').textContent = info;
  document.getElementById('cardsInfo').classList.toggle('hidden', !info);
  if (state.day >= LAST_CAREER_DAY) loadHousePics(); // спільне фото для переможця
  document.getElementById('cardsCoins').textContent = formatNum(state.coins);
  document.getElementById('cardsHearts').textContent = state.hearts;
  const list = document.getElementById('cardsList');
  list.innerHTML = state.cardOffer.map(renderCard).join('');
  list.querySelectorAll('[data-day-card]').forEach(btn => btn.addEventListener('click', () => {
    closeCardsWith(btn, () => { pickDayCard(btn.dataset.dayCard); updateHUD(true); });
  }));
  document.getElementById('cardsModal').classList.remove('hidden');
  document.getElementById('cardsModal').scrollTop = 0;
  updateHUD(true);
}

function hideCardPicker() {
  document.getElementById('cardsModal').classList.add('hidden');
  document.getElementById('eveningModal').classList.add('hidden');
  updateInfoStrip();
}

document.getElementById('btnMenuFromCards').addEventListener('click', e => closeCardsWith(e.currentTarget, returnToMenu));
