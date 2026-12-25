// =========================================================================
// 10b. КАРТИНКА «ПРОТОКОЛ ЗМІНИ» ДЛЯ ЗВІТУ Й КНОПКИ «ПОДІЛИТИСЯ»
// =========================================================================
// Аркуш малюється один раз без рахунку, сітки й печатки, а вони з'являються поверх нього, доки гравець дивиться.
// Файл для друзів готуємо одразу після зміни: iPhone відкриває «Поділитися» лише просто під час дотику.
const PROTOCOL_W = 1080, PROTOCOL_H = 1350;
const PROTOCOL_INK = '#1d1f24', PROTOCOL_SOFT = '#5d5a50', PROTOCOL_RED = '#c0271d', PROTOCOL_PAPER = '#fdf6e3';
const PROTOCOL_CELLS = ['#2f9e62', '#f0a92e', '#d3352b']; // спокійно, хтось нервував, хтось пішов
const PROTOCOL_CELL_EMPTY = '#e9dfc6'; // до цього часу зміна не дійшла
const PROTOCOL_ANIM_MS = 1100, PROTOCOL_STAMP_MS = 260;

// Рядки сітки: { label, cells }, у клітинці рівень 0-2 або null, якщо зміна до неї не дійшла
function getTrackGrid() {
  const isCareer = state.mode === 'career', { fromDay, marks } = state.track;
  const firstDay = isCareer ? Math.max(fromDay, state.day - TRACK_ROWS + 1) : 1;
  const last = Math.min(getTrackCell(), isCareer ? Infinity : TRACK_ROWS * TRACK_COLS - 1);
  return Array.from({ length: TRACK_ROWS }, (_, row) => {
    const start = (isCareer ? firstDay - 1 + row : row) * TRACK_COLS;
    return {
      label: isCareer ? `День ${firstDay + row}` : '',
      cells: Array.from({ length: TRACK_COLS }, (_, col) => (start + col > last ? null : marks[start + col] || 0))
    };
  });
}

// Та сама гра завжди отримує ту саму репліку
function pickProtocolQuote({ seed, score, delivered, lost }) {
  const group = lost === 0 && delivered > 0 ? 'clean' : lost * 8 >= delivered ? 'many' : 'few';
  const list = PROTOCOL_QUOTES[group], quote = list[hashSeedStr(`${seed}-${score}`) % list.length];
  return { ...quote, frame: { clean: 0, few: 1, many: 2 }[group], who: `${ARCHETYPES[quote.arch].label}, ${RESIDENTS.find(r => r.arch === quote.arch).floor}-й поверх` };
}

function getProtocolMode(s) {
  return s.dailyDay ? 'Зміна дня' : s.mode === 'career' ? `Кар'єра, день ${s.day}` : 'Спринт';
}

function setProtocolFont(c, weight, size, family, maxWidth = 0, text = '') {
  c.font = `${weight} ${size}px ${family}, sans-serif`;
  const width = maxWidth && c.measureText(text).width;
  if (width > maxWidth) c.font = `${weight} ${Math.floor(size * maxWidth / width)}px ${family}, sans-serif`;
}

// Режим і нікнейм одним рядком. Задовгий нікнейм обрізаємо, щоб рядок лишався читабельним
function fitProtocolSub(c, mode, nick) {
  const letters = Array.from(nick), maxWidth = 590;
  let text = `${mode} • ${nick}`;
  for (let size = 34; size >= 30; size -= 2) {
    setProtocolFont(c, 700, size, 'Manrope');
    if (c.measureText(text).width <= maxWidth) return text;
  }
  while (letters.length > 1 && c.measureText(text).width > maxWidth) { letters.pop(); text = `${mode} • ${letters.join('')}…`; }
  return text;
}

function wrapProtocolText(c, text, maxWidth) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const next = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
    if (c.measureText(next).width > maxWidth) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  return lines;
}

