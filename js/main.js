// =========================================================================
// 12. UI EVENT LISTENERS & MAIN ANIMATION LOOP
// =========================================================================
// Спринт буває звичайний ('shift') і хардкор ('hardcore')
function startSprint(mode = 'shift') {
  const challenge = incomingChallenge && incomingChallenge.mode === mode ? incomingChallenge : null;
  startGame(mode, challenge ? { seed: challenge.seed, duel: challenge.duel } : {});
}
function startCareer() {
  const { careerSlot, challenge, save } = getCareerStartPlan();
  startGame('career', {
    seed: challenge ? challenge.seed : null,
    duel: (challenge && challenge.duel) || (save && save.duel) || null,
    save, careerSlot
  });
}
document.getElementById('btnStartShift').addEventListener('click', () => { sfx.init(); sfx.click(); openModeInfo('shift'); });
document.getElementById('btnStartCareer').addEventListener('click', () => { sfx.init(); sfx.click(); openModeInfo('career'); });
document.getElementById('btnStartDaily').addEventListener('click', () => {
  sfx.init(); sfx.click();
  ({ daily: startDailyShift, shift: startSprint, hardcore: () => startSprint('hardcore'), career: startCareer, league: startLeagueInvite })[getMainStart()]();
});
setInterval(() => { if (state.isDemo) { menuLedStep++; showMenuLed(); } }, 3500);
// Гру могли лишити відкритою до наступного дня
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshDailyCard(); refreshLeague(); } });
setInterval(() => { refreshDailyCard(); refreshLeague(); }, 60000);
// У згорнутій грі кадри не йдуть, тому двигуни й музику треба спинити окремо
document.addEventListener('visibilitychange', () => { updateMotorSounds(); music.update(); });

document.getElementById('btnResetCareerSave').addEventListener('click', () => {
  sfx.init(); sfx.click();
  if (!confirmCareerReset()) return;
  const { careerSlot, challenge } = getCareerStartPlan();
  clearCareerSave(careerSlot);
  refreshMenu();
  closeModeInfo(); // вікно без цієї кнопки нижче, і «Їдемо» опинилася б просто під пальцем
  for (const id of ['startModal', 'gameOverModal']) ignoreTaps(id); // під вікном меню або звіт, якщо кар'єру відкрили з альбому
  showToast(challenge ? 'Прогрес у виклику скинуто' : "Прогрес кар'єри скинуто");
});

document.getElementById('btnModeClose').addEventListener('click', () => { if (takeWindowTap()) closeModeInfo(); });
document.getElementById('btnModeGo').addEventListener('click', () => {
  if (!takeWindowTap()) return;
  const mode = shownMode;
  closeModeInfo();
  if (mode === 'career') startCareer(); else startSprint(mode);
});
for (const btn of document.querySelectorAll('#modeKinds button')) btn.addEventListener('click', () => pickSprintKind(btn.dataset.kind));

document.getElementById('btnClearSeed').addEventListener('click', () => {
  sfx.click();
  setIncomingChallenge(null);
  clearUrlHash();
});

document.getElementById('btnShop').addEventListener('click', () => {
  sfx.init(); sfx.click();
  openShop('upgrades', selectedShaftIdx);
});
document.getElementById('btnCloseShop').addEventListener('click', () => { sfx.click(); closeShop(); });
document.getElementById('shopTabLifts').addEventListener('click', () => { sfx.click(); showShopTab('lifts'); });
document.getElementById('shopTabUpgrades').addEventListener('click', () => { sfx.click(); showShopTab('upgrades'); });

document.getElementById('btnMute').addEventListener('click', () => {
  sfx.init();
  cycleSound();
  updateMuteUI();
  if (!sfx.muted) sfx.click();
});

