// =========================================================================
// 11a. «ЗВІЛЬНЕНО»: СЦЕНА ПІСЛЯ ПРОГРАНОЇ КАР'ЄРИ
// =========================================================================
// Останнє серце втрачено: згори падає наказ, по ньому на весь екран б'є червоний штамп, а кнопка веде до звіту.
// Лише для кар'єри: спринт і хардкор закінчуються щоразу, і там сцена швидко набридла б. Тексти - FIRED_NOTES у js/config.js.
// Що й куди рухається, описано в css/panel.css, тут лише час, мілісекунди від останньої втрати
const FIRED_STAMP_MS = 1350; // наказ уже впав, і його встигли впізнати
const FIRED_HIT_MS = 130;    // скільки штамп летить до паперу
const FIRED_KEY_MS = 500;    // кнопка з'являється після удару
let firedTimer = 0;
let firedNext = null; // що відкрити після сцени

function isFired() { return state.mode === 'career' && !state.won && state.hearts <= 0; }
function isFiredShown() { return !document.getElementById('firedScene').classList.contains('hidden'); }

// Відбиток нерівний: фарба подекуди не дістала до паперу. Візерунок завжди той самий
function renderStamp() {
  const rnd = createMulberry32('fired-stamp'), num = (from, to) => (from + rnd() * (to - from)).toFixed(1);
  const dots = (count, big) => Array.from({ length: count }, () => `<circle cx="${num(0, 360)}" cy="${num(0, 150)}" r="${num(0.5, big)}"/>`).join('');
  const scratches = Array.from({ length: 7 }, () => { const x = +num(0, 330), y = +num(5, 145); return `<path d="M${x} ${y}l${num(14, 46)} ${num(-7, 7)}" stroke-width="${num(0.4, 1)}"/>`; }).join('');
  return `
    <svg class="fired-stamp" viewBox="0 0 360 150" role="img" aria-label="Штамп: звільнено">
      <mask id="firedInk"><rect width="360" height="150" fill="#fff"/><g fill="#000" stroke="#000" stroke-linecap="round">${dots(110, 1.7)}${dots(7, 2.8)}${scratches}</g></mask>
      <g mask="url(#firedInk)" fill="none" stroke="currentColor">
        <rect x="6" y="6" width="348" height="138" rx="16" stroke-width="9"/>
        <rect x="18" y="18" width="324" height="114" rx="8" stroke-width="3"/>
        <text x="180" y="87" text-anchor="middle" textLength="296" lengthAdjust="spacingAndGlyphs" font-size="58" font-weight="800" fill="currentColor" stroke="none">Звільнено</text>
        <text x="180" y="117" text-anchor="middle" font-size="17" font-weight="700" fill="currentColor" stroke="none">ОСББ, відділ кадрів</text>
      </g>
    </svg>`;
}

// next відкриває звіт, коли гравець піде далі
function showFired(next) {
  const { seed, score, day, lastLost, maxHearts, careerSlot } = state, scene = document.getElementById('firedScene');
  const post = getPost(getWeeksDone(day)), note = FIRED_NOTES[hashSeedStr(`${seed}-${score}`) % FIRED_NOTES.length];
  document.getElementById('firedSheet').innerHTML = `
    <div class="fired-head"><h2>Наказ</h2><span>${formatCareerDay(day)}</span></div>
    <p class="fired-order">Звільнити з посади ${post.of}:<b>${escapeHtml(playerNickname)}</b></p>
    <div class="fired-mark">${renderStamp()}</div>
    <div class="fired-why">
      <div class="fired-hearts" aria-hidden="true">${SVG_ICONS.heartEmpty.repeat(maxHearts)}</div>
      <b>Усі серця втрачено. <br>${careerSlot === 'main' ? "Кар'єру" : 'Виклик'} закінчено.</b>
      <span>Останнє серце: ${describePassenger(lastLost)}</span>
    </div>
    <div class="fired-sign">
      <span class="week-pic"><img src="img/look/osbbhead-photo.webp?v=${LOOK_VERSION}" alt="" draggable="false"></span>
      <div><p>«${note}»</p><span>Лариса Петрівна, голова ОСББ</span></div>
    </div>`;
  firedNext = next;
  scene.classList.remove('is-stamped', 'is-hit', 'is-ready');
  scene.classList.remove('hidden');
  const steps = [
    [FIRED_STAMP_MS, () => scene.classList.add('is-stamped')],
    [FIRED_HIT_MS, () => { scene.classList.add('is-hit'); sfx.fired(); }],
    // Хто ще тисне на ліфти, той не має проскочити сцену: свіжа кнопка мить не приймає дотиків
    [FIRED_KEY_MS, () => { scene.classList.add('is-ready'); ignoreTaps('firedScene'); }]
  ];
  clearTimeout(firedTimer);
  if (reducedMotion.matches) { steps.forEach(([, step]) => step()); return; }
  const run = i => { if (steps[i]) firedTimer = setTimeout(() => { steps[i][1](); run(i + 1); }, steps[i][0]); };
  run(0);
}

function hideFired() {
  clearTimeout(firedTimer);
  firedNext = null;
  document.getElementById('firedScene').classList.add('hidden');
}

// Кнопка сцени або «Назад» на телефоні
function closeFired() {
  const next = firedNext;
  hideFired();
  if (next) next();
}
