// =========================================================================
// 10. 4-STEP INTERACTIVE MINI-TUTORIAL
// =========================================================================
function startTutorial() {
  if (!state || state.isDemo || state.gameOver) return;
  tutActive = true;
  tutStep = 0;
  state.paused = true;
  renderTutorialStep();
  document.getElementById('tutorialOverlay').classList.remove('hidden');
}

function renderTutorialStep() {
  const s = TUTORIAL_STEPS[tutStep];
  document.getElementById('tutIcon').innerHTML = SVG_ICONS[s.iconKey] || '';
  document.getElementById('tutStepLabel').textContent = `КРОК ${tutStep + 1} / ${TUTORIAL_STEPS.length}`;
  document.getElementById('tutTitle').textContent = s.title;
  document.getElementById('tutDesc').textContent = s.desc;
  document.getElementById('btnTutNext').textContent = s.btn;

  document.getElementById('tutDots').innerHTML = TUTORIAL_STEPS.map((_, i) =>
    `<span class="h-2 rounded-full transition-all ${i === tutStep ? 'w-6 bg-sky-400' : 'w-2 bg-slate-700'}"></span>`
  ).join('');

  document.getElementById('btnShop').classList.toggle('tut-highlight', s.highlightShop);
}

function closeTutorial() {
  tutActive = false;
  lsSet(LS_TUT, '1');
  document.getElementById('tutorialOverlay').classList.add('hidden');
  document.getElementById('btnShop').classList.remove('tut-highlight');
  if (state && !state.gameOver && !state.cardOffer && document.getElementById('shopModal').classList.contains('hidden') && document.getElementById('pauseOverlay').classList.contains('hidden')) {
    state.paused = false;
  }
}

document.getElementById('btnTutNext').addEventListener('click', () => {
  sfx.click();
  if (tutStep < TUTORIAL_STEPS.length - 1) { tutStep++; renderTutorialStep(); }
  else closeTutorial();
});
document.getElementById('btnTutSkip').addEventListener('click', () => { sfx.click(); closeTutorial(); });
document.getElementById('btnHelp').addEventListener('click', () => { sfx.click(); startTutorial(); });
