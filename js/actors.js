// =========================================================================
// 7b. ПАСАЖИРИ Й КАБІНИ
// =========================================================================
// Кадри в img/look/<хто>-body.webp: спокійний, дивиться на годинник, злий і шість кадрів ходьби.
// Кадр - це 1.32 на 2 метри, ступні за 3 см від низу. Файл -rim - те саме, освітлене лише кабіною справа.
const PERSON_CELL_W = 88, PERSON_CELL_H = 132;
const MOOD_COLORS = ['#7fe0a0', '#ffc04d', '#ffffff']; // спокійний, нервує, злий

// tone: 0 - звичайне світло, далі темніше
function personSprite(arch, frame, tone = 0) {
  const atlas = lookPics.get(`${arch}-body`);
  return getSprite(`person-${arch}-${frame}-${tone}${atlas ? '' : '-draft'}`, PERSON_CELL_W, PERSON_CELL_H, 1, c => {
    if (atlas) c.drawImage(atlas, -frame * PERSON_CELL_W, 0);
    else fillRound(c, 28, 14, 32, 114, 16, '#5c6474'); // доки картинка вантажиться
    if (tone) { c.globalCompositeOperation = 'source-atop'; c.fillStyle = `rgba(6,9,26,${tone * 0.16})`; c.fillRect(0, 0, PERSON_CELL_W, PERSON_CELL_H); }
  });
}
// Силует для тіні на стіні. Зменшений, а потім розтягнутий, тому краї м'які
function personShadowSprite(arch, frame) {
  return getSprite(`shadow-${arch}-${frame}-${lookPics.has(`${arch}-body`)}`, 22, 33, 1, c => {
    c.imageSmoothingQuality = 'high'; c.drawImage(personSprite(arch, frame), 0, 0, 22, 33);
    c.globalCompositeOperation = 'source-in'; c.fillStyle = '#05070f'; c.fillRect(0, 0, 22, 33);
  });
}
// Світло кабіни на людині
function personRimSprite(arch, frame, color) {
  const atlas = lookPics.get(`${arch}-rim`);
  return atlas && getSprite(`rim-${arch}-${frame}-${color}`, PERSON_CELL_W, PERSON_CELL_H, 1, c => {
    c.drawImage(atlas, -frame * PERSON_CELL_W, 0);
    c.globalCompositeOperation = 'source-atop'; c.globalCompositeOperation = 'multiply'; c.fillStyle = lighten(color, 0.25); c.fillRect(0, 0, PERSON_CELL_W, PERSON_CELL_H);
    c.globalCompositeOperation = 'destination-in'; c.drawImage(atlas, -frame * PERSON_CELL_W, 0);
  });
}
function getMood(p) { const r = p.patience / p.maxPatience; return r > 0.5 ? 0 : r > 0.25 ? 1 : 2; }

// Людина на ходу. flip - іде ліворуч, tone - наскільки темно, lit - найяскравіша кабіна поруч { power, color, dy }
function drawPassenger(c, x, floor, p, { walkPhase = 0, jumpH = 0, alpha = 1, flip = false, tone = 0, lit = null, shadow = 0 } = {}) {
  const topY = layout.roofH + (NUM_FLOORS - floor) * layout.floorH, corridorH = layout.floorH - SLAB_H, bottomY = topY + corridorH;
  const meter = corridorH / 2.55 * 1.05, w = 1.32 * meter, h = 2 * meter;
  const frame = 3 + Math.floor(((walkPhase / (Math.PI * 2)) % 1 + 1) % 1 * 6), power = lit ? lit.power : 0, footY = bottomY + 0.03 * meter - 1;

  if (shadow > 0.03 && x < getShaftX(0)) { // тінь на стіні рухається разом із кабіною
    c.save();
    c.beginPath(); c.rect(0, topY, getShaftX(0), corridorH); c.clip();
    c.globalAlpha = Math.min(0.5, shadow) * alpha;
    c.drawImage(personShadowSprite(p.arch, frame), x - w / 2 - 4 - power * 10, footY - h * 1.04 + (lit ? lit.dy * 14 * power : 0), w * 1.06, h * 1.04);
    c.restore();
  }
  c.globalAlpha = 0.5 * alpha; c.drawImage(glowSprite('#05070f'), x - 0.42 * meter, bottomY - 0.11 * meter, 0.84 * meter, 0.2 * meter);
  c.globalAlpha = alpha;

  c.save();
  c.translate(x, footY - jumpH); if (flip) c.scale(-1, 1);
  c.drawImage(personSprite(p.arch, frame, tone), -w / 2, -h, w, h);
  const rim = power > 0.05 && !flip && personRimSprite(p.arch, frame, lit.color);
  if (rim) { c.globalCompositeOperation = 'screen'; c.globalAlpha = Math.min(1, power * 1.15) * alpha; c.drawImage(rim, -w / 2, -h, w, h); }
  c.restore();
  c.globalAlpha = 1;
}