// Аркуш трохи похилений. Усе на ньому малюємо в його власних координатах: 0,0 - верхній лівий кут тексту
const SHEET = { x: 72, y: 58, w: 936, h: 1182, pad: 64, tilt: -0.016 };
const SHEET_TEXT_W = SHEET.w - SHEET.pad * 2;
const GRID = { y: 392, h: 62, gap: 13 };

function enterSheet(c) {
  c.translate(PROTOCOL_W / 2, PROTOCOL_H / 2); c.rotate(SHEET.tilt);
  c.translate(SHEET.x + SHEET.pad - PROTOCOL_W / 2, SHEET.y + SHEET.pad - PROTOCOL_H / 2);
  c.textAlign = 'left'; c.textBaseline = 'alphabetic';
}

function paintSheet(c, s) {
  c.fillStyle = linGrad(c, 0, 0, 0, PROTOCOL_H, '#33414f', '#222c37'); c.fillRect(0, 0, PROTOCOL_W, PROTOCOL_H);
  c.save();
  enterSheet(c);
  const left = -SHEET.pad, top = -SHEET.pad;
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.45)'; c.shadowBlur = 40; c.shadowOffsetY = 16;
  c.fillStyle = PROTOCOL_PAPER; c.fillRect(left, top, SHEET.w, SHEET.h);
  c.restore();
  c.fillStyle = linGrad(c, left, top, left + SHEET.w, top + SHEET.h, 'rgba(255,255,255,0.4)', 'rgba(255,255,255,0)', 'rgba(120,90,30,0.10)');
  c.fillRect(left, top, SHEET.w, SHEET.h);
  c.save(); // клейка стрічка
  c.translate(SHEET_TEXT_W / 2, top); c.rotate(-0.03);
  c.fillStyle = 'rgba(226,208,150,0.82)'; c.fillRect(-80, -24, 160, 48);
  c.restore();

  c.fillStyle = PROTOCOL_SOFT; setProtocolFont(c, 800, 34, 'Unbounded'); c.fillText('ПРОТОКОЛ ЗМІНИ', 0, 26);
  c.fillStyle = PROTOCOL_INK; setProtocolFont(c, 800, 62, 'Unbounded'); c.fillText(s.date, 0, 102);
  c.fillStyle = PROTOCOL_SOFT;
  c.fillText(fitProtocolSub(c, getProtocolMode(s), s.nick), 0, 154);
  c.fillStyle = PROTOCOL_INK;
  const people = formatCount(s.delivered, 'пасажир', 'пасажири', 'пасажирів') + (s.lost === null ? '' : s.lost ? `, втрачено ${s.lost}` : ', жодного втраченого');
  setProtocolFont(c, 700, 38, 'Manrope', 590, people); c.fillText(people, 0, 344);

  // Під сіткою: що де, що означають кольори
  const gridEnd = GRID.y + TRACK_ROWS * (GRID.h + GRID.gap) - GRID.gap;
  const legend = ['спокійно', 'хтось нервував', 'хтось пішов'];
  setProtocolFont(c, 700, 30, 'Manrope');
  const widths = legend.map(t => 40 + c.measureText(t).width), gap = 36;
  let x = 0;
  legend.forEach((text, level) => {
    drawTrackCell(c, x, gridEnd + 26, 28, 28, level);
    c.fillStyle = PROTOCOL_SOFT; c.fillText(text, x + 40, gridEnd + 51);
    x += widths[level] + gap;
  });

  c.strokeStyle = '#b9ae94'; c.lineWidth = 3; c.setLineDash([14, 12]);
  c.beginPath(); c.moveTo(0, gridEnd + 90); c.lineTo(SHEET_TEXT_W, gridEnd + 90); c.stroke(); c.setLineDash([]);

  // Мешканець і його репліка
  const personTop = gridEnd + 96, personH = 250, pic = lookPics.get(`${s.quote.arch}-body`);
  if (pic) {
    c.imageSmoothingQuality = 'high';
    c.drawImage(pic, s.quote.frame * PERSON_CELL_W, 0, PERSON_CELL_W, PERSON_CELL_H, -12, personTop, personH * PERSON_CELL_W / PERSON_CELL_H, personH);
  }
  const quoteX = 176;
  c.fillStyle = PROTOCOL_INK; setProtocolFont(c, 700, 42, 'Manrope');
  const lines = wrapProtocolText(c, `«${s.quote.text}»`, SHEET_TEXT_W - quoteX);
  const quoteY = personTop + 125 - (lines.length * 54 + 40) / 2 + 40;
  lines.forEach((line, i) => c.fillText(line, quoteX, quoteY + i * 54));
  c.fillStyle = PROTOCOL_SOFT; setProtocolFont(c, 700, 32, 'Manrope'); c.fillText(s.quote.who, quoteX, quoteY + lines.length * 54 - 2);
  c.restore();

  // Адреса внизу: якщо посилання загубиться, гру все одно знайдуть
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#ffffff'; setProtocolFont(c, 800, 28, 'Unbounded'); c.textAlign = 'left'; c.fillText('Година пік: ліфтер', 84, PROTOCOL_H - 36);
  c.fillStyle = '#fcd34d'; setProtocolFont(c, 800, 34, 'Manrope'); c.textAlign = 'right'; c.fillText(PUBLIC_URL.replace(/^https:\/\/|\/$/g, ''), PROTOCOL_W - 72, PROTOCOL_H - 36);
}

