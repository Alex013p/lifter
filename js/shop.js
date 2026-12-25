function openShop(tab = 'lifts', shaftIdx = 0) {
  if (!state || state.isDemo || state.gameOver || state.cardOffer) return;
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

  if (shopTab === 'lifts') {
    tLifts.className = 'btn-3d btn-gold py-2 rounded-xl font-display font-extrabold text-xs';
    tUpg.className = 'btn-3d btn-slate py-2 rounded-xl font-display font-bold text-xs';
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
        <div class="hazard-bg rounded-2xl p-3 border ${can ? 'border-emerald-400' : 'border-amber-400/40'} flex items-center justify-between gap-3">
          <div>
            <div class="font-display font-extrabold text-xs sm:text-sm text-amber-300">ВІДКРИТИ ${shaftIdx === 1 ? '2-ГУ' : '3-ТЮ'} ШАХТУ</div>
            <div class="text-xs text-slate-200">+1 активний ліфт у будинку одразу!</div>
          </div>
          <button id="btnBannerUnlock" ${can ? '' : 'disabled'} class="btn-3d ${can ? 'btn-emerald' : 'btn-slate opacity-50 cursor-not-allowed'} px-4 py-2 rounded-xl font-display font-extrabold text-xs shrink-0 flex items-center gap-1.5">
            ${SVG_ICONS.lock}<span>${cost} ₴</span>
          </button>
        </div>
      `;
      const bBtn = document.getElementById('btnBannerUnlock');
      if (bBtn) bBtn.addEventListener('click', () => { unlockShaft(shaftIdx, true); renderShop(); });
    } else {
      banner.classList.add('hidden');
    }

    const visible = state.shafts.filter(sh => !sh.locked || sh.index === offer.shaftIdx);
    shaftTabs.style.gridTemplateColumns = `repeat(${visible.length}, minmax(0, 1fr))`;
    shaftTabs.innerHTML = visible.map((sh, i) => {
      const act = i === shopSelectedShaft;
      const lbl = sh.locked ? 'Закрито' : getBrandShort(BRAND_MAP[sh.brandId]);
      const cls = act ? 'bg-sky-500/25 border-sky-400 text-white' : 'bg-slate-950/70 border-white/10 text-slate-400';
      return `
        <button data-shop-shaft="${i}" class="btn-3d p-2 rounded-xl border text-left ${cls}">
          <div class="text-[10px] font-bold uppercase">Шахта ${i + 1}</div>
          <div class="text-xs font-extrabold truncate">${lbl}</div>
        </button>
      `;
    }).join('');
    shaftTabs.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => { shopSelectedShaft = parseInt(btn.dataset.shopShaft, 10); renderShop(); });
    });

    const curShaft = state.shafts[shopSelectedShaft];
    if (curShaft.locked) {
      body.innerHTML = '<div class="p-6 text-center text-sm text-slate-300">Щоб поставити сюди ліфт, спершу відкрийте шахту кнопкою вище.</div>';
      return;
    }

    const curBrand = BRAND_MAP[curShaft.brandId];
    const tradeIn = getTradeIn(curBrand, state.mode);

    body.innerHTML = ELEVATOR_BRANDS.map(b => {
      const isInst = curShaft.brandId === b.id;
      const isLower = b.tier < curBrand.tier;
      const finalCost = getLiftPrice(curBrand, b, state.mode);
      const can = state.coins >= finalCost && !isInst && !isLower;

      let actionHtml = '';
      if (isInst) {
        actionHtml = '<span class="px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 font-display font-bold text-[10px]">✓ Встановлено</span>';
      } else if (isLower) {
        actionHtml = '<span class="px-3 py-1.5 rounded-xl bg-slate-800/80 text-slate-400 font-display font-bold text-[10px] border border-white/10">Нижчий клас</span>';
      } else {
        const btnCls = can ? 'btn-gold' : 'btn-slate opacity-50 cursor-not-allowed';
        const tradeHtml = tradeIn > 0 ? `<span class="text-[10px] text-emerald-400 font-bold">Старий ліфт -${tradeIn} ₴</span>` : '';
        actionHtml = `<button data-buy-lift="${b.id}" ${can ? '' : 'disabled'} class="btn-3d ${btnCls} px-4 py-2 rounded-xl font-display font-extrabold text-xs">${finalCost} ₴</button>${tradeHtml}`;
      }

      return `
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl border ${isInst ? 'bg-emerald-500/12 border-emerald-400/50' : 'bg-slate-950/75 border-white/10'}">
          <div class="flex items-center gap-3 flex-1 min-w-0">
            <div class="w-16 h-16 rounded-2xl bg-slate-950 border border-white/15 overflow-hidden shrink-0 shadow-inner">
              <canvas class="shop-preview" data-brand="${b.id}" width="128" height="128" style="width:64px;height:64px;"></canvas>
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-display font-extrabold text-xs sm:text-sm text-white">${getBrandName(b)}</span>
                <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/10 text-slate-200">${b.origin}</span>
                <span class="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300">Чайові ×${b.tipMult}</span>
              </div>
              <p class="text-[11px] text-slate-300 mt-0.5 leading-snug">${b.desc}</p>
              <div class="grid grid-cols-3 gap-2 mt-2">
                <div>
                  <div class="text-[9px] text-slate-400 font-bold">Швидкість</div>
                  <div class="h-1.5 bg-slate-800 rounded-full overflow-hidden"><div class="h-full bg-sky-400" style="width:${b.speedPct}%"></div></div>
                </div>
                <div>
                  <div class="text-[9px] text-slate-400 font-bold">Місткість (${b.weightCap})</div>
                  <div class="h-1.5 bg-slate-800 rounded-full overflow-hidden"><div class="h-full bg-emerald-400" style="width:${b.capPct}%"></div></div>
                </div>
                <div>
                  <div class="text-[9px] text-slate-400 font-bold">Надійність</div>
                  <div class="h-1.5 bg-slate-800 rounded-full overflow-hidden"><div class="h-full bg-amber-400" style="width:${b.relPct}%"></div></div>
                </div>
              </div>
            </div>
          </div>
          <div class="shrink-0 flex sm:flex-col items-center sm:items-end justify-between gap-1">
            ${actionHtml}
          </div>
        </div>
      `;
    }).join('');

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
        pendingInstallFx.push({ shaftIdx: shopSelectedShaft, color: b.accent, label: `${getBrandShort(b)}!` });
        sfx.fanfare();
        showToast(`Встановлено ${getBrandName(b)} у Шахту ${shopSelectedShaft + 1}!`);
        updateHUD(); renderShop();
      });
    });
  } else {
    tUpg.className = 'btn-3d btn-gold py-2 rounded-xl font-display font-extrabold text-xs';
    tLifts.className = 'btn-3d btn-slate py-2 rounded-xl font-display font-bold text-xs';
    banner.classList.add('hidden');
    shaftTabs.classList.add('hidden');

    body.innerHTML = BUILDING_UPGRADES.map(up => {
      const lvl = state.upgrades[up.id];
      const isMax = lvl >= up.maxLvl;
      const cost = isMax ? 0 : getUpgradeCost(up, lvl, state.mode);
      const can = !isMax && state.coins >= cost;
      const rightHtml = isMax
        ? '<span class="px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 font-display font-bold text-[10px]">Макс.</span>'
        : `<button data-buy-upg="${up.id}" ${can ? '' : 'disabled'} class="btn-3d ${can ? 'btn-gold' : 'btn-slate opacity-50 cursor-not-allowed'} px-4 py-2 rounded-xl font-display font-extrabold text-xs">${cost} ₴</button>`;

      return `
        <div class="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-950/75 border border-white/10">
          <div class="flex items-center gap-3">
            <div class="w-12 h-12 rounded-2xl bg-slate-900 border border-white/15 flex items-center justify-center shrink-0">${SVG_ICONS[up.iconKey] || ''}</div>
            <div>
              <div class="flex items-center gap-2">
                <span class="font-display font-extrabold text-xs sm:text-sm text-white">${up.name}</span>
                <span class="font-mono-led text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300">Рів. ${lvl}/${up.maxLvl}</span>
              </div>
              <p class="text-xs text-slate-300 mt-0.5">${up.desc}</p>
            </div>
          </div>
          <div class="shrink-0">${rightHtml}</div>
        </div>
      `;
    }).join('');

    body.querySelectorAll('[data-buy-upg]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.buyUpg;
        const up = BUILDING_UPGRADES.find(u => u.id === id);
        if (!buyUpgrade(id)) return;
        sfx.fanfare();
        showToast(`${up.name} покращено до рівня ${state.upgrades[id]}!`);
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
    drawElevatorCab(c, item.brandId, 32, 33, 48, 50, {
      doorProgress: door, floorNum: 8, passengers: [], isBroken: false,
      arrivalPulse: item.brandId === 'kone' && door > 0.7 ? 0.85 : 0, now
    });
  }
}
