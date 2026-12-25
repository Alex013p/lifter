// =========================================================================
// 9. DIRTY-FLAG HUD
// =========================================================================
// Найдешевший апгрейд будинку: до нього веде смужка на кнопці з грошима. Ліфти мають власні кнопки
function getNextUpgradeCost() {
  return Math.min(...BUILDING_UPGRADES.map(u => state.upgrades[u.id] < u.maxLvl ? getUpgradeCost(u, state.upgrades[u.id], state.mode) : Infinity));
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
    document.getElementById('hudScorePill').classList.toggle('is-long', state.score >= 100000);
  }
  const secs = Math.max(0, Math.ceil(state.timeLeft));
  const timerTxt = state.mode === 'career'
    ? `День ${state.day}`
    : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  if (hudCache.timerTxt !== timerTxt) {
    hudCache.timerTxt = timerTxt;
    document.getElementById('hudTimer').textContent = timerTxt;
  }
  const duration = state.mode === 'career' ? CAREER_DAY_DURATION : SHIFT_DURATION;
  const timePct = Math.round(Math.min(1, Math.max(0, 1 - state.timeLeft / duration)) * 100);
  if (hudCache.timePct !== timePct) {
    hudCache.timePct = timePct;
    document.getElementById('hudTimeBar').style.width = `${timePct}%`;
  }

  const ph = getCurrentPhase();
  if (hudCache.phaseName !== ph.name || hudCache.scoreForDuel !== state.score) {
    hudCache.phaseName = ph.name;
    hudCache.scoreForDuel = state.score;
    updateInfoStrip();
  }

  const heartsKey = state.mode === 'career' ? `c_${state.hearts}_${state.shield}` : 'hidden';
  if (hudCache.heartsKey !== heartsKey) {
    hudCache.heartsKey = heartsKey;
    const hp = document.getElementById('hudHeartsPill');
    if (state.mode === 'career') {
      hp.classList.remove('hidden');
      hp.innerHTML = Array.from({ length: state.maxHearts }, (_, i) =>
        i < state.hearts ? SVG_ICONS.heartFull : SVG_ICONS.heartEmpty
      ).join('') + SVG_ICONS.heartShield.repeat(state.shield || 0); // страховка - золоті серця поверх звичайних
    } else {
      hp.classList.add('hidden');
    }
  }

  updateLiftBar();

  const minCost = getNextUpgradeCost(), canAfford = state.coins >= minCost;
  const shopPct = minCost === Infinity ? 100 : Math.min(100, Math.round((state.coins / Math.max(1, minCost)) * 100));
  if (hudCache.shopPct !== shopPct) {
    hudCache.shopPct = shopPct;
    document.getElementById('shopProgressBar').style.width = `${shopPct}%`;
  }
  if (hudCache.canAfford !== canAfford) {
    hudCache.canAfford = canAfford;
    document.getElementById('btnShop').classList.toggle('can-buy', canAfford);
  }
}