// ---------- Портрети в черзі ----------
// img/look/<хто>-face.webp: голова й плечі, три настрої в ряд. Під обличчям - смужка терпіння й номер поверху
const FACE_CELL_W = 96, FACE_CELL_H = 100, FACE_CENTER = 0.44, FACE_CHIN = 0.72; // де на кадрі середина голови й підборіддя
const FACE_BACKS = ['#f3e6d6', '#ffdf9f', '#ffb0a3'];
const TILE_INK = '#1a1930', TILE_ANGRY = '#c5301f', TILE_VIP = AMBER;

// Нерухома частина портрета: тло за настроєм, обличчя, поле для номера
function queueTileSprite(p, mood, w, h, side) {
  const face = lookPics.get(`${p.arch}-face`), numH = getTileNumH(h);
  return getSprite(`tile-${p.arch}-${mood}-${w}-${h}${face ? '' : '-draft'}`, w, h, 2, c => {
    const fw = side ? Math.round(w * 0.58) : w, fh = side ? h : h - numH;
    c.beginPath(); c.roundRect(0, 0, w, h, 6); c.clip();
    c.fillStyle = mood === 2 ? TILE_ANGRY : p.isVip ? TILE_VIP : TILE_INK; c.fillRect(0, 0, w, h);
    c.fillStyle = p.isVip && mood === 0 ? '#ffeab0' : FACE_BACKS[mood]; c.fillRect(0, 0, fw, fh);
    c.beginPath(); c.rect(0, 0, fw, fh); c.clip();
    if (face) {
      // Обличчя видно цілим, а плечі не обриваються раніше, ніж край портрета
      const k = Math.max(fw / (FACE_CELL_W * FACE_CENTER * 2), fh / FACE_CELL_H, Math.min(fh / (FACE_CELL_H * FACE_CHIN), fw / (FACE_CELL_W * 0.5)));
      c.imageSmoothingQuality = 'high';
      c.drawImage(face, mood * FACE_CELL_W, 0, FACE_CELL_W, FACE_CELL_H, fw / 2 - FACE_CELL_W * k * FACE_CENTER, 0, FACE_CELL_W * k, FACE_CELL_H * k);
    } else { // доки картинка вантажиться
      const r = Math.min(fw, fh) * 0.26;
      fillDot(c, fw / 2, fh * 0.42, r, '#5c6474'); fillDot(c, fw / 2, fh * 0.42 + r * 2.9, r * 1.8, '#5c6474');
    }
  });
}
function getTileNumH(h) { return Math.round(clampNum(h * 0.42, 15, 22)); }

