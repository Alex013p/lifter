// =========================================================================
// 10b. КАРТИНКА «ПРОТОКОЛ ЗМІНИ» ДЛЯ ЗВІТУ Й КНОПКИ «ПОДІЛИТИСЯ»
// =========================================================================
// Тло малюється один раз без рахунку, сітки й рангу, а вони з'являються поверх нього, доки гравець дивиться.
// Файл для друзів готуємо одразу після зміни: iPhone відкриває «Поділитися» лише просто під час дотику.
const PROTOCOL_W = 1080, PROTOCOL_H = 1350;
const PROTOCOL_SOFT = '#c3bccb', PROTOCOL_BG = '#191d36';
const PROTOCOL_CELLS = ['#4fb783', AMBER, '#ec4b56']; // спокійно, хтось нервував, хтось пішов
const PROTOCOL_CELL_EMPTY = 'rgba(255,233,207,0.13)'; // до цього часу зміна не дійшла
const PROTOCOL_PICS_WAIT_MS = 1500; // довше на картинки не чекаємо: без файлу «Поділитися» надіслало б самий текст
const PROTOCOL_ANIM_MS = 1100, PROTOCOL_STAMP_MS = 260;

// Рядки сітки: { label, cells }, у клітинці рівень 0-2 або null, якщо зміна до неї не дійшла
function getTrackGrid() {
  const { mode, day, mischiefs, track: { fromDay, marks } } = state, isCareer = mode === 'career', isHardcore = mode === 'hardcore';
  // Номер першого рядка: у кар'єрі показуємо останні дні, у хардкорі - останні капості
  const first = isCareer ? Math.max(fromDay, day - TRACK_ROWS + 1) - 1 : isHardcore ? Math.max(0, getWaveAt(state.timeElapsed) - TRACK_ROWS + 1) : 0;
  const last = Math.min(getTrackCell(), isCareer || isHardcore ? Infinity : TRACK_ROWS * TRACK_COLS - 1);
  return Array.from({ length: TRACK_ROWS }, (_, row) => {
    const n = first + row, start = n * TRACK_COLS;
    return {
      label: isCareer && n < Math.max(day, LAST_CAREER_DAY) ? getWeekDayName(n + 1) : isHardcore && mischiefs[n] ? mischiefs[n].tag : '',
      cells: Array.from({ length: TRACK_COLS }, (_, col) => (start + col > last ? null : marks[start + col] || 0))
    };
  });
}

// Та сама гра завжди отримує ту саму репліку
function pickProtocolQuote({ mode, seed, score, delivered, lost, won, mischiefs, lastLost }) {
  if (won) return { arch: 'osbbhead', text: WEEK_NOTES.at(-1), who: 'Лариса Петрівна, голова ОСББ' };
  if (mode === 'hardcore') { // останнє слово за тим, чия скарга закінчила гру
    const words = HARDCORE_QUOTES.filter(q => q.arch === lastLost.arch || mischiefs.includes(q.mischief)), who = describePassenger(lastLost);
    return { arch: lastLost.arch, text: words[hashSeedStr(`${seed}-${score}`) % words.length].text, who: who[0].toUpperCase() + who.slice(1) };
  }
  const group = lost === 0 && delivered > 0 ? 'clean' : lost * 8 >= delivered ? 'many' : 'few';
  const list = PROTOCOL_QUOTES[group], quote = list[hashSeedStr(`${seed}-${score}`) % list.length];
  return { ...quote, who: `${ARCHETYPES[quote.arch].label}, ${RESIDENTS.find(r => r.arch === quote.arch).floor}-й поверх` };
}

function getProtocolMode(s) {
  return s.dailyDay ? 'Зміна дня' : s.won ? CAREER_POSTS.at(-1).name : s.mode === 'career' ? formatCareerDay(s.day) : s.mode === 'hardcore' ? 'Хардкор' : 'Спринт';
}

// Якщо задано maxWidth, задовгий текст зменшується, доки не вміститься
function setProtocolFont(c, weight, size, maxWidth = 0, text = '') {
  c.font = gameFont(size, weight);
  const width = maxWidth && c.measureText(text).width;
  if (width > maxWidth) c.font = gameFont(Math.floor(size * maxWidth / width), weight);
}

