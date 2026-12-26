// =========================================================================
// 11b. MODE INFO: WHAT THE MODE IS, THEN «ЇДЕМО»
// =========================================================================
// Дотик до «Спринту» чи «Кар'єри» в меню лише пояснює режим. Гру починає тільки «Їдемо» в цьому вікні.
// Тексти - MODE_INFO у js/config.js
let shownMode = null; // режим, який пояснює відкрите вікно: ключ з MODE_INFO
let sprintKind = 'shift'; // спринт буває звичайний і хардкор: що гравець вибрав востаннє

// Режим виклику вже вибрав друг, а новачкові досить одного спринту
function getSprintChallenge() { return incomingChallenge && incomingChallenge.mode !== 'career' ? incomingChallenge.mode : null; }
function canPickSprintKind() { return !getSprintChallenge() && !isNewcomer(); }

function openModeInfo(mode) {
  if (!takeNickname()) return; // про нікнейм нагадує меню, тому вікно його не закриває
  shownMode = mode === 'career' ? mode : getSprintChallenge() || (canPickSprintKind() ? sprintKind : 'shift');
  if (mode === 'career') loadCareerLook(); // доки гравець читає, картинки встигнуть завантажитися
  renderModeInfo();
  windowTapAt = performance.now(); // другий дотик подвійного не має одразу почати гру
  document.getElementById('modeModal').classList.remove('hidden');
}

function closeModeInfo() {
  shownMode = null;
  document.getElementById('modeModal').classList.add('hidden');
}

function pickSprintKind(kind) {
  if (isWindowFresh()) return; // на телефоні боком вкладки лежать просто під «Спринтом» із меню
  sfx.click();
  sprintKind = shownMode = kind;
  renderModeInfo();
}

function renderModeInfo() {
  const save = shownMode === 'career' ? getCareerStartPlan().save : null, withKinds = shownMode !== 'career' && canPickSprintKind();
  document.getElementById('modeTitle').textContent = MODE_INFO[withKinds ? 'shift' : shownMode].title;
  document.getElementById('modeKinds').classList.toggle('hidden', !withKinds);
  for (const btn of document.querySelectorAll('#modeKinds button')) {
    btn.classList.toggle('is-on', btn.dataset.kind === shownMode);
    btn.setAttribute('aria-pressed', String(btn.dataset.kind === shownMode));
  }
  document.getElementById('modeLines').innerHTML = (withKinds ? ['shift', 'hardcore'] : [shownMode]).map(mode =>
    `<ul class="${mode === shownMode ? 'is-on' : ''}">${MODE_INFO[mode].lines.map(line => `<li>${line}</li>`).join('')}</ul>`).join('');
  document.getElementById('modeLines').classList.toggle('hidden', Boolean(save && save.day > 1)); // хто пройшов перший день, той правила вже знає
  document.getElementById('modeLed').textContent = getModeLed(save);
  document.getElementById('btnModeGo').textContent = save ? 'Продовжити' : 'Їдемо';
  renderBook();
  document.getElementById('btnStartAlbum').classList.toggle('hidden', shownMode !== 'career');
  if (shownMode === 'career') refreshAlbumButton();
  resetCareerAsk(!save);
}

// Що гравець уже має в цьому режимі або що кинув виклик друг
function getModeLed(save) {
  if (incomingChallenge && incomingChallenge.mode === shownMode) {
    const { duel } = incomingChallenge, goal = duel ? `Виклик: побий ${getDuelGoal(duel)}` : 'Виклик друга';
    return save ? `${goal}, тиждень ${getCareerWeek(save.day)}` : goal;
  }
  if (shownMode === 'career') return save ? `${formatCareerDay(save.day)}, ${formatNum(save.coins)} ₴, ${save.hearts} ♥` : 'Починаєш із першого тижня';
  const record = getOwnRecord(shownMode, playerNickname);
  if (!record) return isNewcomer() ? '' : 'Рекорду ще немає';
  return `Твій рекорд ${shownMode === 'hardcore' ? `${record.bestLift} і ` : ''}${formatNum(record.score)}`; // у хардкорі на місці ліфта лежить час
}
