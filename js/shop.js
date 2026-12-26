function openShop(tab = 'lifts', shaftIdx = 0) {
  if (!state || state.isDemo || state.gameOver || state.cardOffer || !hasShop()) return;
  shopTab = tab;
  shopSelectedShaft = shaftIdx;
  state.paused = true;
  renderShop();
  document.getElementById('shopModal').classList.remove('hidden');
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

function renderShop() {
  document.getElementById('shopCoinsDisplay').textContent = state.coins;
  const tLifts = document.getElementById('shopTabLifts');
  const tUpg = document.getElementById('shopTabUpgrades');
  const banner = document.getElementById('shopUnlockBanner');
  const shaftTabs = document.getElementById('shopShaftTabs');
  const body = document.getElementById('shopBody');
  shopPreviews = [];

  tLifts.classList.toggle('is-on', shopTab === 'lifts');
  tUpg.classList.toggle('is-on', shopTab !== 'lifts');

  if (shopTab === 'lifts') {
    shaftTabs.classList.remove('hidden');

    const offer = getNextShaftOffer();
    if (offer) {
      const { cost, shaftIdx } = offer;
      // Перші миті після купівлі кнопка неактивна: під пальцем уже інша шахта (див. unlockShaft)
      const wait = shaftUnlockedAt + SHAFT_UNLOCK_PAUSE_MS - performance.now();
      const can = state.coins >= cost && wait <= 0;
      if (wait > 0) setTimeout(() => { if (!document.getElementById('shopModal').classList.contains('hidden')) renderShop(); }, wait + 20);
      banner.classList.remove('hidden');
      banner.innerHTML = `
        <div class="plate flex items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="plate-name">Відкрити ${shaftIdx === 1 ? '2-гу' : '3-тю'} шахту</div>
            <div class="plate-text">Ще один ліфт одразу</div>
          </div>
          <button id="btnBannerUnlock" ${can ? '' : 'disabled'} class="key key-main">${cost} ₴</button>
        </div>
      `;
      const bBtn = document.getElementById('btnBannerUnlock');
      if (bBtn) bBtn.addEventListener('click', () => { unlockShaft(shaftIdx, true); renderShop(); });
    } else {
      banner.classList.add('hidden');
    }

    const visible = state.shafts.filter(sh => !sh.locked || sh.index === offer.shaftIdx);
    shaftTabs.style.gridTemplateColumns = `repeat(${visible.length}, minmax(0, 1fr))`;
    shaftTabs.innerHTML = visible.map((sh, i) => `
      <button data-shop-shaft="${i}" class="key key-tab shaft-key ${i === shopSelectedShaft ? 'is-on' : ''}">
        <small>Шахта ${i + 1}</small><span>${sh.locked ? 'Закрито' : BRAND_MAP[sh.brandId].short}</span>
      </button>
    `).join('');
    shaftTabs.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => { shopSelectedShaft = parseInt(btn.dataset.shopShaft, 10); renderShop(); });
    });

    const curShaft = state.shafts[shopSelectedShaft];
    if (curShaft.locked) {
      body.innerHTML = '<div class="lb-note">Щоб поставити сюди ліфт, спершу відкрий шахту кнопкою вище.</div>';
      return;
    }

    const curBrand = BRAND_MAP[curShaft.brandId];
    const tradeIn = getTradeIn(curBrand, state.mode);

    // Показуємо лише те, що стоїть зараз, і те, на що можна замінити: нижчий клас купити не можна
    const note = tradeIn > 0 && curBrand !== ELEVATOR_BRANDS[ELEVATOR_BRANDS.length - 1] ? `<p class="plate-text text-center">За старий ліфт повертаємо ${tradeIn} ₴, у цінах це вже враховано</p>` : '';
    body.innerHTML = ELEVATOR_BRANDS.filter(b => b.tier >= curBrand.tier).map(b => {
      const isInst = b.id === curBrand.id;
      const cost = getLiftPrice(curBrand, b, state.mode);
      const action = isInst ? '<div class="plate-state">Стоїть зараз</div>'
        : `<button data-buy-lift="${b.id}" ${state.coins >= cost ? '' : 'disabled'} class="key key-main">${cost} ₴</button>`;
      const stat = (label, pct) => `<div class="stat"><span>${label}</span><i><i style="width:${pct}%"></i></i></div>`;
      return `
        <div class="plate ${isInst ? 'is-here' : ''}">
          <div class="flex items-center gap-2.5">
            <div class="plate-pic"><canvas class="shop-preview" data-brand="${b.id}" width="128" height="128" style="width:64px;height:64px;"></canvas></div>
            <div class="min-w-0 flex-1">
              <div class="plate-name">${b.name}</div>
              ${stat('Швидкість', b.speedPct)}${stat(`Місць: ${b.weightCap}`, b.capPct)}${stat('Надійність', b.relPct)}
            </div>
            <div class="plate-side">${action}Чайові ×${b.tipMult}</div>
          </div>
          ${b.tier === curBrand.tier + 1 ? `<p class="plate-text mt-1.5">${b.desc}</p>` : ''}
        </div>
      `;
    }).join('') + note;

    shopPreviews = Array.from(body.querySelectorAll('.shop-preview')).map(cv => {
      const c = cv.getContext('2d');
      c.setTransform(2, 0, 0, 2, 0, 0);
      return { ctx: c, brandId: cv.dataset.brand };
    });

    body.querySelectorAll('[data-buy-lift]').forEach(btn => {
      btn.addEventListener('click', () => {
        const bid = btn.dataset.buyLift;
        const b = BRAND_MAP[bid];
        if (!installLift(shopSelectedShaft, bid)) return;
        pendingInstallFx.push({ shaftIdx: shopSelectedShaft, color: b.accent, label: `${b.short}!` });
        sfx.fanfare('lift', bid);
        showToast(`Встановлено ${b.name} у шахту ${shopSelectedShaft + 1}!`);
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
      const can = !isMax && state.coins >= cost;
      const action = isMax ? '<div class="plate-state">Найвищий рівень</div>'
        : `<button data-buy-upg="${up.id}" ${can ? '' : 'disabled'} class="key key-main">${cost} ₴</button>`;
      const lamps = Array.from({ length: up.maxLvl }, (_, i) => `<i class="${i < lvl ? 'is-on' : ''}"></i>`).join('');

      return `
        <div class="plate">
          <div class="flex items-center gap-2.5">
            <div class="plate-pic">${SVG_ICONS[up.iconKey] || ''}</div>
            <div class="min-w-0 flex-1">
              <div class="plate-name">${up.name}</div>
              <div class="plate-text flex items-center gap-2">Рівень ${lvl} з ${up.maxLvl} <span class="lamps" aria-hidden="true">${lamps}</span></div>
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
        const up = BUILDING_UPGRADES.find(u => u.id === id);
        if (!buyUpgrade(id)) return;
        sfx.fanfare('upgrade');
        showToast(`«${up.name}»: тепер рівень ${state.upgrades[id]}!`);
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
    c.clearRect(0, 0, 64, 64);
    c.fillStyle = '#060a14';
    c.fillRect(0, 0, 64, 64);
    drawElevatorCab(c, item.brandId, 32, 36, 48, 43, {
      doorProgress: door, floorNum: 8, passengers: [], isBroken: false,
      arrivalPulse: item.brandId === 'kone' && door > 0.7 ? 0.85 : 0, now
    });
  }
}