// На кнопці в меню лише значок, тому стан ще й пишемо словами
document.getElementById('btnMenuSound').addEventListener('click', () => {
  sfx.init();
  cycleSound();
  updateMuteUI();
  showToast(getSoundLabel());
  if (!sfx.muted) sfx.click();
});
// Браузер не дає звуку до першого дотику, тож мелодія меню вмикається від будь-якого, навіть повз кнопки
for (const type of ['pointerup', 'touchend', 'keydown']) document.addEventListener(type, () => { if (isMenuLive() && !sfx.muted && !music.off) sfx.init(); }, true);

document.getElementById('btnPause').addEventListener('click', () => togglePause());
document.getElementById('btnResume').addEventListener('click', () => togglePause());
document.getElementById('btnRestartFromPause').addEventListener('click', () => {
  sfx.click();
  if (state && confirmRestart()) startGame(state.mode, { seed: state.seed, duel: state.duel, careerSlot: state.careerSlot });
});
document.getElementById('btnMenuFromPause').addEventListener('click', () => { sfx.click(); returnToMenu(); });

document.getElementById('btnStartLb').addEventListener('click', () => { sfx.init(); sfx.click(); openLeaderboard('shift', 'global'); });
document.getElementById('btnEndLb').addEventListener('click', () => {
  sfx.click();
  if (state && state.dailyDay && loadLeague()) openLeague();
  else openLeaderboard(state ? state.mode : 'shift', state && state.dailyDay ? 'seed' : 'global');
});
document.getElementById('btnStartLeague').addEventListener('click', () => { sfx.init(); sfx.click(); openLeague(); });
document.getElementById('btnCloseLeague').addEventListener('click', () => { if (takeWindowTap()) closeLeague(); });
document.getElementById('btnLeagueShare').addEventListener('click', () => { if (takeWindowTap()) shareLeague(); });
document.getElementById('btnLeaguePlay').addEventListener('click', () => { if (takeWindowTap()) { closeLeague(); startDailyShift(); } });
document.getElementById('btnLeagueLeave').addEventListener('click', () => { if (takeWindowTap()) leaveLeague(); });
document.getElementById('btnLeagueCreate').addEventListener('click', () => { if (takeWindowTap()) createLeague(); });
document.getElementById('btnLeagueDecline').addEventListener('click', () => { sfx.click(); setLeagueInvite(null); clearUrlHash(); refreshMenu(); });
document.getElementById('btnTrailer').addEventListener('click', openTrailer);
document.getElementById('btnCloseTrailer').addEventListener('click', () => { if (takeWindowTap()) closeTrailer(); });
document.getElementById('btnStartAlbum').addEventListener('click', () => { if (takeWindowTap()) openAlbum(); });
document.getElementById('btnEveningAlbum').addEventListener('click', () => { if (!isCardTapEarly() && takeWindowTap()) openAlbum(); });
document.getElementById('btnEndAlbum').addEventListener('click', () => { sfx.click(); openAlbum(); });
document.getElementById('btnCloseAlbum').addEventListener('click', () => { if (takeWindowTap()) closeAlbum(); });
document.getElementById('residentView').addEventListener('click', () => { if (takeWindowTap()) closeResident(); });
document.getElementById('btnAlbumCareer').addEventListener('click', () => {
  if (!takeWindowTap()) return;
  closeAlbum();
  if (!isEveningOpen()) openModeInfo('career');
});
document.getElementById('btnCloseLeaderboard').addEventListener('click', () => { sfx.click(); closeLeaderboard(); });
for (const [id, mode] of Object.entries({ lbTabShift: 'shift', lbTabHardcore: 'hardcore', lbTabCareer: 'career' })) {
  document.getElementById(id).addEventListener('click', () => { sfx.click(); currentLbTab = mode; updateLbTabStyles(); renderLeaderboardModal(); });
}
document.getElementById('lbScopeGlobal').addEventListener('click', () => { sfx.click(); currentLbScope = 'global'; updateLbTabStyles(); renderLeaderboardModal(); });
document.getElementById('lbScopeSeed').addEventListener('click', () => { sfx.click(); currentLbScope = 'seed'; updateLbTabStyles(); renderLeaderboardModal(); });
// Запрошення в гру без коду зміни: тих самих пасажирів друг отримує з кнопки «Поділитися з друзями» у звіті
document.getElementById('btnInviteFriend').addEventListener('click', () => {
  sfx.click();
  shareText(`Година пік: ліфтер. Спробуй обігнати мене в таблиці лідерів!\n${getShareUrl('')}`, 'Запрошення скопійовано! Надішли його другу.');
});

