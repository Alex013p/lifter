// =========================================================================
// 11c. BACK BUTTON & AUTO PAUSE
// =========================================================================
// Кнопка (або жест) «Назад» закриває те, що відкрите: вікно, магазин, звіт. Під час гри вона ставить паузу.
// Браузер каже нам про «Назад», лише коли в історії є наш запис, тому доки є що закривати,
// над звичайним записом сторінки (base) лежить ще один (guard). У меню без вікон його знято, і «Назад» виходить із гри.
let backPopping = false; // guard знімаємо ми самі, це не гравець натиснув «Назад»
let pageUrl = window.location.href; // адреса, яка має лишитися після «Назад»: у base може бути давніша

function getBackEntry() { return history.state && history.state.lift; }

// Код зміни в адресі міняємо без нового запису в історії
function setPageUrl(url) {
  try { history.replaceState(history.state, '', url); } catch {}
  pageUrl = window.location.href;
}

// Що закриє «Назад»: спершу найвище вікно. null - закривати нічого
function getBackAction() {
  const isOpen = id => !document.getElementById(id).classList.contains('hidden');
  if (isOpen('albumModal')) return isOpen('residentView') ? closeResident : closeAlbum;
  if (isOpen('leaderboardModal')) return closeLeaderboard;
  if (isOpen('leagueModal')) return closeLeague;
  if (isOpen('modeModal')) return closeModeInfo;
  if (isOpen('tutorialOverlay')) return closeHelp;
  if (!state || state.isDemo) return null;
  return state.gameOver || state.cardOffer ? returnToMenu : togglePause; // togglePause закриває й магазин
}

function syncBackGuard() {
  if (backPopping) return;
  const needed = Boolean(getBackAction()), onGuard = getBackEntry() === 'guard';
  try {
    if (needed && !onGuard) {
      history.replaceState({ lift: 'base' }, '');
      history.pushState({ lift: 'guard' }, '');
    } else if (!needed && onGuard) {
      backPopping = true;
      history.back();
    }
  } catch { backPopping = false; }
}

window.addEventListener('popstate', () => {
  const entry = getBackEntry();
  if (!entry) return; // гравець відкрив нове посилання, його прочитає hashchange
  if (window.location.href !== pageUrl) setPageUrl(pageUrl);
  const isPlayerBack = entry === 'base' && !backPopping;
  backPopping = false;
  if (isPlayerBack) {
    const action = getBackAction();
    if (!action) { history.back(); return; } // після перезавантаження сторінки в меню лишався зайвий запис
    action();
  }
  syncBackGuard();
});

window.addEventListener('hashchange', () => {
  if (getBackEntry()) return; // це «Назад» між нашими записами
  pageUrl = window.location.href;
  if (!state || state.isDemo) applyIncomingHash();
});

// Усі вікна відкривають і закривають дотиком або клавішею, тож історію звіряємо після них
for (const type of ['click', 'keydown']) document.addEventListener(type, () => setTimeout(syncBackGuard), true);

// Дзвінок чи інший застосунок: гра чекає на паузі, а не біжить одразу після повернення
function pauseIfHidden() {
  if (document.hidden && state && !state.isDemo && !state.gameOver && !state.paused && !state.cardOffer) togglePause(false);
}
document.addEventListener('visibilitychange', pauseIfHidden);
