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

function getCardFx(key) {
  const card = state && state.card ? CARD_MAP[state.card] : null;
  return card && key in card.fx ? card.fx[key] : CARD_FX_NONE[key];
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

// Підпис для смуги статусу: залишок страховки або коротка назва картки
function getDayCardLabel() {
  if (!state.card) return '';
  return getCardFx('shield') ? `Захист: ${state.shield}` : CARD_MAP[state.card].short;
}

const CARD_SHOW_GUARD = 600; // мс: екран з'являється посеред гри, тож дотик, призначений ліфту, не рахується
const CARD_CLOSE_DELAY = 400; // мс: другий дотик подвійного має влучити в цей екран, а не в шахту під ним
let cardsShownAt = 0;
let cardPickedAt = -Infinity;
let cardClosing = false;

function closeCardsWith(btn, action) {
  if (cardClosing || performance.now() - cardsShownAt < CARD_SHOW_GUARD) return;
  cardClosing = true;
  btn.classList.add('ring-2', 'ring-amber-300');
  sfx.click();
  const game = state;
  setTimeout(() => {
    cardClosing = false;
    btn.classList.remove('ring-2', 'ring-amber-300');
    if (state === game && state.cardOffer) action();
  }, CARD_CLOSE_DELAY);
}

function renderCard(id) {
  const card = CARD_MAP[id];
  const price = getCardPrice(card, state.day);
  const short = Math.max(0, price - state.coins);
  const { label, color } = card.group;
  return `
    <button data-day-card="${id}" ${short ? 'disabled' : ''} class="btn-3d gloss-panel w-full min-h-[88px] rounded-2xl p-3 border-l-4 text-left ${short ? 'opacity-70 cursor-not-allowed' : ''}" style="border-left-color:${color}">
      <div class="flex items-center justify-between gap-2 mb-1">
        <span class="font-display text-[10px] font-extrabold uppercase tracking-wider" style="color:${color}">${label}</span>
        ${price ? `<span class="font-mono-led text-xs font-extrabold px-2 py-0.5 rounded-lg shrink-0 ${short ? 'bg-slate-950/85 text-amber-300' : 'bg-amber-400 text-slate-950'}">${short ? `бракує ${short}` : price} ₴</span>` : ''}
      </div>
      <div class="font-display text-sm font-extrabold text-white leading-tight mb-1.5">${card.name}</div>
      <div class="text-xs font-bold text-emerald-300 leading-snug">▲ ${card.plus}</div>
      ${card.minus ? `<div class="text-xs font-bold text-rose-300 leading-snug">▼ ${card.minus}</div>` : ''}
    </button>
  `;
}

// finished - щойно пройдений день { day, healed } або null, якщо гравець продовжує збережену кар'єру
function showCardPicker(finished) {
  cardsShownAt = performance.now();
  document.getElementById('cardsTitle').textContent = `ДЕНЬ ${state.day}: ЯКИМ ВІН БУДЕ?`;
  const aging = getLateDays(state.day) === 1 ? ' Далі будинок старіє: поломок і подій більшає.' : '';
  document.getElementById('cardsInfo').textContent = finished
    ? `День ${finished.day} пройдено: +250 очок${finished.healed ? ' і +1 серце' : ''}.${aging}`
    : 'Картка діє один день. Час стоїть.';
  document.getElementById('cardsCoins').textContent = state.coins;
  document.getElementById('cardsHearts').textContent = state.hearts;
  const list = document.getElementById('cardsList');
  list.innerHTML = state.cardOffer.map(renderCard).join('');
  list.querySelectorAll('[data-day-card]').forEach(btn => btn.addEventListener('click', () => {
    closeCardsWith(btn, () => { pickDayCard(btn.dataset.dayCard); updateHUD(true); });
  }));
  document.getElementById('cardsModal').classList.remove('hidden');
  updateHUD(true);
}

function hideCardPicker() {
  document.getElementById('cardsModal').classList.add('hidden');
  updateInfoStrip();
}

document.getElementById('btnMenuFromCards').addEventListener('click', e => closeCardsWith(e.currentTarget, returnToMenu));