// Не лише колір: на жовтій клітинці риска, на червоній хрестик
function drawTrackCell(c, x, y, w, h, level) {
  const r = Math.min(w, h) * 0.2, cx = x + w / 2, cy = y + h / 2, k = Math.min(w, h) * 0.18;
  fillRound(c, x, y, w, h, r, level === null ? PROTOCOL_CELL_EMPTY : PROTOCOL_CELLS[level]);
  if (!level) return;
  c.strokeStyle = level === TRACK_LOST ? '#ffffff' : '#6b4300'; c.lineWidth = k * 0.62; c.lineCap = 'round';
  c.beginPath();
  c.moveTo(cx - k, level === TRACK_LOST ? cy - k : cy); c.lineTo(cx + k, level === TRACK_LOST ? cy + k : cy);
  if (level === TRACK_LOST) { c.moveTo(cx + k, cy - k); c.lineTo(cx - k, cy + k); }
  c.stroke();
}

// Тисячі відділяємо вузьким проміжком: звичайний пробіл у цьому шрифті завширшки з цифру
function paintScore(c, score) {
  const groups = String(score).replace(/\B(?=(\d{3})+$)/g, ' ').split(' ');
  let size = 132;
  const width = () => { c.font = `800 ${size}px "JetBrains Mono", monospace`; return groups.reduce((sum, g) => sum + c.measureText(g).width + size * 0.22, -size * 0.22); };
  while (width() > 590) size -= 6;
  c.fillStyle = PROTOCOL_INK;
  let x = -4;
  for (const g of groups) { c.fillText(g, x, 286); x += c.measureText(g).width + size * 0.22; }
}

