// =========================================================================
// 11b. MODE INFO: WHAT THE MODE IS, THEN «ЇДЕМО»
// =========================================================================
// Дотик до «Спринту» чи «Кар'єри» в меню лише пояснює режим. Гру починає тільки «Їдемо» в цьому вікні.
// Тексти - MODE_INFO у js/config.js
let shownMode = null; // режим, який пояснює відкрите вікно: ключ з MODE_INFO

function openModeInfo(mode) {
  if (!takeNickname()) return; // про нікнейм нагадує меню, тому вікно його не закриває
  shownMode = mode;
  if (mode === 'career') loadCareerLook(); // доки гравець читає, картинки встигнуть завантажитися
  renderModeInfo();
  windowTapAt = performance.now(); // другий дотик подвійного не має одразу почати гру
  document.getElementById('modeModal').classList.remove('hidden');
}

function closeModeInfo() {
  shownMode = null;
  document.getElementById('modeModal').classList.add('hidden');
}

function renderModeInfo() {
  const save = shownMode === 'career' ? getCareerStartPlan().save : null;
  document.getElementById('modeTitle').textContent = MODE_INFO[shownMode].title;
  document.getElementById('modeLines').innerHTML = MODE_INFO[shownMode].lines.map(line => `<li>${line}</li>`).join('');
  document.getElementById('modeLed').textContent = getModeLed(save);
  document.getElementById('btnModeGo').textContent = save ? `Їдемо, день ${save.day}` : 'Їдемо';
  resetCareerAsk(!save);
}

// Що гравець уже має в цьому режимі або що кинув виклик друг
function getModeLed(save) {
  if (incomingChallenge && incomingChallenge.mode === shownMode) {
    const { duel } = incomingChallenge, goal = duel ? `Виклик: побий ${duel.score}` : 'Виклик друга';
    return save ? `${goal}, день ${save.day}` : goal;
  }
  if (shownMode === 'career') return save ? `День ${save.day}, ${save.coins} ₴, ${save.hearts} ♥` : 'Починаєш із дня 1';
  const best = getOwnBest(shownMode, playerNickname);
  return best ? `Твій рекорд ${best}` : 'Рекорду ще немає';
}