// Режим і нікнейм одним рядком. Задовгий нікнейм обрізаємо, щоб рядок лишався читабельним
function fitProtocolSub(c, mode, nick) {
  const letters = Array.from(nick), maxWidth = 660;
  let text = `${mode} • ${nick}`;
  for (let size = 38; size >= 32; size -= 2) {
    setProtocolFont(c, 600, size);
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

// Розкладка: угорі рахунок і ранг, посередині сітка зміни, унизу під'їзд із прочиненою кабіною
const PROTOCOL_PAD = 64, PROTOCOL_TEXT_W = PROTOCOL_W - PROTOCOL_PAD * 2, SCORE_Y = 338, SCORE_W = 720;
const GRID = { y: 452, h: 38, gap: 9 };
const LIFT = { y: 660, h: 690, cabX: 254, footY: 1234, personH: 424 }; // cabX - середина кабіни, footY - де стоять ноги
const QUOTE = { x: 556, midY: 1056 };

// Під'їзд і світлина мешканця потрібні лише звіту, тож вантажаться не на старті. Без них картинка теж складеться
const protocolPics = new Map();
function loadProtocolPic(name) {
  if (!protocolPics.has(name)) {
    const img = new Image();
    protocolPics.set(name, { img, ready: new Promise(done => { img.onload = () => done(true); img.onerror = () => { protocolPics.delete(name); done(false); }; }) });
    img.src = `img/look/${name}.webp?v=${LOOK_VERSION}`;
  }
  return protocolPics.get(name).ready;
}
function getProtocolPic(name) {
  const pic = protocolPics.get(name);
  return pic && pic.img.complete && pic.img.naturalWidth ? pic.img : null;
}

function paintLift(c, s) {
  const lift = getProtocolPic('report-lift'), person = getProtocolPic(`${s.quote.arch}-photo`);
  if (lift) c.drawImage(lift, 0, LIFT.y, PROTOCOL_W, LIFT.h);
  c.fillStyle = linGrad(c, 0, LIFT.y, 0, LIFT.y + 190, PROTOCOL_BG, 'rgba(25,29,54,0)'); c.fillRect(0, LIFT.y, PROTOCOL_W, 190);
  c.fillStyle = linGrad(c, 0, PROTOCOL_H - 130, 0, PROTOCOL_H, 'rgba(14,16,32,0)', 'rgba(14,16,32,0.85)'); c.fillRect(0, PROTOCOL_H - 130, PROTOCOL_W, 130);
  if (!lift || !person) return;
  const w = LIFT.personH * person.naturalWidth / person.naturalHeight, x = LIFT.cabX - w / 2;
  const r = w * 0.34, shade = c.createRadialGradient(0, 0, r * 0.3, 0, 0, r); // тінь під ногами
  shade.addColorStop(0, 'rgba(20,6,0,0.6)'); shade.addColorStop(1, 'rgba(20,6,0,0)');
  c.save(); c.translate(LIFT.cabX, LIFT.footY - 14); c.scale(1, 0.16); fillDot(c, 0, 0, r, shade); c.restore();
  // Лампа в кабіні тепла й світить згори
  const lit = paintOffscreen(w, LIFT.personH, 1, p => {
    p.imageSmoothingQuality = 'high'; p.drawImage(person, 0, 0, w, LIFT.personH);
    p.globalCompositeOperation = 'source-atop';
    p.fillStyle = linGrad(p, 0, 0, 0, LIFT.personH, 'rgba(255,150,60,0.16)', 'rgba(50,16,0,0.45)'); p.fillRect(0, 0, w, LIFT.personH);
  });
  c.drawImage(lit, x, LIFT.footY - LIFT.personH);
}

// ---------- Весь під'їзд: спільне фото для того, хто пройшов кар'єру ----------
// Рядки від заднього до переднього. Лариса Петрівна стоїть попереду посередині, ключі висять на її піднятому пальці
const HOUSE_PICS = ['report-lift', ...RESIDENTS.map(r => `${r.arch}-photo`)];
function loadHousePics() { return Promise.all(HOUSE_PICS.map(loadProtocolPic)); }
const HOUSE_LOW = ['runner', 'grandma', 'dogwalker', 'schoolgirl', 'cat'], HOUSE_BIG = ['sofa', 'bassist', 'ficus', 'cook', 'builder', 'newcomer', 'opera', 'knight', 'astronaut']; // хто губиться позаду і хто затуляє інших
function getHouseRows() {
  const others = RESIDENTS.map(r => r.arch).filter(a => a !== 'osbbhead'), perRow = Math.ceil(others.length / 3);
  const back = others.filter(a => HOUSE_BIG.includes(a)), front = [...HOUSE_LOW];
  const rest = others.filter(a => !HOUSE_BIG.includes(a) && !HOUSE_LOW.includes(a));
  while (back.length < perRow && rest.length) back.push(rest.shift());
  while (front.length < perRow - 1 && rest.length) front.push(rest.pop());
  front.splice(front.indexOf('cat'), 0, 'osbbhead'); // біля низького сусіда видно її руку з ключами
  return [back, rest, front];
}
function paintHouse(c, x, y, w, h) {
  const lift = getProtocolPic('report-lift');
  c.save();
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.fillStyle = PROTOCOL_BG; c.fillRect(x, y, w, h);
  c.imageSmoothingQuality = 'high';
  if (lift) {
    const k = Math.max(w / lift.naturalWidth, h / lift.naturalHeight);
    c.drawImage(lift, x, y + h - lift.naturalHeight * k, lift.naturalWidth * k, lift.naturalHeight * k);
  }
  c.fillStyle = linGrad(c, 0, y, 0, y + h * 0.28, PROTOCOL_BG, 'rgba(25,29,54,0)'); c.fillRect(x, y, w, h * 0.28);
  getHouseRows().forEach((row, i) => {
    const personH = h * [0.6, 0.6, 0.61][i], personW = personH * PHOTO_W / PHOTO_H, footY = y + h * [0.73, 0.84, 0.95][i];
    const edge = personW * (i === 1 ? 0.62 : 0.34), step = (w - edge * 2) / Math.max(1, row.length - 1); // середній рядок зсунуто, щоб обличчя були між головами переднього
    row.forEach((arch, n) => {
      const pic = getProtocolPic(`${arch}-photo`), px = x + edge + n * step - personW / 2;
      if (!pic) return;
      c.drawImage(pic, px, footY - personH, personW, personH);
      if (arch === 'osbbhead') drawKeyring(c, px + personW * 0.7, footY - personH * 0.77, personH * 0.14);
    });
    if (i < 2) { c.fillStyle = 'rgba(14,16,32,0.2)'; c.fillRect(x, y, w, h); } // задні рядки трохи в тіні
  });
  c.fillStyle = linGrad(c, 0, y + h * 0.8, 0, y + h, 'rgba(14,16,32,0)', 'rgba(14,16,32,0.92)'); c.fillRect(x, y + h * 0.8, w, h * 0.2);
  c.restore();
}
const PHOTO_W = 245, PHOTO_H = 353; // розмір світлин *-photo.webp
function drawKeyring(c, x, y, size) {
  c.save();
  c.translate(x, y); c.lineWidth = size * 0.09; c.strokeStyle = AMBER; c.lineCap = 'round';
  c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = size * 0.15;
  c.beginPath(); c.arc(0, size * 0.25, size * 0.25, 0, Math.PI * 2); c.stroke();
  for (const turn of [-0.45, 0, 0.45]) {
    c.save(); c.translate(0, size * 0.48); c.rotate(turn);
    c.beginPath(); c.arc(0, size * 0.16, size * 0.13, 0, Math.PI * 2);
    c.moveTo(0, size * 0.3); c.lineTo(0, size * 0.78);
    c.moveTo(0, size * 0.74); c.lineTo(size * 0.15, size * 0.74);
    c.moveTo(0, size * 0.58); c.lineTo(size * 0.12, size * 0.58); c.stroke();
    c.restore();
  }
  c.restore();
}

// Зірки десяти тижнів замість сітки: два рядки по п'ять
function paintWeekStars(c, stars, part) {
  const cols = CAREER_WEEKS / 2, gap = 12, w = (PROTOCOL_TEXT_W + gap) / cols - gap, h = 84, size = 34, star = new Path2D(STAR_PATH);
  for (let i = 0; i < CAREER_WEEKS; i++) {
    const x = PROTOCOL_PAD + (i % cols) * (w + gap), y = GRID.y + Math.floor(i / cols) * (h + gap), shown = i / CAREER_WEEKS < part;
    fillRound(c, x, y, w, h, 16, 'rgba(255,233,207,0.08)');
    c.fillStyle = PROTOCOL_SOFT; c.textAlign = 'center'; setProtocolFont(c, 700, 32); c.fillText(i + 1, x + 30, y + h / 2 + 11);
    WEEK_STARS.forEach((_, n) => {
      c.save(); c.translate(x + 54 + n * (size + 4), y + (h - size) / 2); c.scale(size / 24, size / 24);
      c.fillStyle = shown && n < (stars[i] || 0) ? AMBER : PROTOCOL_CELL_EMPTY; c.fill(star);
      c.restore();
    });
  }
}

function paintSheet(c, s) {
  const left = PROTOCOL_PAD, right = PROTOCOL_W - PROTOCOL_PAD;
  c.fillStyle = PROTOCOL_BG; c.fillRect(0, 0, PROTOCOL_W, PROTOCOL_H);
  if (s.won) paintHouse(c, 0, LIFT.y, PROTOCOL_W, LIFT.h);
  else paintLift(c, s);
  c.textBaseline = 'alphabetic';

  const boast = s.won ? "Кар'єру пройдено!" : s.heldTime ? `Протримано ${s.heldTime}` : ''; // те, заради чого цю картинку й надсилають
  c.textAlign = 'left'; c.fillStyle = AMBER; setProtocolFont(c, boast ? 800 : 700, boast ? 54 : 38); c.fillText(boast || 'Протокол зміни', left, 98);
  c.fillStyle = PROTOCOL_SOFT; c.fillText(fitProtocolSub(c, getProtocolMode(s), s.nick), left, 152);
  c.textAlign = 'right'; setProtocolFont(c, 600, 38); c.fillText(s.date, right, 98); c.fillText('Ранг', right, 152);

  c.textAlign = 'left'; c.fillStyle = CREAM;
  const people = formatCount(s.delivered, 'пасажир', 'пасажири', 'пасажирів')
    + (s.heldTime ? `, капостей ${s.mischiefs.length} з ${MISCHIEFS.length}` : s.lost === null ? '' : s.lost ? `, втрачено ${s.lost}` : ', жодного втраченого');
  setProtocolFont(c, 600, 42, PROTOCOL_TEXT_W, people); c.fillText(people, left, 412);

  if (!s.won) paintLegendAndQuote(c, s, left, right);

  // Адреса внизу: якщо посилання загубиться, гру все одно знайдуть
  c.textAlign = 'left'; c.fillStyle = CREAM; setProtocolFont(c, 700, 34); c.fillText('Година пік: ліфтер', left, PROTOCOL_H - 34);
  c.textAlign = 'right'; c.fillStyle = AMBER; c.fillText(PUBLIC_URL.replace(/^https:\/\/|\/$/g, ''), right, PROTOCOL_H - 34);
}

function paintLegendAndQuote(c, s, left, right) {
  // Під сіткою: що означають кольори
  const legendY = GRID.y + TRACK_ROWS * (GRID.h + GRID.gap) + 14, legend = ['спокійно', 'хтось нервував', 'хтось пішов'];
  setProtocolFont(c, 600, 32);
  let x = left;
  legend.forEach((text, level) => {
    drawTrackCell(c, x, legendY, 28, 28, level);
    c.fillStyle = PROTOCOL_SOFT; c.fillText(text, x + 40, legendY + 25);
    x += 40 + c.measureText(text).width + 38;
  });

  // Репліка мешканця на стіні біля ліфта. У хардкорі це той, чия скарга була останньою
  c.fillStyle = CREAM; setProtocolFont(c, 700, 42);
  const quoteX = getProtocolPic('report-lift') ? QUOTE.x : left, quoteW = right - quoteX; // без під'їзду репліка займає весь рядок
  const lines = wrapProtocolText(c, `«${s.quote.text}»`, quoteW), headH = s.heldTime ? 58 : 0, quoteY = QUOTE.midY - (lines.length * 54 + 46 + headH) / 2 + 38 + headH;
  if (headH) { c.save(); c.fillStyle = AMBER; setProtocolFont(c, 700, 34); c.fillText('Остання скарга', quoteX, quoteY - headH); c.restore(); }
  lines.forEach((line, i) => c.fillText(line, quoteX, quoteY + i * 54));
  c.fillStyle = PROTOCOL_SOFT; setProtocolFont(c, 600, 32, quoteW, s.quote.who); c.fillText(s.quote.who, quoteX, quoteY + lines.length * 54);
}

// Не лише колір: на жовтій клітинці риска, на червоній хрестик
function drawTrackCell(c, x, y, w, h, level) {
  const r = Math.min(w, h) * 0.2, cx = x + w / 2, cy = y + h / 2, k = Math.min(w, h) * 0.18;
  fillRound(c, x, y, w, h, r, level === null ? PROTOCOL_CELL_EMPTY : PROTOCOL_CELLS[level]);
  if (!level) return;
  c.strokeStyle = level === TRACK_LOST ? '#ffffff' : AMBER_INK; c.lineWidth = k * 0.62; c.lineCap = 'round';
  c.beginPath();
  c.moveTo(cx - k, level === TRACK_LOST ? cy - k : cy); c.lineTo(cx + k, level === TRACK_LOST ? cy + k : cy);
  if (level === TRACK_LOST) { c.moveTo(cx + k, cy - k); c.lineTo(cx - k, cy + k); }
  c.stroke();
}

// Тисячі відділяємо вузьким проміжком: звичайний пробіл завеликий
function paintScore(c, score) {
  const groups = String(score).replace(/\B(?=(\d{3})+$)/g, ' ').split(' ');
  let size = 200;
  const width = () => { c.font = gameFont(size, 800); return groups.reduce((sum, g) => sum + c.measureText(g).width + size * 0.12, -size * 0.12); };
  while (width() > SCORE_W) size -= 6;
  c.fillStyle = CREAM; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  let x = PROTOCOL_PAD - size * 0.03;
  for (const g of groups) { c.fillText(g, x, SCORE_Y); x += c.measureText(g).width + size * 0.12; }
}

// part: 0-1 - яку частину сітки й рахунку вже видно, stamp: 0-1 - наскільки з'явився ранг
function paintResult(c, s, part, stamp) {
  c.save();
  paintScore(c, Math.round(s.score * (1 - Math.pow(1 - part, 3))));
  if (s.won) paintWeekStars(c, s.stars, part);
  const labelW = s.mode === 'shift' ? 0 : 168, cellW = (PROTOCOL_TEXT_W - labelW + GRID.gap) / TRACK_COLS - GRID.gap;
  if (!s.won) s.grid.forEach(({ label, cells }, row) => {
    const y = GRID.y + row * (GRID.h + GRID.gap);
    if (label) { c.fillStyle = PROTOCOL_SOFT; setProtocolFont(c, 600, 32, labelW - 16, label); c.fillText(label, PROTOCOL_PAD, y + GRID.h / 2 + 11); }
    cells.forEach((level, col) => {
      const shown = (row * TRACK_COLS + col) / (TRACK_ROWS * TRACK_COLS) < part;
      drawTrackCell(c, PROTOCOL_PAD + labelW + col * (cellW + GRID.gap), y, cellW, GRID.h, shown ? level : null);
    });
  });
  if (stamp > 0) {
    c.font = gameFont(200, 800); c.textAlign = 'center';
    const half = c.measureText(s.grade).width / 2;
    c.translate(PROTOCOL_W - PROTOCOL_PAD - half, SCORE_Y - 72); c.scale(1.7 - 0.7 * stamp, 1.7 - 0.7 * stamp);
    c.globalAlpha = stamp; c.fillStyle = AMBER; c.fillText(s.grade, 0, 72);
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
    if (stamp > 0 && !stamped) { stamped = true; sfx.stamp(); }
    scoreAnimRaf = stamp < 1 ? requestAnimationFrame(step) : null;
  }
  if (reducedMotion.matches) { draw(1, 1); sfx.stamp(); }
  else { draw(0, 0); scoreAnimRaf = requestAnimationFrame(step); }

  // Шрифти й картинки могли ще не завантажитися: тоді тло малюємо знову, і лише потім робимо файл
  const fonts = [600, 700, 800].map(w => `${w} 40px "Golos Text"`), sample = 'Їжак 1';
  const pics = s.won ? HOUSE_PICS : ['report-lift', `${s.quote.arch}-photo`];
  const isWhole = fonts.every(f => document.fonts.check(f, sample)) && pics.every(getProtocolPic);
  const loading = Promise.all([...fonts.map(f => document.fonts.load(f, sample).catch(() => {})), ...pics.map(loadProtocolPic)]);
  s.ready = Promise.race([loading, new Promise(done => setTimeout(done, PROTOCOL_PICS_WAIT_MS))])
    .then(() => {
      if (!isWhole) {
        sheet = makeSheet();
        if (lastEndSummary === s && !scoreAnimRaf) draw(1, 1);
      }
      const full = paintOffscreen(PROTOCOL_W, PROTOCOL_H, 1, f => { f.drawImage(sheet, 0, 0); paintResult(f, s, 1, 1); });
      return new Promise(done => full.toBlob(done, 'image/jpeg', 0.92));
    })
    .then(blob => { if (blob) s.picture = new File([blob], 'protokol-zminy.jpg', { type: 'image/jpeg' }); })
    .catch(() => {}); // без картинки виклик піде самим текстом
}