// Куди їде й скільки ще чекатиме. Настрій видно з обличчя, тла і смужки
function drawPassengerBadge(c, x, y, p, tile, now) {
  const { w, h, side } = tile, mood = getMood(p), angry = mood === 2, left = clampNum(p.patience / p.maxPatience, 0, 1);
  if (angry && !reducedMotion.matches) x += Math.sin(now * 22 + p.bobPhase) * 0.6; // хто скоро піде, той тупцює
  fillRound(c, x - 1, y - 0.5, w + 2, h + 2, 7, 'rgba(8,9,22,0.5)');
  c.drawImage(queueTileSprite(p, mood, w, h, side), x, y, w, h);

  const numH = getTileNumH(h), faceW = Math.round(w * 0.58), barW = side ? faceW : w, barY = side ? y + h - 3 : y + h - numH - 1.5;
  c.fillStyle = angry ? '#6d1409' : p.isVip ? '#5a4512' : '#4a4866'; c.fillRect(x, barY, barW, 3);
  c.fillStyle = MOOD_COLORS[mood]; c.fillRect(x, barY, barW * left, 3);
  c.fillStyle = p.isVip && !angry ? AMBER_INK : '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = gameFont(side ? 16 : Math.min(numH - 1, w), 800);
  c.fillText(getMischief('dark') ? '?' : String(p.toFloor), side ? x + (faceW + w) / 2 : x + w / 2, side ? y + h / 2 + 1 : y + h - numH / 2 + 1.6);
}
// Корона VIP, зірочка рідкісного сусіда, скільки місць займає, більша платня (у хардкорі чайових немає)
function drawPassengerTag(c, x, y, p, tile) {
  const info = ARCHETYPES[p.arch], right = x + (tile.side ? Math.round(tile.w * 0.58) : tile.w);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  if (p.isVip || info.rare) {
    const cx = !tile.tight ? (x + right) / 2 : info.weight > 1 && x > 14 ? x + 3 : right - 4, points = p.isVip ? [[-6, 0], [-7, -7], [-3, -4], [0, -8.5], [3, -4], [7, -7], [6, 0]]
      : Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 2.6 : 6; return [Math.cos(a) * r, Math.sin(a) * r - 3.5]; });
    c.fillStyle = AMBER; c.strokeStyle = AMBER_INK; c.lineWidth = 0.9; c.lineJoin = 'round';
    c.beginPath(); points.forEach(([dx, dy]) => c.lineTo(cx + dx * 0.85, y + 2.5 + dy * 0.85)); c.closePath(); c.fill(); c.stroke();
  }
  const tag = info.weight > 1 ? `×${info.weight}` : p.arch === 'courier' && hasShop() ? '₴' : '';
  if (!tag) return;
  const tw = tag.length > 1 ? 12 : 10, tx = right - tw + (tile.tight ? 5 : 3); // у тісній черзі не закриває номера поверху
  fillRound(c, tx - 0.8, y - 5.8, tw + 1.6, 12.6, 4.6, AMBER_INK); fillRound(c, tx, y - 5, tw, 11, 4, AMBER);
  c.fillStyle = AMBER_INK; c.font = gameFont(8.5, 800); c.fillText(tag, tx + tw / 2, y + 1);
}

// ---------- Люди в кабіні ----------
// img/look/<хто>-cab.webp: по пояс, 11 кадрів у ряд. Кадр - 1.04 на 1.04 метра, очі на 0.3 метра нижче від верху.
// Це лише вигляд: що робить людина, залежить від її номера, терпіння й часу гри, а на правила не впливає
const CAB_CELL = 104, CAB_CELL_M = 1.04, CAB_EYE_M = 0.3, CAB_MAX_SHOWN = 6;
const CAB_FRAMES = { idle: 0, look: 1, phone1: 2, phone2: 3, yawn1: 4, yawn2: 5, joy1: 6, joy2: 7, watch: 8, angry1: 9, angry2: 10 };
const CAB_ACT_TIME = 2.6; // секунд на одну дію
const CAB_JOY_TIME = 1.1; // за скільки секунд до свого поверху людина радіє
const CAB_PHONE_LOVERS = { student: 0.6, fashionista: 0.55, manager: 0.5, grandma: 0.22 };

