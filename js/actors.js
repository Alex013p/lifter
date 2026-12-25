// =========================================================================
// 7b. ПАСАЖИРИ Й КАБІНИ
// =========================================================================
// Кадри в img/look/<хто>-body.webp: спокійний, дивиться на годинник, злий і шість кадрів ходьби.
// Кадр - це 1.32 на 2 метри, ступні за 3 см від низу. Файл -rim - те саме, освітлене лише кабіною справа.
const PERSON_CELL_W = 88, PERSON_CELL_H = 132;
const MOOD_COLORS = ['#1fb978', '#f0a010', '#f0435a']; // спокійний, нервує, злий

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
const TILE_GAP = 2, TILE_TOP = 7; // над портретом лишається місце для корони чи позначки
const FACE_BACKS = ['#d9e6f5', '#ffe2ad', '#ffb3bd'];

// Де стоять портрети на поверсі. Перший у черзі біля шахти. Коли тісно, черга займає весь хол, а табличка поверху меншає
function getQueueTiles(count) {
  const corridorH = layout.floorH - SLAB_H, side = corridorH < 34; // телефон боком: номер праворуч від обличчя
  const maxW = side ? 38 : Math.min(38, Math.round(corridorH * 0.62)), roomy = layout.lobbyW - 32;
  const fit = room => Math.floor((room + TILE_GAP) / Math.max(1, count)) - TILE_GAP;
  const tight = fit(roomy) < Math.min(maxW, 22), w = Math.min(maxW, fit(tight ? layout.lobbyW : roomy));
  const h = side ? corridorH - 3 : Math.min(corridorH - TILE_TOP - 2, 62);
  return { w, h, side, tight, top: corridorH - h - 2, x: i => Math.round(layout.lobbyW + 1 - w - i * (w + TILE_GAP)) };
}

// Нерухома частина портрета: тло за настроєм, обличчя, поле для номера
function queueTileSprite(p, mood, w, h, side) {
  const face = lookPics.get(`${p.arch}-face`), numH = getTileNumH(h);
  return getSprite(`tile-${p.arch}-${mood}-${w}-${h}${face ? '' : '-draft'}`, w, h, 2, c => {
    const fw = side ? Math.round(w * 0.58) : w, fh = side ? h : h - numH;
    c.beginPath(); c.roundRect(0, 0, w, h, 5); c.clip();
    c.fillStyle = mood === 2 ? '#e0243f' : p.isVip ? '#ffcf4a' : '#ffffff'; c.fillRect(0, 0, w, h);
    c.fillStyle = p.isVip && mood === 0 ? '#fff0bd' : FACE_BACKS[mood]; c.fillRect(0, 0, fw, fh);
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
  fillRound(c, x - 1, y - 1, w + 2, h + 2, 6, 'rgba(8,12,32,0.55)');
  c.drawImage(queueTileSprite(p, mood, w, h, side), x, y, w, h);

  const numH = getTileNumH(h), faceW = Math.round(w * 0.58), barW = side ? faceW : w, barY = side ? y + h - 3 : y + h - numH - 1.5;
  c.fillStyle = angry ? '#7d0d24' : '#8d97ad'; c.fillRect(x, barY, barW, 3);
  c.fillStyle = angry ? '#ffffff' : MOOD_COLORS[mood]; c.fillRect(x, barY, barW * left, 3);
  c.fillStyle = angry ? '#ffffff' : '#141c36'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `800 ${side ? 16 : Math.min(numH - 1, w)}px Manrope, sans-serif`;
  c.fillText(String(p.toFloor), side ? x + (faceW + w) / 2 : x + w / 2, side ? y + h / 2 + 1 : y + h - numH / 2 + 1.6);
}
// Корона VIP, зірочка рідкісного сусіда, скільки місць займає, більша платня
function drawPassengerTag(c, x, y, p, tile) {
  const info = ARCHETYPES[p.arch], right = x + (tile.side ? Math.round(tile.w * 0.58) : tile.w);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  if (p.isVip || info.rare) {
    const cx = tile.tight ? right - 4 : (x + right) / 2, points = p.isVip ? [[-6, 0], [-7, -7], [-3, -4], [0, -8.5], [3, -4], [7, -7], [6, 0]]
      : Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 2.6 : 6; return [Math.cos(a) * r, Math.sin(a) * r - 3.5]; });
    c.fillStyle = '#ffcf4a'; c.strokeStyle = '#5a3a00'; c.lineWidth = 0.9; c.lineJoin = 'round';
    c.beginPath(); points.forEach(([dx, dy]) => c.lineTo(cx + dx * 0.85, y + 2.5 + dy * 0.85)); c.closePath(); c.fill(); c.stroke();
  }
  const tag = info.weight > 1 ? `×${info.weight}` : p.arch === 'courier' ? '₴' : '';
  if (!tag) return;
  const tw = tag.length > 1 ? 12 : 10, tx = right - tw + (tile.tight ? 5 : 3); // у тісній черзі не закриває номера поверху
  fillRound(c, tx - 0.8, y - 5.8, tw + 1.6, 12.6, 4.6, '#3d2300'); fillRound(c, tx, y - 5, tw, 11, 4, '#ffcf4a');
  c.fillStyle = '#3d2300'; c.font = '800 8.5px Manrope, sans-serif'; c.fillText(tag, tx + tw / 2, y + 1);
}

