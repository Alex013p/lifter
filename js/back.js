// =========================================================================
// 11c. BACK BUTTON & AUTO PAUSE
// =========================================================================
// Кнопка (або жест) «Назад» закриває те, що відкрите: вікно, магазин, звіт. Під час гри вона ставить паузу.
// Браузер каже нам про «Назад», лише коли в історії є наші записи, тому доки є що закривати, над записом
// сторінки (глибина 0) лежать ще BACK_DEPTH запасних. У меню без вікон їх знято, і «Назад» виходить із гри.
// Запасні додаємо лише після дотику. Записи, додані без дотику, Chrome пропускає, і другий «Назад» поспіль закрив би гру:
// https://chromium.googlesource.com/chromium/src/+/main/docs/history_manipulation_intervention.md
const BACK_DEPTH = 3;
let backPopping = false; // запасні записи знімаємо ми самі, це не гравець натиснув «Назад»
let backLeaving = false; // гравець виходить із меню, але під ним ще лежать запасні
let backDepth = getBackDepth() || 0;
let pageUrl = window.location.href; // адреса, яка має лишитися після «Назад»: у нижніх записах може бути давніша

function getBackDepth() { return history.state ? history.state.backDepth : undefined; }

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
  if (isOpen('trailerModal')) return closeTrailer;
  if (isOpen('modeModal')) return closeModeInfo;
  if (isOpen('tutorialOverlay')) return closeHelp;
  if (isOpen('firedScene')) return closeFired;
  if (!state || state.isDemo) return null;
  return state.gameOver || state.cardOffer ? returnToMenu : togglePause; // togglePause закриває й магазин
}

function popBackEntries() {
  if (!backDepth) return;
  backPopping = true;
  history.go(-backDepth);
}

function syncBackEntries() {
  if (backPopping) return;
  if (!getBackAction()) { popBackEntries(); return; }
  try {
    if (!backDepth) history.replaceState({ backDepth: 0 }, '');
    while (backDepth < BACK_DEPTH) { history.pushState({ backDepth: backDepth + 1 }, ''); backDepth++; }
  } catch {}
}

window.addEventListener('popstate', () => {
  const depth = getBackDepth(), wasPopping = backPopping, isPlayerBack = !wasPopping && depth < backDepth;
  backDepth = depth || 0;
  backPopping = false;
  if (depth === undefined) return; // гравець відкрив нове посилання, його прочитає hashchange
  if (window.location.href !== pageUrl) setPageUrl(pageUrl);
  if (backLeaving) { backLeaving = false; history.back(); return; }
  const action = getBackAction();
  if (isPlayerBack && action) action();
  else if (isPlayerBack) { // після перезавантаження сторінки в меню лишалися запасні
    if (depth) backLeaving = true; else history.back();
  }
  // Доки ми знімали запас, гравець міг відкрити нове вікно, тоді запас потрібен знову
  if (wasPopping || !getBackAction()) syncBackEntries();
});

window.addEventListener('hashchange', () => {
  if (getBackDepth() !== undefined) return; // це «Назад» між нашими записами
  pageUrl = window.location.href;
  if (!state || state.isDemo) applyIncomingHash();
});

// Усі вікна відкривають і закривають дотиком або клавішею, тож історію звіряємо після них. Перетягування кабіни дає лише pointerup
for (const type of ['click', 'pointerup', 'keydown']) document.addEventListener(type, () => setTimeout(syncBackEntries), true);

// Дзвінок чи інший застосунок: гра чекає на паузі, а не біжить одразу після повернення
function pauseIfHidden() {
  if (document.hidden && state && !state.isDemo && !state.gameOver && !state.paused && !state.cardOffer) togglePause(false);
}
document.addEventListener('visibilitychange', pauseIfHidden);
