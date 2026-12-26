// =========================================================================
// 11b-1. ТРЕЙЛЕР: КАРТКА НА ПЕРШОМУ ЕКРАНІ Й ВІКНО З ВІДЕО
// =========================================================================
// Картка висить під панеллю нікнейма, на ній лише один кадр. Саме відео телефон просить тільки після дотику, тому запуску гри воно не сповільнює.
// Який файл показати - TRAILER у js/config.js
const trailerVideo = document.getElementById('trailerVideo');

function showTrailerCard() {
  const { poster, seconds, version } = TRAILER;
  document.getElementById('trailerPoster').style.backgroundImage = `url('${poster}?v=${version}')`;
  document.getElementById('trailerTime').textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function isTrailerOpen() { return !document.getElementById('trailerModal').classList.contains('hidden'); }

// Напис стає на місце відео, тому вміщується й на телефоні боком
function showTrailerError(on) {
  document.getElementById('trailerError').classList.toggle('hidden', !on);
  trailerVideo.classList.toggle('hidden', on);
}

// Відео стартує просто в обробнику дотику: інакше iPhone не дозволить звук
function openTrailer() {
  if (isTrailerOpen()) return;
  showTrailerError(false);
  document.getElementById('trailerModal').classList.remove('hidden');
  windowTapAt = performance.now(); // другий дотик подвійного не має одразу закрити вікно
  trailerVideo.src = `${TRAILER.video}?v=${TRAILER.version}`;
  trailerVideo.muted = sfx.muted; // хто грає без звуку, тому й трейлер не заговорить уголос
  trailerVideo.play().catch(() => {}); // не дозволив телефон - у відео є своя кнопка
  trailerVideo.focus({ preventScroll: true }); // пробіл ставить на паузу відео, а не тисне картку під вікном
}

function closeTrailer() {
  if (!isTrailerOpen()) return;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else if (trailerVideo.webkitDisplayingFullscreen) trailerVideo.webkitExitFullscreen();
  document.getElementById('trailerModal').classList.add('hidden');
  trailerVideo.pause();
  trailerVideo.removeAttribute('src'); trailerVideo.load(); // решту файла вже не качаємо
  ignoreTaps('startModal'); // другий дотик подвійного по ✕ влучив би в кнопку під вікном
}

// Додивився - перед ним знову панель нікнейма
trailerVideo.addEventListener('ended', closeTrailer);
trailerVideo.addEventListener('error', () => {
  if (isTrailerOpen() && trailerVideo.hasAttribute('src')) showTrailerError(true);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) trailerVideo.pause(); });
