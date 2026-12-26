// =========================================================================
// 9a. ПУЛЬТ ПІД БУДИНКОМ: ГРОШІ Й КНОПКА НАСТУПНОГО ЛІФТА ПІД КОЖНОЮ ШАХТОЮ
// =========================================================================
// Один дотик міняє ліфт, гра не зупиняється. Тому головне тут - не купити випадково:
// 1) після купівлі кнопка коротко показує «Готово» і другого ліфта не продає;
// 2) дотик майже туди, куди щойно торкалися з іншою метою (поверх, кнопка вікна), не купує;
// 3) під час ремонту цієї шахти не купує жоден дотик, хоч би куди сповз палець;
// 4) глуха серія лишається глухою, доки палець не зупиниться: інакше купив би другий дотик поспіль;
// 5) на паузі й у вікнах кнопки не діють.
const LIFT_BOUGHT_PAUSE_MS = 900;
const LIFT_TAP_GUARD = { ms: 600, px: 60 };
const LIFT_BTN_MAX_W = 220;

const liftBar = document.getElementById('liftBar');
const liftBtns = Array.from({ length: NUM_SHAFTS }, (_, i) => {
  const btn = document.createElement('button');
  btn.className = 'key buy';
  btn.dataset.buyNext = i;
  btn.innerHTML = '<span class="buy-up" aria-hidden="true">▲</span><span class="buy-name"></span><span class="buy-price"></span><span class="buy-goal"><span></span></span>';
  btn.addEventListener('click', e => tapLiftButton(i, e.detail === 0)); // detail 0 - натиснули з клавіатури
  liftBar.appendChild(btn);
  return btn;
});
let liftBoughtAt = [];
let lastTap = null; // останній дотик до екрана: де, коли, по якій кнопці. deaf - купувати він не мав права або вже купив

document.addEventListener('pointerdown', e => {
  const at = performance.now(), prev = lastTap;
  const btn = e.target.closest ? e.target.closest('[data-buy-next]') : null, idx = btn ? Number(btn.dataset.buyNext) : -1;
  const soon = Boolean(prev) && at - prev.at < LIFT_TAP_GUARD.ms;
  const near = soon && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < LIFT_TAP_GUARD.px;
  // Нетерплячі дотики по кнопці, на яку ще бракує грошей, глухими не стають
  const deaf = idx >= 0 && ((near && prev.idx !== idx) || (soon && prev.idx === idx && prev.deaf)
    || (lastRepairShaft === idx && at - lastRepairTapAt < LIFT_TAP_GUARD.ms) || isLiftJustBought(idx));
  lastTap = { x: e.clientX, y: e.clientY, at, idx, deaf };
}, true);

function isLiftJustBought(idx) { return performance.now() - (liftBoughtAt[idx] ?? -Infinity) < LIFT_BOUGHT_PAUSE_MS; }

function tapLiftButton(idx, fromKeyboard) {
  if (!state || state.isDemo || !state.running || state.paused || state.gameOver) return;
  if ((lastTap && lastTap.deaf && !fromKeyboard) || isLiftJustBought(idx)) return;
  buyNextLift(idx);
}

function buyNextLift(idx) {
  const offer = getNextLiftOffer(idx);
  if (!offer || !installLift(idx, offer.brand.id)) return false;
  liftBoughtAt[idx] = performance.now();
  if (lastTap) lastTap.deaf = true;
  const shaft = state.shafts[idx], pos = getCabCenter(idx, shaft.y);
  shaft.arrivalPulse = 1.0;
  spawnSparks(pos.x, pos.y, 28, offer.brand.accent);
  addPopup(pos.x, pos.y - 18, `${offer.brand.short}!`, offer.brand.accent, idx);
  sfx.fanfare('lift', offer.brand.id);
  sfx.vibrate(25);
  updateHUD();
  return true;
}