function getCabChance(id, slot) { const v = Math.sin(id * 12.9898 + slot * 78.233) * 43758.5453; return v - Math.floor(v); }

// Кадр для людини в кабіні. arrivesIn - за скільки секунд ліфт буде на її поверсі, dark - ліфт стоїть без світла
function getCabFrame(p, t, { arrivesIn = Infinity, dark = false, still = false } = {}) {
  const mood = getMood(p), time = t + p.bobPhase, beat = still ? 0 : Math.floor(time * 3.2) % 2;
  if (mood === 2) return beat ? 'angry2' : 'angry1';
  const slot = Math.floor(time / CAB_ACT_TIME), u = time / CAB_ACT_TIME - slot, dice = getCabChance(p.id, slot);
  if (dark) return dice > 0.5 ? 'phone1' : 'phone2'; // застрягли: радіти зарано, навіть якщо свій поверх поруч
  // Радіє той, кого довезли вчасно: саме за таких платять більше
  if (arrivesIn < CAB_JOY_TIME && p.patience / p.maxPatience > 0.4) return still || Math.floor(time * 5) % 2 ? 'joy2' : 'joy1';
  if (mood === 1) return u < 0.65 ? 'watch' : 'look';
  const phone = CAB_PHONE_LOVERS[p.arch] || 0.4;
  if (dice < phone) return u > 0.5 && dice < phone * 0.6 ? 'phone2' : 'phone1';
  if (dice < phone + 0.28) return u < 0.1 || u > 0.92 ? 'idle' : u < 0.26 || u > 0.78 ? 'yawn1' : 'yawn2';
  return dice < 0.85 && u > 0.3 ? 'look' : 'idle';
}

// Де в кабіні чиє обличчя. windowed - крізь стулки видно лише два віконця, тому люди стають навпроти них
function getCabSpots(count, w, h, windowed) {
  const meter = 0.88 * h * (count > 3 ? 0.86 : 1), spots = [];
  if (windowed) {
    for (let i = 0; i < count; i++) {
      const side = count === 1 ? 0 : i % 2, row = Math.ceil((count - side) / 2), k = Math.floor(i / 2);
      const gap = Math.min(meter * 0.52, w * 0.3 / row);
      spots.push({ x: w * (side ? 0.75 : 0.25) + (k - (row - 1) / 2) * gap, drop: 0 });
    }
  } else {
    const gap = Math.min(meter * 0.56, (w - meter * 0.5) / Math.max(1, count - (count % 2 ? 0.4 : 1))), rows = gap < meter * 0.31 ? 2 : 1; // тісно - стають у два ряди
    const aside = count % 2 ? gap * 0.3 : 0; // ніхто не стоїть просто за щілиною між стулками
    for (let i = 0; i < count; i++) spots.push({ x: w / 2 + aside + (i - (count - 1) / 2) * gap, drop: rows > 1 && i % 2 ? 0.26 : 0 });
  }
  return { meter, spots };
}

