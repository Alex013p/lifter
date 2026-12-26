function openShop(tab = 'lifts', shaftIdx = 0) {
  if (!state || state.isDemo || state.gameOver || state.cardOffer || !hasShop()) return;
  const empty = state.shafts.find(s => !s.locked && !hasLift(s)); // порожній шахті ліфт потрібен найбільше
  shopSelectedShaft = empty ? empty.index : state.shafts[shaftIdx].locked ? 0 : shaftIdx;
  state.paused = true;
  hideToast();
  document.getElementById('shopModal').classList.remove('hidden');
  showShopTab(tab);
}

function showShopTab(tab) {
  shopTab = tab;
  renderShop();
  document.getElementById('shopScroll').scrollTop = 0;
}

function closeShop() {
  document.getElementById('shopModal').classList.add('hidden');
  shopPreviews = [];
  if (state && !state.gameOver && !tutActive && document.getElementById('pauseOverlay').classList.contains('hidden')) {
    state.paused = false;
  }
  if (pendingInstallFx.length > 0 && state) {
    for (const [i, fx] of pendingInstallFx.entries()) {
      const sh = state.shafts[fx.shaftIdx];
      if (sh) {
        const pos = getCabCenter(fx.shaftIdx, sh.y);
        sh.arrivalPulse = 1.0;
        spawnSparks(pos.x, pos.y, 28, fx.color);
        addPopup(pos.x, pos.y - 18 - i * 18, fx.label, fx.color, fx.shaftIdx);
      }
    }
    pendingInstallFx = [];
  }
}

// Після купівлі список перемальовується, і під пальцем опиняється вже інша ціна. Тому на мить усі ціни неактивні,
// інакше швидкий подвійний дотик купив би два ліфти чи два рівні апгрейду
let shopBoughtAt = -Infinity, shopWaitTimer = 0;
function getShopWait() { return Math.max(shaftUnlockedAt, shopBoughtAt) + SHAFT_UNLOCK_PAUSE_MS - performance.now(); }

function picHtml(brandId) { return `<div class="plate-pic"><canvas class="shop-preview" data-brand="${brandId}" width="116" height="116"></canvas></div>`; }