// Порожня шахта: дотик до місця «+ Ліфт» ставить найпростіший ліфт, як і кнопка під нею. Дотик вище не купує: хтось збирає на кращий.
// Дотики, що лишилися від купівлі самої шахти чи від ремонту сусіднього ліфта, теж не купують
let shaftFilledAt = -Infinity, lastFilledShaft = -1;
function tapEmptyShaft(idx, floor) {
  const at = performance.now(), { brand, cost } = getNextLiftOffer(idx);
  if (at - shaftUnlockedAt < SHAFT_UNLOCK_PAUSE_MS || at - lastRepairTapAt < REPAIR_TAP_GUARD_MS) return;
  if (state.coins >= cost && floor > state.shafts[idx].y + 1) {
    if (!coach?.hint) showToast('Тисни «+ Ліфт» унизу шахти'); // з відкритою підказкою напис ліг би просто на це місце
    return;
  }
  if (buyNextLift(idx)) { shaftFilledAt = at; lastFilledShaft = idx; return; }
  showToast(`На ${brand.short} бракує ${cost - state.coins} ₴`);
}

// Кнопки стоять рівно під своїми шахтами й зсуваються разом із ними
function placeLiftBar() {
  if (!state || state.isDemo) return;
  const key = [layout.lobbyW, ...layout.shaftWidths].map(v => v.toFixed(1)).join('|') + state.shafts.map(s => s.locked).join();
  if (hudCache.liftBarPlace === key) return;
  hudCache.liftBarPlace = key;
  document.getElementById('btnShop').style.width = `${Math.min(LIFT_BTN_MAX_W, layout.lobbyW - 8)}px`;
  liftBtns.forEach((btn, i) => {
    const room = getShaftW(i) - 6, width = Math.min(LIFT_BTN_MAX_W, room);
    btn.classList.toggle('hidden', state.shafts[i].locked || room < 56); // щойно відкрита шахта ще вузька
    btn.style.width = `${width}px`;
    btn.style.left = `${getShaftX(i) + 3 + (room - width) / 2}px`;
  });
}

function updateLiftBar() {
  placeLiftBar();
  const hinted = coach && coach.hint && coach.hint.shaftIdx !== undefined ? coach.hint.shaftIdx : -1;
  document.getElementById('btnShop').classList.toggle('is-hinted', Boolean(coach && coach.hint && coach.hint.kind === 'upgrade'));
  liftBtns.forEach((btn, i) => {
    const shaft = state.shafts[i];
    if (shaft.locked) return;
    const offer = getNextLiftOffer(i), fresh = isLiftJustBought(i), can = Boolean(offer) && !fresh && state.coins >= offer.cost;
    const pct = !offer || fresh ? 100 : Math.min(100, Math.round(100 * state.coins / Math.max(1, offer.cost)));
    const key = [shaft.brandId, fresh, can, pct, hinted === i].join('|');
    if (hudCache[`lift${i}`] === key) return;
    hudCache[`lift${i}`] = key;
    const [, name, price, goal] = btn.children;
    const here = shaft.brandId ? BRAND_MAP[shaft.brandId].short : '';
    name.textContent = offer && !fresh ? offer.brand.short : here;
    price.textContent = fresh ? 'Готово!' : offer ? `${formatNum(offer.cost)} ₴` : 'Найкращий';
    goal.firstElementChild.style.width = `${pct}%`;
    btn.disabled = !can && !fresh; // «Готово» має чути дотики: серія, що почалася з купівлі, другого ліфта не купує
    btn.classList.toggle('is-ready', can);
    btn.classList.toggle('is-done', fresh || !offer);
    btn.classList.toggle('is-hinted', hinted === i);
    btn.setAttribute('aria-label', offer && !fresh ? `Шахта ${i + 1}: поставити ${offer.brand.name} за ${offer.cost} ₴` : `Шахта ${i + 1}: стоїть ${here}`);
  });
}