document.getElementById('btnFiredNext').addEventListener('click', () => { sfx.click(); closeFired(); });
document.getElementById('btnShareChallenge').addEventListener('click', () => { sfx.click(); shareChallenge(); });
document.getElementById('btnReplaySameSeed').addEventListener('click', () => {
  sfx.click();
  if (state) startGame(state.mode, { seed: state.seed, duel: state.duel, careerSlot: state.careerSlot });
});
document.getElementById('btnPlayNewSeed').addEventListener('click', () => {
  sfx.click();
  // Після виклику друга «Нова зміна» повертає до власної кар'єри, а не починає її заново
  if (state) startGame(state.mode, { save: state.mode === 'career' ? loadCareerSave('main') : null });
});
document.getElementById('btnEndMenu').addEventListener('click', () => { sfx.click(); returnToMenu(); });

window.addEventListener('resize', resizeCanvas);
// Поле змінює висоту й без події resize, наприклад коли змінюється висота панелей над ним. Без нового розрахунку
// дотик потрапляє на сусідній поверх. Зміна розміру стирає canvas, тому одразу малюємо його знову.
new ResizeObserver(() => { resizeCanvas(); if (state) render(); }).observe(wrapper);

function loop(ts) {
  if (!lastTime) lastTime = ts;
  const dt = Math.min(0.05, Math.max(0, (ts - lastTime) / 1000));
  lastTime = ts;

  if (!lessonHoldsTime()) updateGame(dt);
  else if (!state.paused) { updateEffects(dt); updateHUD(); } // урок тримає час, а куплена шахта все одно розсувається разом із кнопками
  updateMotorSounds();
  music.update();
  updateFinale();
  updateCoach(dt);
  if (isFrameNeeded(ts)) { render(); drawCoachTarget(ctx); }
  updateAndRenderFlyingCoins(dt);
  renderShopPreviews(ts / 1000);

  requestAnimationFrame(loop);
}

document.getElementById('nickAsk').addEventListener('submit', e => { e.preventDefault(); sfx.init(); answerNickname(); });
document.getElementById('nickAskInput').addEventListener('input', e => { sfx.init(); if (readNickname(e.target)) showNicknameError(false); });
// Поле на пульті міняє нікнейм. Записуємо його, щойно гравець вийшов із поля, а стерте повертаємо.
// Меню не перемальовуємо: подія приходить посеред дотику до кнопки, і він загубився б
document.getElementById('nicknameInput').addEventListener('change', () => { if (takeNickname()) showMenuLed(); });
document.getElementById('nicknameInput').addEventListener('focus', e => e.target.parentElement.classList.remove('nick-missing'));
document.getElementById('nicknameInput').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) e.target.blur(); }); // «Готово» ховає клавіатуру

// Boot
NickService.load(); // до першої зміни нікнейма: наявний належить гравцеві
LeaderboardService.claimReadyRecords(playerNickname); // хто змінив нікнейм ще у старій версії
document.getElementById('nicknameInput').value = isReadyNickname(playerNickname) ? '' : playerNickname;
updateMuteUI();
showTrailerCard();
loadLook();
resizeCanvas();
document.getElementById('gameVersion').textContent = `Версія ${GAME_VERSION.replace(/\.0$/, '')}`;
applyIncomingHash(true);

state = createState('shift', { isDemo: true });
spawnOpeningPassengers(2);
updateInfoStrip();
requestAnimationFrame(loop);
askNicknameAgain();
NickService.confirm();
document.body.classList.remove('is-loading'); // останній файл виконано: кнопки меню вже працюють