// part: 0-1 - яку частину сітки й рахунку вже видно, stamp: 0-1 - як низько опустилася печатка
function paintResult(c, s, part, stamp) {
  c.save();
  enterSheet(c);
  paintScore(c, Math.round(s.score * (1 - Math.pow(1 - part, 3))));
  const labelW = s.mode === 'career' ? 168 : 0, cellW = (SHEET_TEXT_W - labelW + GRID.gap) / TRACK_COLS - GRID.gap;
  s.grid.forEach(({ label, cells }, row) => {
    const y = GRID.y + row * (GRID.h + GRID.gap);
    if (label) { c.fillStyle = PROTOCOL_SOFT; setProtocolFont(c, 700, 32, 'Manrope', labelW - 16, label); c.fillText(label, 0, y + GRID.h / 2 + 11); }
    cells.forEach((level, col) => {
      const shown = (row * TRACK_COLS + col) / (TRACK_ROWS * TRACK_COLS) < part;
      drawTrackCell(c, labelW + col * (cellW + GRID.gap), y, cellW, GRID.h, shown ? level : null);
    });
  });
  if (stamp > 0 && s.stamp) {
    const big = s.stamp.length === 1, halfW = big ? 90 : 150, halfH = big ? 90 : 48; // ранг або слово
    c.translate(SHEET_TEXT_W - (big ? 100 : 130), 232); c.rotate(0.14); c.scale(2.2 - 1.2 * stamp, 2.2 - 1.2 * stamp);
    c.globalAlpha = stamp;
    c.strokeStyle = PROTOCOL_RED; c.lineWidth = 11; c.beginPath(); c.roundRect(-halfW, -halfH, halfW * 2, halfH * 2, big ? 32 : 20); c.stroke();
    c.fillStyle = PROTOCOL_RED; setProtocolFont(c, 800, big ? 112 : 46, 'Unbounded'); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s.stamp, 0, big ? 8 : 4);
  }
  c.restore();
}

function showProtocol(s) {
  const canvas = document.getElementById('endPicture');
  const makeSheet = () => paintOffscreen(PROTOCOL_W, PROTOCOL_H, 1, c => paintSheet(c, s));
  canvas.width = PROTOCOL_W; canvas.height = PROTOCOL_H;
  const c = canvas.getContext('2d');
  let sheet = makeSheet();
  const draw = (part, stamp) => { c.drawImage(sheet, 0, 0); paintResult(c, s, part, stamp); };

  if (scoreAnimRaf) cancelAnimationFrame(scoreAnimRaf);
  scoreAnimRaf = null;
  const from = performance.now();
  let lastTickAt = 0, stamped = false;
  function step(now) {
    const t = Math.max(0, now - from), part = Math.min(1, t / PROTOCOL_ANIM_MS);
    const stamp = clampNum((t - PROTOCOL_ANIM_MS) / PROTOCOL_STAMP_MS, 0, 1);
    draw(part, stamp);
    if (part < 1 && s.score > 0 && now - lastTickAt > 65) { sfx.tick(); lastTickAt = now; }
    if (stamp > 0 && !stamped && s.stamp) { stamped = true; sfx.stamp(); }
    scoreAnimRaf = stamp < 1 ? requestAnimationFrame(step) : null;
  }
  if (reducedMotion.matches) { draw(1, 1); if (s.stamp) sfx.stamp(); }
  else { draw(0, 0); scoreAnimRaf = requestAnimationFrame(step); }

  // Шрифти могли ще не завантажитися: тоді аркуш малюємо знову, і лише потім робимо файл
  const fonts = ['800 40px Unbounded', '700 40px Manrope', '800 40px "JetBrains Mono"'], sample = 'Їжак 1';
  const hadFonts = fonts.every(f => document.fonts.check(f, sample));
  s.ready = Promise.all(fonts.map(f => document.fonts.load(f, sample)))
    .catch(() => {})
    .then(() => {
      if (!hadFonts) {
        sheet = makeSheet();
        if (lastEndSummary === s && !scoreAnimRaf) draw(1, 1);
      }
      const full = paintOffscreen(PROTOCOL_W, PROTOCOL_H, 1, f => { f.drawImage(sheet, 0, 0); paintResult(f, s, 1, 1); });
      return new Promise(done => full.toBlob(done, 'image/jpeg', 0.92));
    })
    .then(blob => { if (blob) s.picture = new File([blob], 'protokol-zminy.jpg', { type: 'image/jpeg' }); })
    .catch(() => {}); // без картинки виклик піде самим текстом
}
