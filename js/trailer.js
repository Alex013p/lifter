// =========================================================================
// 11b-1. ТРЕЙЛЕР: КАРТКА В МЕНЮ Й ВІКНО З ВІДЕО
// =========================================================================
// У меню вантажиться лише один кадр. Саме відео телефон просить тільки після дотику, тому запуску гри воно не сповільнює.
// Який файл показати - TRAILER у js/config.js
const trailerVideo = document.getElementById('trailerVideo');

function showTrailerCard() {
  const { poster, seconds, version } = TRAILER;
  document.getElementById('trailerPoster').style.backgroundImage = `url('${poster}?v=${version}')`;
  document.getElementById('trailerTime').textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function isTrailerOpen() { return !document.getElementById('trailerModal').classList.contains('hidden'); }

// Відео стартує просто в обробнику дотику: інакше iPhone не дозволить звук
function openTrailer() {
  document.getElementById('trailerError').classList.add('hidden');
  document.getElementById('trailerModal').classList.remove('hidden');
  windowTapAt = performance.now(); // другий дотик подвійного не має одразу закрити вікно
  trailerVideo.src = `${TRAILER.video}?v=${TRAILER.version}`;
  trailerVideo.muted = sfx.muted; // хто грає без звуку, тому й трейлер не заговорить уголос
  trailerVideo.play().catch(() => {}); // не дозволив телефон - у відео є своя кнопка
}

function closeTrailer() {
  if (!isTrailerOpen()) return;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else if (trailerVideo.webkitDisplayingFullscreen) trailerVideo.webkitExitFullscreen();
  document.getElementById('trailerModal').classList.add('hidden');
  trailerVideo.pause();
  trailerVideo.removeAttribute('src'); trailerVideo.load(); // решту файла вже не качаємо
  ignoreTaps('startModal'); // другий дотик подвійного по ✕ влучив би в кнопку меню під вікном
}

// Додивився - перед ним знову меню з кнопками гри
trailerVideo.addEventListener('ended', closeTrailer);
trailerVideo.addEventListener('error', () => {
  if (isTrailerOpen() && trailerVideo.hasAttribute('src')) document.getElementById('trailerError').classList.remove('hidden');
});
document.addEventListener('visibilitychange', () => { if (document.hidden) trailerVideo.pause(); });
