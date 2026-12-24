// =========================================================================
// 9. DIRTY-FLAG HUD, DOCK & SHOP MODAL
// =========================================================================
function getNextCheapestGoal() {
  if (!state || state.isDemo) return { minCost: 9999, canAfford: false };
  let minCost = Infinity;
  const offer = getNextShaftOffer();
  if (offer) minCost = Math.min(minCost, offer.cost);
  for (const s of state.shafts) {
    if (s.locked || !s.brandId) continue;
    const ci = ELEVATOR_BRANDS.findIndex(b => b.id === s.brandId);
    const nb = ELEVATOR_BRANDS[ci + 1];
    if (nb) {
      minCost = Math.min(minCost, getLiftPrice(ELEVATOR_BRANDS[ci], nb, state.mode));
    }
  }
  for (const u of BUILDING_UPGRADES) {
    const lvl = state.upgrades[u.id];
    if (lvl < u.maxLvl) minCost = Math.min(minCost, getUpgradeCost(u, lvl, state.mode));
  }
  return { minCost, canAfford: state.coins >= minCost };
}

// На телефоні час і серця не вміщуються поруч із кнопками, тому живуть у смузі під ними
function placeHudStats() {
  const home = document.getElementById(window.innerWidth < 640 ? 'infoStripStats' : 'hudStats');
  for (const id of ['hudTimePill', 'hudHeartsPill']) {
    const pill = document.getElementById(id);
    if (pill.parentElement !== home) home.appendChild(pill);
  }
}

