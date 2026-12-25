// =========================================================================
// 9a. ПУЛЬТ ПІД БУДИНКОМ: ГРОШІ Й КНОПКА НАСТУПНОГО ЛІФТА ПІД КОЖНОЮ ШАХТОЮ
// =========================================================================
// Один дотик міняє ліфт, гра не зупиняється. Тому головне тут - не купити випадково:
// 1) після купівлі кнопка коротко показує «Готово» і другий дотик подвійного вже не рахує;
// 2) дотик майже туди, куди щойно торкалися з іншою метою (ремонт, поверх, кнопка вікна), не купує;
// 3) на паузі й у вікнах кнопки не діють.
const LIFT_BOUGHT_PAUSE_MS = 900;
const LIFT_TAP_ECHO = { ms: 600, px: 60 };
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
let lastTap = null, isEchoTap = false;

document.addEventListener('pointerdown', e => {
  const now = performance.now(), on = e.target.closest ? e.target.closest('[data-buy-next]') : null;
  // Нетерплячі дотики по тій самій кнопці - не випадковість: від подвійної купівлі береже пауза
  isEchoTap = Boolean(lastTap && lastTap.on !== on && now - lastTap.at < LIFT_TAP_ECHO.ms
    && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < LIFT_TAP_ECHO.px);
  lastTap = { x: e.clientX, y: e.clientY, at: now, on };
}, true);

function isLiftJustBought(idx) { return performance.now() - (liftBoughtAt[idx] ?? -Infinity) < LIFT_BOUGHT_PAUSE_MS; }

function tapLiftButton(idx, fromKeyboard) {
  if (!state || state.isDemo || !state.running || state.paused || state.gameOver) return;
  if ((isEchoTap && !fromKeyboard) || isLiftJustBought(idx)) return;
  const offer = getNextLiftOffer(idx);
  if (!offer || !installLift(idx, offer.brand.id)) return;
  liftBoughtAt[idx] = performance.now();
  const shaft = state.shafts[idx], pos = getCabCenter(idx, shaft.y);
  shaft.arrivalPulse = 1.0;
  spawnSparks(pos.x, pos.y, 28, offer.brand.accent);
  addPopup(pos.x, pos.y - 18, `${offer.brand.short}!`, offer.brand.accent, idx);
  sfx.fanfare();
  sfx.vibrate(25);
  updateHUD();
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
  const hinted = coach && coach.hint && coach.hint.kind === 'lift' ? coach.hint.shaftIdx : -1;
  liftBtns.forEach((btn, i) => {
    const shaft = state.shafts[i];
    if (shaft.locked) return;
    const offer = getNextLiftOffer(i), fresh = isLiftJustBought(i), can = Boolean(offer) && !fresh && state.coins >= offer.cost;
    const pct = !offer || fresh ? 100 : Math.min(100, Math.round(100 * state.coins / Math.max(1, offer.cost)));
    const key = [shaft.brandId, fresh, can, pct, hinted === i].join('|');
    if (hudCache[`lift${i}`] === key) return;
    hudCache[`lift${i}`] = key;
    const [, name, price, goal] = btn.children;
    const here = BRAND_MAP[shaft.brandId].short;
    name.textContent = offer && !fresh ? offer.brand.short : here;
    price.textContent = fresh ? 'Готово!' : offer ? `${offer.cost} ₴` : 'Найкращий';
    goal.firstElementChild.style.width = `${pct}%`;
    btn.disabled = !can;
    btn.classList.toggle('is-ready', can);
    btn.classList.toggle('is-done', fresh || !offer);
    btn.classList.toggle('is-hinted', hinted === i);
    btn.setAttribute('aria-label', offer && !fresh ? `Шахта ${i + 1}: поставити ${offer.brand.name} за ${offer.cost} ₴` : `Шахта ${i + 1}: стоїть ${here}`);
  });
}