// ---------- Кабіни ----------
// Кабіни прораховано для трьох пропорцій, гра бере найближчу. light - колір світла, glass - скло дверей
const CAB_RATIOS = [1.2, 1.6, 2.1];
const CAB_LOOKS = {
  sovlift:   { light: '#ffc27a', glass: 'rgba(255,226,170,0.10)', window: [0.2, 0.245, 0.6, 0.34] },
  huinyan:   { light: '#d8e6f5', glass: 'rgba(200,225,255,0.12)', window: [0.2, 0.245, 0.6, 0.34] },
  otis:      { light: '#8cc4ff', glass: 'rgba(190,215,240,0.16)', window: [0.035, 0.135, 0.93, 0.80] },
  schindler: { light: '#ff7078', glass: 'rgba(40,20,26,0.30)', window: [0.035, 0.135, 0.93, 0.80] },
  kone:      { light: '#4fe3d2', glass: 'rgba(90,200,230,0.14)', window: [0.035, 0.135, 0.93, 0.80] }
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
    c.fillStyle = linGrad(c, 0, y, 0, y + wh * h, 'rgba(255,255,255,0.26)', 'rgba(255,255,255,0.03)');
    c.beginPath(); c.moveTo(w * 0.42, 0); c.lineTo(w * 0.72, 0); c.lineTo(w * 0.3, h); c.lineTo(0, h); c.fill();
    c.beginPath(); c.moveTo(w * 0.80, 0); c.lineTo(w * 0.86, 0); c.lineTo(w * 0.44, h); c.lineTo(w * 0.38, h); c.fill();
    c.restore();
    c.drawImage(pic, 0, 0);
    c.fillStyle = 'rgba(3,5,14,0.55)'; c.fillRect(w - 1.6, 0, 1.6, h); // щілина між стулками
  });
}

