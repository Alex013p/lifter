// =========================================================================
// 9. DIRTY-FLAG HUD
// =========================================================================
// Найдешевший апгрейд будинку: до нього веде смужка на кнопці з грошима. Ліфти мають власні кнопки
function getNextUpgradeCost() {
  return Math.min(...BUILDING_UPGRADES.map(u => state.upgrades[u.id] < u.maxLvl ? getUpgradeCost(u, state.upgrades[u.id], state.mode) : Infinity));
}

// Скарга в хардкорі псує ліфт, а очі гравця на будинку, не на панелі: краї поля на мить червоніють
function flashLoss() {
  const glow = document.getElementById('finalGlow');
  if (!reducedMotion.matches && glow.animate) glow.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 800, easing: 'ease-out' });
}

function updateHUD(force = false) {
  if (!state || state.isDemo) return;
  if (force) hudCache = {};

  if (hudCache.coins !== state.coins) {
    hudCache.coins = state.coins;
    document.getElementById('hudCoins').textContent = formatNum(state.coins);
  }
  if (hudCache.score !== state.score) {
    hudCache.score = state.score;
    document.getElementById('hudScore').textContent = formatNum(state.score);
    document.getElementById('hudScorePill').classList.toggle('is-long', state.score >= 100000);
  }
  // У спринті час спливає, а в хардкорі росте: скільки вже протримано. Смужка під ним повзе до наступної капості
  const isCareer = state.mode === 'career', isHardcore = state.mode === 'hardcore';
  const timerTxt = isCareer ? formatCareerDay(state.day) : formatHeldTime(isHardcore ? state.timeElapsed : Math.max(0, Math.ceil(state.timeLeft)));
  if (hudCache.timerTxt !== timerTxt) {
    hudCache.timerTxt = timerTxt;
    document.getElementById('hudWeek').textContent = isCareer ? `Тиждень ${getCareerWeek(state.day)}` : '';
    document.getElementById('hudTimer').textContent = isCareer ? getWeekDayName(state.day) : timerTxt;
    document.getElementById('hudTimePill').classList.toggle('is-career', isCareer);
  }
  const timePart = isHardcore ? state.timeElapsed / HARDCORE.wave % 1 : 1 - state.timeLeft / (isCareer ? CAREER_DAY_DURATION : SHIFT_DURATION);
  const timePct = Math.round(Math.min(1, Math.max(0, timePart)) * 100);
  if (hudCache.timePct !== timePct) {
    hudCache.timePct = timePct;
    document.getElementById('hudTimeBar').style.width = `${timePct}%`;
  }

  const ph = getCurrentPhase();
  if (hudCache.phaseName !== ph.name || hudCache.scoreForDuel !== state.score || isHardcore) {
    hudCache.phaseName = ph.name;
    hudCache.scoreForDuel = state.score;
    updateInfoStrip();
  }

  // Праворуч від новин: серця в кар'єрі, а в хардкорі капості, що вже діють. Доки рядок розповідає про нову капость, усе місце її
  const news = isHardcore && getHardcoreNews();
  const sideKey = isCareer ? `${state.hearts}_${state.shield}` : isHardcore && !(news && news.wide) ? `капостей ${state.mischiefs.length}` : '';
  if (hudCache.sideKey !== sideKey) {
    hudCache.sideKey = sideKey;
    const side = document.getElementById('hudHeartsPill');
    side.classList.toggle('hidden', !sideKey);
    side.innerHTML = isHardcore ? state.mischiefs.map(m => SVG_ICONS[m.iconKey]).join('')
      : Array.from({ length: state.maxHearts }, (_, i) => (i < state.hearts ? SVG_ICONS.heartFull : SVG_ICONS.heartEmpty)).join('')
        + SVG_ICONS.heartShield.repeat(state.shield || 0); // страховка - золоті серця поверх звичайних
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
    document.getElementById('btnShop').classList.toggle('can-buy', canAfford);
  }
}