function renderShop() {
  document.getElementById('shopCoinsDisplay').textContent = formatNum(state.coins);
  const tLifts = document.getElementById('shopTabLifts');
  const tUpg = document.getElementById('shopTabUpgrades');
  const banner = document.getElementById('shopUnlockBanner');
  const shaftTabs = document.getElementById('shopShaftTabs');
  const body = document.getElementById('shopBody');
  shopPreviews = [];
  const wait = getShopWait(), isWaiting = wait > 0;
  clearTimeout(shopWaitTimer);
  if (isWaiting) shopWaitTimer = setTimeout(() => { if (!document.getElementById('shopModal').classList.contains('hidden')) renderShop(); }, wait + 20);

  tLifts.classList.toggle('is-on', shopTab === 'lifts');
  tUpg.classList.toggle('is-on', shopTab !== 'lifts');

  if (shopTab === 'lifts') {
    const offer = getNextShaftOffer();
    if (offer) {
      const { cost, shaftIdx } = offer;
      const can = state.coins >= cost && !isWaiting;
      banner.classList.remove('hidden');
      banner.innerHTML = `
        <div class="plate flex items-center gap-2.5">
          ${picHtml('')}
          <div class="min-w-0 flex-1">
            <div class="plate-name">Шахта ${shaftIdx + 1}</div>
            <div class="plate-text">Ліфт купують окремо</div>
          </div>
          <button id="btnBannerUnlock" ${can ? '' : 'disabled'} class="key key-main">${formatNum(cost)} ₴</button>
        </div>
      `;
      const bBtn = document.getElementById('btnBannerUnlock');
      if (bBtn) bBtn.addEventListener('click', () => { if (unlockShaft(shaftIdx, true)) shopSelectedShaft = shaftIdx; renderShop(); });
    } else {
      banner.classList.add('hidden');
    }

    const visible = state.shafts.filter(sh => !sh.locked);
    shaftTabs.classList.toggle('hidden', visible.length < 2); // з одного вибирати нічого
    shaftTabs.style.gridTemplateColumns = `repeat(${visible.length}, minmax(0, 1fr))`;
    shaftTabs.innerHTML = visible.map((sh, i) => `
      <button data-shop-shaft="${i}" class="key key-tab shaft-key ${i === shopSelectedShaft ? 'is-on' : ''}">
        <small>Шахта ${i + 1}</small><span>${hasLift(sh) ? BRAND_MAP[sh.brandId].short : 'Порожня'}</span>
      </button>
    `).join('');
    shaftTabs.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => { shopSelectedShaft = parseInt(btn.dataset.shopShaft, 10); renderShop(); });
    });

    const curShaft = state.shafts[shopSelectedShaft];
    const curBrand = BRAND_MAP[curShaft.brandId];

    // Показуємо лише те, що стоїть зараз, і те, на що можна замінити: нижчий клас купити не можна
    body.innerHTML = ELEVATOR_BRANDS.filter(b => b.tier >= getLiftTier(curShaft)).map(b => {
      const isInst = b === curBrand;
      const cost = getLiftPrice(curBrand, b, state.mode);
      const action = isInst ? '<div class="plate-state">Стоїть зараз</div>'
        : `<button data-buy-lift="${b.id}" ${state.coins >= cost && !isWaiting ? '' : 'disabled'} class="key key-main">${formatNum(cost)} ₴</button>`;
      const stat = (label, pct) => `<div class="stat"><span>${label}</span><i><i style="width:${pct}%"></i></i></div>`;
      return `
        <div class="plate ${isInst ? 'is-here' : ''}">
          <div class="flex items-center gap-2.5">
            ${picHtml(b.id)}
            <div class="min-w-0 flex-1">
              <div class="plate-name">${b.name}</div>
              ${stat('Швидкість', b.speedPct)}${stat(`Місць: ${b.weightCap}`, b.capPct)}${stat('Надійність', b.relPct)}
            </div>
            <div class="plate-side">${action}Чайові ×${formatNum(b.tipMult)}</div>
          </div>
        </div>
      `;
    }).join('');

    shopPreviews = Array.from(document.querySelectorAll('#shopModal .shop-preview')).map(cv => {
      const c = cv.getContext('2d');
      c.setTransform(2, 0, 0, 2, 0, 0);
      return { ctx: c, brandId: cv.dataset.brand };
    });

    body.querySelectorAll('[data-buy-lift]').forEach(btn => {
      btn.addEventListener('click', () => {
        const bid = btn.dataset.buyLift;
        const b = BRAND_MAP[bid];
        if (!installLift(shopSelectedShaft, bid)) return;
        shopBoughtAt = performance.now();
        pendingInstallFx.push({ shaftIdx: shopSelectedShaft, color: b.accent, label: `${b.short}!` });
        sfx.fanfare('lift', bid);
        updateHUD(); renderShop();
      });
    });
  } else {
    banner.classList.add('hidden');
    shaftTabs.classList.add('hidden');

    body.innerHTML = BUILDING_UPGRADES.map(up => {
      const lvl = state.upgrades[up.id];
      const isMax = lvl >= up.maxLvl;
      const cost = isMax ? 0 : getUpgradeCost(up, lvl, state.mode);
      const can = !isMax && state.coins >= cost && !isWaiting;
      const action = isMax ? '<div class="plate-state">Найвищий рівень</div>'
        : `<button data-buy-upg="${up.id}" ${can ? '' : 'disabled'} class="key key-main">${formatNum(cost)} ₴</button>`;

      return `
        <div class="plate">
          <div class="flex items-center gap-2.5">
            <div class="plate-pic">${SVG_ICONS[up.iconKey] || ''}</div>
            <div class="min-w-0 flex-1">
              <div class="plate-name">${up.name}</div>
              <div class="plate-text">Рівень ${lvl} з ${up.maxLvl}</div>
            </div>
            ${action}
          </div>
          <p class="plate-text mt-1.5">${up.desc}</p>
        </div>
      `;
    }).join('');

    body.querySelectorAll('[data-buy-upg]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.buyUpg;
        if (!buyUpgrade(id)) return;
        shopBoughtAt = performance.now();
        sfx.fanfare('upgrade');
        updateHUD(); renderShop();
      });
    });
  }
}

function renderShopPreviews(now) {
  if (shopPreviews.length === 0) return;
  const wave = (Math.sin(now * 2.0) + 1) * 0.5;
  const door = wave > 0.62 ? (wave - 0.62) / 0.38 : 0;
  for (const item of shopPreviews) {
    const c = item.ctx;
    c.clearRect(0, 0, 58, 58);
    c.fillStyle = '#060a14';
    c.fillRect(0, 0, 58, 58);
    if (!item.brandId) { drawEmptyShaftPic(c); continue; }
    drawElevatorCab(c, item.brandId, 29, 33, 48, 43, {
      doorProgress: door, floorNum: 8, passengers: [], isBroken: false,
      arrivalPulse: item.brandId === 'kone' && door > 0.7 ? 0.85 : 0, now
    });
  }
}