function drawCabPeople(c, x, w, h, top, passengers, opts) {
  const shown = passengers.slice(0, CAB_MAX_SHOWN), { t = 0, still = false, windowed = false, lit = [] } = opts;
  const { meter, spots } = getCabSpots(shown.length, w, h, windowed), size = CAB_CELL_M * meter;
  const order = shown.map((p, i) => ({ p, ...spots[i] })).sort((a, b) => a.drop - b.drop);
  for (const { p, x: dx, drop } of order) {
    const act = getCabFrame(p, t, { arrivesIn: opts.getArrival ? opts.getArrival(p) : Infinity, dark: opts.dark, still });
    const phase = t + p.bobPhase, px = x + dx, eyeY = top + (0.19 + drop) * meter;
    let lift = 0, shake = 0;
    if (!still) {
      if (act.startsWith('joy')) lift = Math.abs(Math.sin(phase * 8)) * 0.05 * meter;
      else if (act.startsWith('angry')) shake = Math.sin(phase * 20) * 0.6;
      else lift = Math.sin(phase * 2.2) * 0.008 * meter; // дихає
    }
    const atlas = lookPics.get(`${p.arch}-cab`);
    c.save();
    c.translate(px + shake, eyeY - lift); if (shown.length > 1 && dx > w / 2) c.scale(-1, 1); // хто праворуч, той дивиться на сусідів
    if (atlas) {
      const people = getSprite(`cab-${p.arch}`, CAB_CELL * 11, CAB_CELL, 1, q => q.drawImage(atlas, 0, 0));
      c.drawImage(people, CAB_FRAMES[act] * CAB_CELL, 0, CAB_CELL, CAB_CELL, -size / 2, -CAB_EYE_M * meter, size, size);
    } else c.drawImage(personSprite(p.arch, getMood(p)), -0.66 * meter, -0.37 * meter, 1.32 * meter, 2 * meter);
    c.restore();
    if (act.startsWith('phone')) lit.push([px + (shown.length > 1 && dx > w / 2 ? -1 : 1) * 0.16 * meter, eyeY + 0.14 * meter, 0.36 * meter]);
  }
}

// ---------- Кабіни ----------
// Кабіни прораховано для трьох пропорцій, гра бере найближчу. light - колір світла, glass - скло дверей
const CAB_RATIOS = [1.2, 1.6, 2.1];
const CAB_LOOKS = {
  sovlift:   { light: '#ffc27a', glass: 'rgba(255,226,170,0.08)', window: [0.14, 0.195, 0.72, 0.44], windowed: true },
  huinyan:   { light: '#d8e6f5', glass: 'rgba(200,225,255,0.10)', window: [0.14, 0.195, 0.72, 0.44], windowed: true },
  otis:      { light: '#8cc4ff', glass: 'rgba(190,215,240,0.07)', window: [0.035, 0.135, 0.93, 0.80] },
  schindler: { light: '#ff7078', glass: 'rgba(40,20,26,0.16)', window: [0.035, 0.135, 0.93, 0.80] },
  kone:      { light: '#4fe3d2', glass: 'rgba(90,200,230,0.08)', window: [0.035, 0.135, 0.93, 0.80] }
};
const WRENCH_PATH = new Path2D('M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z');

// Стулка: метал із прорахованої картинки, а скло з відблиском - тут
function cabDoorSprite(brandId) {
  const pic = lookPics.get(`${brandId}-door`), look = CAB_LOOKS[brandId], [wx, wy, ww, wh] = look.window;
  return pic && getSprite(`door-${brandId}`, pic.width, pic.height, 1, c => {
    const w = pic.width, h = pic.height, x = wx * w, y = wy * h;
    c.save();
    c.beginPath(); c.rect(x, y, ww * w, wh * h); c.clip();
    c.fillStyle = look.glass; c.fillRect(x, y, ww * w, wh * h);
    c.fillStyle = linGrad(c, 0, y, 0, y + wh * h, 'rgba(255,255,255,0.17)', 'rgba(255,255,255,0.02)');
    c.beginPath(); c.moveTo(w * 0.42, 0); c.lineTo(w * 0.72, 0); c.lineTo(w * 0.3, h); c.lineTo(0, h); c.fill();
    c.beginPath(); c.moveTo(w * 0.80, 0); c.lineTo(w * 0.86, 0); c.lineTo(w * 0.44, h); c.lineTo(w * 0.38, h); c.fill();
    c.restore();
    c.drawImage(pic, 0, 0);
    c.fillStyle = 'rgba(3,5,14,0.55)'; c.fillRect(w - 1.6, 0, 1.6, h); // щілина між стулками
  });
}

