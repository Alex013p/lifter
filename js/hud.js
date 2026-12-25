// =========================================================================
// 9. DIRTY-FLAG HUD
// =========================================================================
// Найдешевший апгрейд будинку: до нього веде смужка на кнопці з грошима. Ліфти мають власні кнопки
function getNextUpgradeCost() {
  return Math.min(...BUILDING_UPGRADES.map(u => state.upgrades[u.id] < u.maxLvl ? getUpgradeCost(u, state.upgrades[u.id], state.mode) : Infinity));
}

// Серце в хардкорі - третина життя, а очі гравця на будинку, не на панелі: краї поля на мить червоніють
function flashHeartLoss() {
  const glow = document.getElementById('finalGlow');
  if (!reducedMotion.matches && glow.animate) glow.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 800, easing: 'ease-out' });
  updateInfoStrip();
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
    ? `День ${state.day}`
    : `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
  if (hudCache.timerTxt !== timerTxt) {
    hudCache.timerTxt = timerTxt;
    document.getElementById('hudTimer').textContent = timerTxt;
    document.getElementById('hudTimePill').classList.toggle('is-career', state.mode === 'career');
  }
  const duration = state.mode === 'career' ? CAREER_DAY_DURATION : SHIFT_DURATION;
  const timePct = Math.round(Math.min(1, Math.max(0, 1 - state.timeLeft / duration)) * 100);
  if (hudCache.timePct !== timePct) {
    hudCache.timePct = timePct;
    document.getElementById('hudTimeBar').style.width = `${timePct}%`;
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

  const heartsKey = state.mode === 'shift' ? 'hidden' : `${state.mode}_${state.hearts}`;
  if (hudCache.heartsKey !== heartsKey) {
    hudCache.heartsKey = heartsKey;
    const hp = document.getElementById('hudHeartsPill');
    if (state.mode === 'hardcore' && state.hearts < state.maxHearts) flashHeartLoss();
    if (state.mode !== 'shift') {
      hp.classList.remove('hidden');
      hp.innerHTML = Array.from({ length: state.maxHearts }, (_, i) =>
        i < state.hearts ? SVG_ICONS.heartFull : SVG_ICONS.heartEmpty
      ).join('');
    } else {
      hp.classList.add('hidden');
    }
  }

  if (!hasShop()) return;
  updateLiftBar();

  const minCost = getNextUpgradeCost(), canAfford = state.coins >= minCost;
  const shopPct = minCost === Infinity ? 100 : Math.min(100, Math.round((state.coins / Math.max(1, minCost)) * 100));
  if (hudCache.shopPct !== shopPct) {
    hudCache.shopPct = shopPct;
    document.getElementById('shopProgressBar').style.width = `${shopPct}%`;
  }
  if (hudCache.canAfford !== canAfford) {
    hudCache.canAfford = canAfford;
    document.getElementById('shopBadge').classList.toggle('hidden', !canAfford);
    document.getElementById('btnShop').classList.toggle('can-buy', canAfford);
  }
}