function updateHUD(force = false) {
  if (!state || state.isDemo) return;
  if (force) hudCache = {};

  if (hudCache.coins !== state.coins) {
    hudCache.coins = state.coins;
    document.getElementById('hudCoins').textContent = state.coins;
  }
  if (hudCache.score !== state.score) {
    hudCache.score = state.score;
    document.getElementById('hudScore').textContent = state.score;
  }
  if (hudCache.combo !== state.combo) {
    hudCache.combo = state.combo;
    const multStr = getScoreMult(state.combo).toFixed(2).replace(/\.00$/, '.0').replace(/(\.\d)0$/, '$1');
    document.getElementById('hudCombo').textContent = `×${multStr}`;
  }
  const comboPct = Math.min(100, Math.round((state.comboTimer / COMBO_DURATION) * 100));
  if (hudCache.comboPct !== comboPct) {
    hudCache.comboPct = comboPct;
    document.getElementById('hudComboBar').style.width = `${comboPct}%`;
  }

  const secs = Math.max(0, Math.ceil(state.timeLeft));
  const timerTxt = state.mode === 'career'
    ? `Д${state.day}`
    : `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
  if (hudCache.timerTxt !== timerTxt) {
    hudCache.timerTxt = timerTxt;
    document.getElementById('hudTimer').textContent = timerTxt;
  }

  const ph = getCurrentPhase();
  const skyIconKey = ph.sky < 0.25 ? 'skyMorning' : ph.sky < 0.60 ? 'skyDay' : ph.sky < 0.85 ? 'skyEvening' : 'skyNight';
  if (hudCache.skyIconKey !== skyIconKey) {
    hudCache.skyIconKey = skyIconKey;
    document.getElementById('hudSkyIcon').innerHTML = SVG_ICONS[skyIconKey];
  }

  if (hudCache.phaseName !== ph.name || hudCache.scoreForDuel !== state.score) {
    hudCache.phaseName = ph.name;
    hudCache.scoreForDuel = state.score;
    updateInfoStrip();
  }

  const heartsKey = state.mode === 'career' ? `c_${state.hearts}` : 'hidden';
  if (hudCache.heartsKey !== heartsKey) {
    hudCache.heartsKey = heartsKey;
    const hp = document.getElementById('hudHeartsPill');
    if (state.mode === 'career') {
      hp.classList.remove('hidden');
      hp.innerHTML = Array.from({ length: state.maxHearts }, (_, i) =>
        i < state.hearts ? SVG_ICONS.heartFull : SVG_ICONS.heartEmpty
      ).join('');
    } else {
      hp.classList.add('hidden');
    }
  }

  const { minCost, canAfford } = getNextCheapestGoal();
  const shopPct = minCost === Infinity ? 100 : Math.min(100, Math.round((state.coins / Math.max(1, minCost)) * 100));
  if (hudCache.shopPct !== shopPct) {
    hudCache.shopPct = shopPct;
    document.getElementById('shopProgressBar').style.width = `${shopPct}%`;
  }
  if (hudCache.canAfford !== canAfford) {
    hudCache.canAfford = canAfford;
    document.getElementById('shopBadge').classList.toggle('hidden', !canAfford);
    document.getElementById('btnShop').classList.toggle('shop-shimmer', canAfford);
  }

  const offer = getNextShaftOffer();
  const canUnlockShaft = Boolean(offer) && state.coins >= offer.cost;
  if (hudCache.canUnlockShaft !== canUnlockShaft) {
    hudCache.canUnlockShaft = canUnlockShaft;
    renderDock();
  }
}

function renderDock() {
  const dock = document.getElementById('dispatcherDock');
  if (!dock || !state) return;

  // Шахт, до яких ще не дійшла черга, не показуємо
  const offer = getNextShaftOffer();
  const visible = state.shafts.filter(sh => !sh.locked || sh.index === offer.shaftIdx);
  dock.style.gridTemplateColumns = `repeat(${visible.length}, minmax(0, 1fr))`;
  dock.innerHTML = visible.map((sh, i) => {
    const isSel = i === selectedShaftIdx && !state.isDemo;
    if (sh.locked) {
      const { cost } = offer;
      const canUnlock = state.coins >= cost;
      const borderCls = canUnlock ? 'border-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.3)]' : 'border-amber-400/40';
      const priceCls = canUnlock ? 'bg-emerald-400 text-slate-950' : 'bg-slate-950/85 text-amber-300';
      return `
        <button data-dock-unlock="${i}" class="btn-3d hazard-bg min-h-[54px] rounded-2xl p-2 sm:px-3.5 border ${borderCls} flex items-center justify-between gap-1.5 text-left">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="led-dot led-lock"></span>
              <span class="font-display text-[10px] sm:text-xs font-extrabold text-amber-300 truncate">ШАХТА ${i + 1}</span>
            </div>
            <div class="text-[10px] sm:text-xs font-bold text-slate-300 flex items-center gap-1 mt-0.5">${SVG_ICONS.lock}<span>Відкрити</span></div>
          </div>
          <span class="font-mono-led text-[10px] sm:text-xs font-extrabold px-2 py-1 rounded-xl ${priceCls}">${cost} ₴</span>
        </button>
      `;
    }

    const b = BRAND_MAP[sh.brandId];
    const w = getShaftWeight(sh);
    const led = sh.blackoutPaused ? 'led-gen' : sh.state === 'broken' ? 'led-err' : sh.state === 'moving' ? 'led-busy' : 'led-ok';
    const dots = Array.from({ length: Math.min(6, b.weightCap) }, (_, d) =>
      `<span class="w-1.5 h-1.5 rounded-full ${d < w ? 'bg-sky-400' : 'bg-slate-700'}"></span>`
    ).join('');
    const qStr = sh.queue.length > 0 ? sh.queue.join('→') : '';

    let rightBadge = `<span class="font-mono-led text-[10px] font-bold px-2 py-0.5 rounded-lg bg-slate-950/70 text-slate-400 border border-white/10 hidden sm:inline">Ш${i + 1}</span>`;
    if (sh.state === 'broken') {
      rightBadge = `<button data-dock-repair="${i}" class="btn-3d btn-coral px-2 sm:px-2.5 py-2 rounded-xl font-display font-extrabold text-[10px] shrink-0 animate-pulse flex items-center gap-1">${SVG_ICONS.wrench}<span class="hidden sm:inline">РЕМОНТ</span></button>`;
    } else if (sh.blackoutPaused) {
      rightBadge = '<span class="font-mono-led text-[9px] font-extrabold px-1.5 py-0.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-400/40">ПАУЗА</span>';
    } else if (qStr) {
      rightBadge = `<button data-dock-clear="${i}" title="Очистити чергу" class="btn-3d btn-slate px-1.5 py-1 rounded-lg font-mono-led text-[9px] font-extrabold text-amber-300 flex items-center gap-1 shrink-0"><span>${qStr}</span><span class="text-slate-400">✕</span></button>`;
    }

    return `
      <div data-dock-shaft="${i}" class="btn-3d cursor-pointer gloss-panel min-h-[54px] rounded-2xl p-2 sm:px-3.5 border-l-4 flex items-center justify-between gap-1 ${isSel ? 'ring-2 ring-sky-400/90' : ''} ${sh.blackoutPaused ? 'opacity-60' : ''}" style="border-left-color:${b.accent}">
        <div class="min-w-0">
          <div class="flex items-center gap-1">
            <span class="led-dot ${led}"></span>
            <span class="font-display text-[10px] sm:text-xs font-extrabold text-white truncate">${getBrandShort(b)}</span>
          </div>
          <div class="flex items-center gap-1.5 mt-1">
            <span class="font-mono-led text-[11px] font-extrabold text-sky-300">${String(Math.round(sh.y)).padStart(2, '0')}F</span>
            <div class="flex items-center gap-0.5">${dots}</div>
          </div>
        </div>
        ${rightBadge}
      </div>
    `;
  }).join('');

  dock.querySelectorAll('[data-dock-shaft]').forEach(el => {
    el.addEventListener('click', () => {
      const idx = parseInt(el.dataset.dockShaft, 10);
      if (!state.shafts[idx].blackoutPaused) { selectedShaftIdx = idx; renderDock(); }
    });
  });
  dock.querySelectorAll('[data-dock-repair]').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); repairShaftClick(parseInt(btn.dataset.dockRepair, 10)); });
  });
  dock.querySelectorAll('[data-dock-clear]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.dataset.dockClear, 10);
      state.shafts[idx].queue = [];
      sfx.click();
      renderDock();
    });
  });
  const uBtn = dock.querySelector('[data-dock-unlock]');
  if (uBtn) uBtn.addEventListener('click', () => unlockShaft(parseInt(uBtn.dataset.dockUnlock, 10)));
}