function drawElevatorCab(c, brandId, cx, cy, w, h, opts) {
  const { doorProgress = 0, floorNum = 1, dir = 0, passengers = [], isBroken = false, brokenProg = 0, arrivalPulse = 0, isSelected = false,
    blackoutPaused = false, power = 1, load = 0, capacity = 0, boxes = 0, now = 0, playTime = 0, arrivesIn = Infinity, targetFloor = null } = opts;
  const x = cx - w / 2, y = cy - h / 2, look = CAB_LOOKS[brandId], ratio = w / h;
  const nearest = CAB_RATIOS.reduce((best, r, i) => (Math.abs(r - ratio) < Math.abs(CAB_RATIOS[best] - ratio) ? i : best), 0);
  const inside = lookPics.get(`${brandId}-in${nearest}`), frame = lookPics.get(`${brandId}-frame${nearest}`), door = cabDoorSprite(brandId);
  c.save();
  c.fillStyle = '#23262e'; c.fillRect(x, y, w, h); // доки картинка вантажиться
  if (inside) c.drawImage(inside, x, y, w, h);

  // На телефоні боком кабіна низька: табло ліворуч, поверхи пасажирів праворуч, місця під кабіною
  const low = h < 36, signX = low ? x + 19 : cx, signY = low ? cy - 7.5 : y - 3;
  const phones = []; // телефони, що світяться в темряві
  if (passengers.length) {
    c.save();
    c.beginPath(); c.rect(x + 1, y + 1, w - 2, h * 0.964 - 1); c.clip();
    drawCabPeople(c, low ? x + 38 : x, low ? w - 40 : w, h, low ? y + 1 : y + (look.windowed ? Math.min(14, h * 0.27) : 14), passengers, {
      t: playTime, still: reducedMotion.matches, windowed: look.windowed && !low, dark: blackoutPaused, lit: phones,
      getArrival: p => (p.toFloor === targetFloor ? arrivesIn : Infinity)
    });
    c.restore();
  }
  if (boxes) drawCabBoxes(c, x + w * 0.955, y + h * 0.955, Math.min(h * 0.4, w * 0.24));
  // Стара лампа іноді блимає
  if (brandId === 'sovlift' && power > 0.9 && !reducedMotion.matches && Math.sin(now * 24) * Math.sin(now * 7) > 0.8) { c.fillStyle = 'rgba(8,6,10,0.3)'; c.fillRect(x, y, w, h); }

  // Стулки роз'їжджаються й ховаються за рамою
  const half = w / 2, closed = half * (1 - doorProgress * 0.93);
  if (door) {
    c.save();
    c.beginPath(); c.rect(x, y, w, h); c.clip();
    c.drawImage(door, x + closed - half, y, half, h);
    c.translate(x + w - closed + half, y); c.scale(-1, 1); c.drawImage(door, 0, 0, half, h);
    c.restore();
  }
  if (frame) c.drawImage(frame, x, y, w, h);
  if (power < 1) { c.fillStyle = `rgba(4,6,16,${0.68 * (1 - power)})`; c.fillRect(x, y, w, h); }
  if (power < 0.6 && !isBroken) { // у темній кабіні обличчя освітлює екран телефона
    c.globalCompositeOperation = 'screen'; c.globalAlpha = 0.5 * (1 - power);
    for (const [px, py, r] of phones) c.drawImage(glowSprite('#8cc8ff'), px - r, py - r, r * 2, r * 2);
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  }

  if (arrivalPulse > 0.05) { c.strokeStyle = hexAlpha(look.light, arrivalPulse * 0.9); c.lineWidth = 3; c.beginPath(); c.roundRect(x - 5, y - 5, w + 10, h + 13.5, 7); c.stroke(); }
  if (isSelected) { c.strokeStyle = CREAM; c.lineWidth = 1.6; c.beginPath(); c.roundRect(x - 3.5, y - 3.5, w + 7, h + (low ? 7 : 10.6), 5); c.stroke(); } // риски місць лишаються всередині рамки

  // Табло: поверх і напрямок
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = gameFont(12.5, 800);
  fillRound(c, signX - 18, signY, 36, 15, 5, '#0d0e18');
  c.fillStyle = power > 0.5 ? AMBER : '#7d88a6';
  c.fillText(String(floorNum), signX + (dir ? 5 : 0), signY + 8.2);
  if (dir) { const ax = signX - 7, ay = signY + 7.6; c.beginPath(); c.moveTo(ax, ay - 3.6 * dir); c.lineTo(ax - 4, ay + 2.8 * dir); c.lineTo(ax + 4, ay + 2.8 * dir); c.fill(); }

  if (isBroken) { drawBrokenCab(c, x, y, w, h, brokenProg, now); c.restore(); return; }

  // Місця: риски під кабіною, зайняті світлі. Коли зайнято всі, риски бурштинові. Останні коричневі - там стоять чужі речі
  const barW = low ? w - 42 : w - 6, seat = barW / Math.max(1, capacity), barX = low ? x + 40 : x + 3, barY = low ? y + h - 1.5 : y + h + 2.2;
  const seats = capacity - boxes;
  for (let i = 0; i < capacity; i++) fillRound(c, barX + i * seat + 0.8, barY, seat - 1.6, 2.6, 1.3, i >= seats ? BOX_COLOR : i >= load ? 'rgba(255,233,207,0.24)' : load >= seats ? AMBER : '#fff6ea');

  if (blackoutPaused) {
    const pauseX = low ? x + 25 : cx, pauseY = low ? cy - 1.5 : y + 3; // пауза закриває табло, а не обличчя: стоячий ліфт і так видно де
    fillRound(c, pauseX - 25, pauseY - 7, 50, 17, 6, AMBER);
    c.fillStyle = AMBER_INK; c.font = gameFont(11, 800); c.fillText('Пауза', pauseX, pauseY + 2);
  }
  c.restore();
}