function drawElevatorCab(c, brandId, cx, cy, w, h, opts) {
  const { doorProgress = 0, floorNum = 1, dir = 0, passengers = [], isBroken = false, brokenProg = 0, arrivalPulse = 0, isSelected = false,
    blackoutPaused = false, power = 1, load = 0, capacity = 0, now = 0 } = opts;
  const x = cx - w / 2, y = cy - h / 2, look = CAB_LOOKS[brandId], ratio = w / h;
  const nearest = CAB_RATIOS.reduce((best, r, i) => (Math.abs(r - ratio) < Math.abs(CAB_RATIOS[best] - ratio) ? i : best), 0);
  const inside = lookPics.get(`${brandId}-in${nearest}`), frame = lookPics.get(`${brandId}-frame${nearest}`), door = cabDoorSprite(brandId);
  c.save();
  c.fillStyle = '#23262e'; c.fillRect(x, y, w, h); // доки картинка вантажиться
  if (inside) c.drawImage(inside, x, y, w, h);

  const meter = h / 2.36 * 1.02, pw = 1.32 * meter, ph = 2 * meter, shown = Math.min(passengers.length, 6), step = Math.min(meter * 0.62, (w - meter * 0.8) / Math.max(1, shown));
  for (let i = 0; i < shown; i++) {
    const px = cx + (i - (shown - 1) / 2) * step, frameNo = getMood(passengers[i]);
    c.globalAlpha = 0.45; c.drawImage(glowSprite('#05070f'), px - 0.42 * meter, y + h * 0.90, 0.84 * meter, 0.2 * meter); c.globalAlpha = 1;
    c.drawImage(personSprite(passengers[i].arch, frameNo), px - pw / 2, y + h * 0.965 - ph, pw, ph);
  }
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

  if (arrivalPulse > 0.05) { c.strokeStyle = hexAlpha(look.light, arrivalPulse * 0.9); c.lineWidth = 3; c.beginPath(); c.roundRect(x - 5, y - 5, w + 10, h + 10, 7); c.stroke(); }
  if (isSelected) { c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.beginPath(); c.roundRect(x - 3.5, y - 3.5, w + 7, h + 7, 5); c.stroke(); }

  // Табло: поверх і напрямок
  // На телефоні боком кабіна низька: табло ліворуч, пасажири праворуч, місця під кабіною
  const low = h < 36, signX = low ? x + 19 : cx, signY = low ? cy - 7.5 : y - 1, dotsY = low ? y + h - 0.6 : y + 14.8;
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '800 12px Manrope, sans-serif';
  fillRound(c, signX - 17, signY, 34, 15, 5, '#0a1024');
  c.fillStyle = power > 0.5 ? lighten(look.light, 0.35) : '#7d88a6';
  c.fillText(String(floorNum), signX + (dir ? 5 : 0), signY + 8.2);
  if (dir) { const ax = signX - 7, ay = signY + 7.6; c.beginPath(); c.moveTo(ax, ay - 3.6 * dir); c.lineTo(ax - 4, ay + 2.8 * dir); c.lineTo(ax + 4, ay + 2.8 * dir); c.fill(); }

  if (isBroken) { drawBrokenCab(c, x, y, w, h, brokenProg, now); c.restore(); return; }

  // Зайняті місця. Коли всі зайнято, крапки жовті
  const gap = Math.min(7, (w - 14) / Math.max(1, capacity));
  fillRound(c, cx - gap * capacity / 2 - 2, dotsY, gap * capacity + 4, 7.6, 3.8, 'rgba(6,9,22,0.62)');
  for (let i = 0; i < capacity; i++) fillDot(c, cx + (i - (capacity - 1) / 2) * gap, dotsY + 3.8, 2.1, i >= load ? 'rgba(255,255,255,0.28)' : load >= capacity ? '#ffcf4a' : '#ffffff');

  if (blackoutPaused) {
    const pauseX = low ? x + 25 : cx, pauseY = low ? cy - 1.5 : cy; // боком пауза закриває табло: стоячий ліфт і так видно де
    fillRound(c, pauseX - 25, pauseY - 7, 50, 17, 7, '#ffcf4a');
    c.fillStyle = '#3d2300'; c.font = '800 11px Manrope, sans-serif'; c.fillText('ПАУЗА', pauseX, pauseY + 2);
  }

  // Куди їдуть пасажири
  const dests = [...new Set(passengers.map(p => p.toFloor))].sort((a, b) => a - b), chipW = 17;
  const fit = Math.max(1, Math.floor((w - (low ? blackoutPaused ? 54 : 40 : 2)) / (chipW + 2)));
  const chips = dests.length > fit ? [...dests.slice(0, fit - 1), `+${dests.length - fit + 1}`] : dests;
  c.font = '800 12px Manrope, sans-serif';
  chips.forEach((label, i) => {
    const chipX = low ? x + w - 2 - (chips.length - i) * (chipW + 2) : cx + (i - (chips.length - 1) / 2) * (chipW + 2) - chipW / 2, chipY = low ? cy - 7.5 : y + h - 9;
    fillRound(c, chipX, chipY, chipW, 15, 5, '#ffffff');
    c.fillStyle = '#141c36'; c.fillText(String(label), chipX + chipW / 2, chipY + 8.2);
  });
  c.restore();
}

function drawBrokenCab(c, x, y, w, h, progress, now) {
  const pulse = reducedMotion.matches ? 0.6 : 0.56 + Math.sin(now * 9) * 0.14, low = h < 36, cx = x + w / 2, cy = y + h / 2 + (low ? 0 : 5), r = low ? h * 0.42 : Math.min(14, h * 0.27);
  fillRound(c, low ? x + 37 : x + 1, low ? y + 1 : y + 14, low ? w - 38 : w - 2, low ? h - 2 : h - 15, 2, `rgba(214,30,62,${pulse})`);
  fillDot(c, cx, cy, r, '#ffffff');
  c.lineWidth = 3; c.strokeStyle = '#ffd4db'; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = '#1fb978'; c.beginPath(); c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clampNum(progress, 0, 1)); c.stroke();
  c.save(); c.translate(cx - r * 0.62, cy - r * 0.62); c.scale(r * 1.24 / 24, r * 1.24 / 24); c.fillStyle = '#c11d3f'; c.fill(WRENCH_PATH); c.restore();
}
