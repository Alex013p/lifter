// =========================================================================
// 9. DIRTY-FLAG HUD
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
}