// Коробки того, хто переїжджає: дві одна на одній у правому куті. x, y - правий нижній кут, size - ширина більшої
const BOX_COLOR = '#b5793c';
function drawCabBoxes(c, x, y, size) {
  for (const [w, dx, dy] of [[size, 0, 0], [size * 0.76, size * 0.16, size * 0.78]]) {
    const h = w * 0.78, left = x - dx - w, top = y - dy - h;
    c.fillStyle = BOX_COLOR; c.fillRect(left, top, w, h);
    c.fillStyle = 'rgba(40,20,6,0.32)'; c.fillRect(left, top + h * 0.82, w, h * 0.18); c.fillRect(left + w * 0.86, top, w * 0.14, h);
    c.fillStyle = '#e7c591'; c.fillRect(left + w * 0.42, top, w * 0.16, h * 0.5);
    c.strokeStyle = 'rgba(30,14,4,0.6)'; c.lineWidth = 0.8; c.strokeRect(left + 0.4, top + 0.4, w - 0.8, h - 0.8);
  }
}

function drawBrokenCab(c, x, y, w, h, progress, now) {
  const pulse = reducedMotion.matches ? 0.6 : 0.56 + Math.sin(now * 9) * 0.14, low = h < 36, cx = x + w / 2, cy = y + h / 2 + (low ? 0 : 5), r = low ? h * 0.42 : Math.min(14, h * 0.27);
  fillRound(c, low ? x + 37 : x + 1, low ? y + 1 : y + 14, low ? w - 38 : w - 2, low ? h - 2 : h - 15, 2, `rgba(214,30,62,${pulse})`);
  fillDot(c, cx, cy, r, '#ffffff');
  c.lineWidth = 3; c.strokeStyle = '#ffd4db'; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = '#1fb978'; c.beginPath(); c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clampNum(progress, 0, 1)); c.stroke();
  c.save(); c.translate(cx - r * 0.62, cy - r * 0.62); c.scale(r * 1.24 / 24, r * 1.24 / 24); c.fillStyle = '#c11d3f'; c.fill(WRENCH_PATH); c.restore();
}
