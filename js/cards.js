// =========================================================================
// 6b. CAREER DAY CARDS: ONE OF THREE BEFORE EACH DAY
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
function offerDayCards(finished = null) {
  state.card = null;
  state.shield = 0;
  state.cardOffer = getCardOffer(`${state.mode}-${state.seed}`, state.day);
  state.paused = true;
  showCardPicker(finished);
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

function closeCardsWith(btn, action) {
  if (cardClosing || performance.now() - cardsShownAt < CARD_SHOW_GUARD) return;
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

// Підсумок тижня стоїть над картками: зірки, чого забракло до наступної, нова посада й записка від голови ОСББ
function renderWeekNote(week) {
  const el = document.getElementById('cardsWeek');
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

// finished - щойно пройдений день { healed, week } або null, якщо гравець продовжує збережену кар'єру. week - див. closeCareerDay
function showCardPicker(finished) {
  const guest = getCareerGuest(`${state.mode}-${state.seed}`, state.day);
  if (guest) loadRareLook(guest.arch); // доки гравець вибирає картку, картинки встигнуть завантажитися
  cardsShownAt = performance.now();
  hideToast();
  document.getElementById('cardsTitle').textContent = formatCareerDay(state.day);
  const info = [
    finished ? `День пройдено: +250 очок${finished.healed ? ', +1 ♥' : ''}.` : '',
    // Про важку частину кар'єри кажемо щоразу, коли гравець повертається в неї після перерви. Перед першим її днем про це пише Лариса Петрівна
    state.day >= LAST_CAREER_DAY ? "Останній день: витримай його, і кар'єру пройдено!" : !finished && getLateDays(state.day) ? 'Мешканці щодня нетерплячіші.' : ''
  ].filter(Boolean).join(' ');
  document.getElementById('cardsInfo').textContent = info;
  document.getElementById('cardsInfo').classList.toggle('hidden', !info);
  renderWeekNote(finished && finished.week);
  if (state.day >= LAST_CAREER_DAY) loadHousePics(); // спільне фото для переможця
  document.getElementById('cardsCoins').textContent = formatNum(state.coins);
  document.getElementById('cardsHearts').textContent = state.hearts;
  const list = document.getElementById('cardsList');
  list.innerHTML = state.cardOffer.map(renderCard).join('');
  list.querySelectorAll('[data-day-card]').forEach(btn => btn.addEventListener('click', () => {
    closeCardsWith(btn, () => { pickDayCard(btn.dataset.dayCard); updateHUD(true); });
  }));
  document.getElementById('cardsModal').classList.remove('hidden');
  document.getElementById('cardsModal').scrollTop = 0; // з підсумком тижня екран довший за малий телефон
  updateHUD(true);
}

function hideCardPicker() {
  document.getElementById('cardsModal').classList.add('hidden');
  updateInfoStrip();
}

document.getElementById('btnMenuFromCards').addEventListener('click', e => closeCardsWith(e.currentTarget, returnToMenu));
