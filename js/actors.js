// =========================================================================
// 7b. ПАСАЖИРИ Й КАБІНИ
// =========================================================================
const PERSON_W = 40, PERSON_H = 60; // розмір заготовки, ступні внизу посередині
const PERSON_SKIN = { manager: '#f0c19c', grandma: '#f3cdb0', student: '#d99a6c', courier: '#e8b089', fashionista: '#f5cfae', builder: '#c98d62', vip: '#ecb98f' };
const PERSON_COAT = {
  manager: ['#5a7fd6', '#2c4796'], grandma: ['#c58be8', '#7b45ab'], student: ['#58cdf5', '#1d82c4'], courier: ['#ffb14a', '#ec6a12'],
  fashionista: ['#ff8fc0', '#d63a83'], builder: ['#ffe066', '#e2a50f'], vip: ['#4a4f6b', '#1c2036']
};
const PERSON_LEGS = { grandma: '#7d5b4b', builder: '#4f6b9c', fashionista: '#f5cfae' };
const PERSON_HAIR = { manager: '#4a3020', student: '#2b2233', fashionista: '#7d4726', vip: '#2a2430' };
const MOOD_COLORS = ['#1fb978', '#f0a010', '#f0435a']; // спокійний, нервує, злий

function drawPersonShape(c, a, mood) {
  const [coatHi, coatLo] = PERSON_COAT[a], skin = PERSON_SKIN[a];
  const coat = linGrad(c, 10, -34, -8, -10, coatHi, coatLo), legs = PERSON_LEGS[a] || '#39425f';
  const poly = (fill, ...pts) => { c.fillStyle = fill; c.beginPath(); pts.forEach(([x, y]) => c.lineTo(x, y)); c.fill(); };

  // Те, що за спиною
  if (a === 'courier') { fillRound(c, -17, -36, 14, 23, 4, linGrad(c, -4, -36, -17, -14, '#ffe27a', '#e6a200')); fillRound(c, -17, -28, 14, 2, 1, 'rgba(120,70,0,0.35)'); }
  if (a === 'student') fillRound(c, -13, -31, 9, 17, 4, '#3b4a86');

  // Ноги й взуття
  fillRound(c, -6.5, -13, 5.4, 12, 2, legs); fillRound(c, 1.1, -13, 5.4, 12, 2, legs);
  fillRound(c, -7.5, -3.6, 7.4, 3.6, 1.8, '#1b2138'); fillRound(c, 0.6, -3.6, 7.4, 3.6, 1.8, '#1b2138');

  // Одяг
  if (a === 'fashionista') {
    c.fillStyle = coat; c.beginPath(); c.moveTo(-6, -31); c.quadraticCurveTo(0, -34, 6, -31); c.lineTo(11, -10); c.quadraticCurveTo(0, -7, -11, -10); c.fill();
  } else if (a === 'grandma') {
    c.fillStyle = coat; c.beginPath(); c.moveTo(-7, -31); c.quadraticCurveTo(0, -34, 7, -31); c.quadraticCurveTo(12, -18, 11, -7); c.lineTo(-11, -7); c.quadraticCurveTo(-12, -18, -7, -31); c.fill();
  } else fillRound(c, -9.5, -32, 19, 21, 7, coat);
  fillRound(c, -12, -30, 5, 14, 2.5, coatLo); fillRound(c, 7.2, -30, 5, 14, 2.5, coatHi);
  fillDot(c, -9.6, -15.5, 2.4, skin); fillDot(c, 9.7, -15.5, 2.4, skin);

  if (a === 'manager') {
    poly('#ffffff', [-3.6, -32], [3.6, -32], [0, -23]); fillRound(c, -1.3, -31, 2.6, 9, 1, '#ff5470');
    fillRound(c, 6, -14, 11, 8, 2, '#7d4a22'); fillRound(c, 9.5, -15.6, 4, 2, 1, '#4f2d12');
  } else if (a === 'vip') {
    poly('#ffffff', [-3.8, -32], [3.8, -32], [0, -22]); poly('#ffc83f', [0, -28], [-4, -30.4], [-4, -25.6], [4, -30.4], [4, -25.6]);
  } else if (a === 'builder') {
    fillRound(c, -9.5, -23, 19, 2.6, 1, '#ffffff'); fillRound(c, -9.5, -17.5, 19, 2.6, 1, '#ffffff');
  } else if (a === 'grandma') {
    fillRound(c, 6.5, -13, 10, 11, 2.5, linGrad(c, 0, -13, 0, -2, '#7fd58a', '#2f9a55')); fillDot(c, 10, -13.4, 2.4, '#ff7a59'); fillDot(c, 13.6, -13.6, 2.2, '#ffd23f');
  } else if (a === 'fashionista') {
    fillRound(c, 7, -14, 9, 7.5, 2.4, linGrad(c, 0, -14, 0, -7, '#ffe08a', '#eaa31c'));
  }

  // Голова й зачіска
  if (a === 'fashionista') fillRound(c, -8.6, -46, 17.2, 17, 7, '#6a3a1e');
  fillDot(c, 0, -38.5, 7.8, linGrad(c, 6, -46, -6, -30, lighten(skin, 0.28), skin));
  if (PERSON_HAIR[a]) { c.fillStyle = PERSON_HAIR[a]; c.beginPath(); c.arc(0, -39.6, 8.3, Math.PI * 0.98, Math.PI * 2.02); c.quadraticCurveTo(3, -43.4, -8.2, -39.2); c.fill(); }
  if (a === 'grandma') {
    c.fillStyle = linGrad(c, 0, -48, 0, -34, '#ff8a80', '#d8434f'); c.beginPath(); c.arc(0, -38.8, 8.8, Math.PI * 0.9, Math.PI * 2.1); c.quadraticCurveTo(0, -45.4, -8.4, -36.2); c.fill();
    for (const x of [-4, 0, 4]) fillDot(c, x, -45.2 + Math.abs(x) * 0.3, 0.9, '#ffffff');
  } else if (a === 'courier' || a === 'builder') {
    const [hi, lo] = a === 'builder' ? ['#fff1a0', '#f0b400'] : ['#ff9a4a', '#dd4f0a'];
    c.fillStyle = linGrad(c, 4, -49, -4, -40, hi, lo); c.beginPath(); c.arc(0, -40, 8.8, Math.PI, 0); c.fill(); fillRound(c, -10, -41, a === 'builder' ? 20 : 21.5, 2.6, 1.3, lo);
  } else if (a === 'student') {
    c.strokeStyle = '#f4f7ff'; c.lineWidth = 1.8; c.beginPath(); c.arc(0, -39, 9.2, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
    fillRound(c, -10.6, -41, 3.8, 6.4, 1.8, '#ff5f7a'); fillRound(c, 6.8, -41, 3.8, 6.4, 1.8, '#ff5f7a');
  } else if (a === 'vip') {
    poly(linGrad(c, 0, -55, 0, -46, '#fff0a6', '#f2ab12'), [-7, -46], [-8, -54], [-3.6, -50.4], [0, -56], [3.6, -50.4], [8, -54], [7, -46]);
  }

  // Обличчя
  if (a === 'vip') { fillRound(c, -6.4, -40.4, 5.8, 3.6, 1.6, '#161a2c'); fillRound(c, 0.6, -40.4, 5.8, 3.6, 1.6, '#161a2c'); }
  else { fillDot(c, -2.7, -38, 1.15, '#23273c'); fillDot(c, 2.9, -38, 1.15, '#23273c'); }
  c.strokeStyle = '#8a3c34'; c.lineWidth = 1.2; c.lineCap = 'round';
  c.beginPath();
  if (mood === 2) c.arc(0, -31.6, 2.3, Math.PI * 1.15, Math.PI * 1.85);
  else if (mood === 1) { c.moveTo(-1.8, -33.8); c.lineTo(1.8, -33.8); }
  else c.arc(0, -35.6, 2.5, Math.PI * 0.15, Math.PI * 0.85);
  c.stroke();
  if (mood === 2 && a !== 'vip') { c.strokeStyle = '#4a2a26'; c.beginPath(); c.moveTo(-4.4, -41.4); c.lineTo(-1.6, -40.2); c.moveTo(4.6, -41.4); c.lineTo(1.8, -40.2); c.stroke(); }
}

function personSprite(arch, mood) {
  return getSprite(`person-${arch}-${mood}`, PERSON_W, PERSON_H, 2.1, c => { c.translate(PERSON_W / 2, PERSON_H - 1); drawPersonShape(c, arch, mood); });
}
function personShadowSprite(arch) {
  return getSprite(`shadow-${arch}`, PERSON_W, PERSON_H, 1, c => {
    c.drawImage(personSprite(arch, 0), 0, 0, PERSON_W, PERSON_H);
    c.globalCompositeOperation = 'source-in'; c.fillStyle = '#0a0d20'; c.fillRect(0, 0, PERSON_W, PERSON_H);
  });
}
// Світла кромка з боку кабіни
function personRimSprite(arch, color) {
  return getSprite(`rim-${arch}-${color}`, PERSON_W, PERSON_H, 2.1, c => {
    const body = personSprite(arch, 0);
    c.drawImage(body, 0, 0, PERSON_W, PERSON_H);
    c.globalCompositeOperation = 'source-in'; c.fillStyle = lighten(color, 0.35); c.fillRect(0, 0, PERSON_W, PERSON_H);
    c.globalCompositeOperation = 'destination-out'; c.drawImage(body, -2.2, 0.6, PERSON_W, PERSON_H);
  });
}
function getPersonScale() { return clampNum((layout.floorH - SLAB_H) * 0.0124, 0.56, 1.02); }
function getMood(p) { const r = p.patience / p.maxPatience; return r > 0.5 ? 0 : r > 0.25 ? 1 : 2; }

// opts: isWalking, walkPhase, jumpH, badgeShift, alpha і lit - найяскравіша кабіна поруч { power, color, dy }
function drawPassenger(c, x, floor, p, now, { isWalking = false, walkPhase = 0, jumpH = 0, badgeShift = 0, alpha = 1, lit = null, shadow = 0 } = {}) {
  const topY = layout.roofH + (NUM_FLOORS - floor) * layout.floorH, bottomY = topY + layout.floorH - SLAB_H;
  const sc = getPersonScale(), w = PERSON_W * sc, h = PERSON_H * sc, mood = getMood(p), still = reducedMotion.matches;
  let bob = 0, sway = 0;
  if (isWalking) { bob = Math.abs(Math.sin(walkPhase)) * -2.2 * sc - jumpH; sway = Math.sin(walkPhase) * 0.05; }
  else if (!still) bob = mood === 2 ? Math.abs(Math.sin(now * 14 + p.bobPhase)) * -2 * sc : Math.sin(now * 2.6 + p.bobPhase) * 0.5 * sc;

  const power = lit ? lit.power : 0;
  if (shadow > 0.03 && x < getShaftX(0)) { // тінь на стіні рухається разом із кабіною
    c.save();
    c.beginPath(); c.rect(0, topY, getShaftX(0), layout.floorH - SLAB_H); c.clip();
    c.globalAlpha = Math.min(0.55, shadow) * alpha;
    c.drawImage(personShadowSprite(p.arch), x - w / 2 - 5 - power * 9, bottomY - h * 1.06 + (lit ? lit.dy * 16 * power : 0), w * 1.08, h * 1.08);
    c.restore();
  }
  c.globalAlpha = 0.34 * alpha; c.fillStyle = '#060a1c';
  c.beginPath(); c.ellipse(x, bottomY + 0.6, 9 * sc, 2.2 * sc, 0, 0, Math.PI * 2); c.fill();
  c.globalAlpha = alpha;

  c.save();
  c.translate(x, bottomY + 1 + bob); if (sway) c.rotate(sway);
  c.drawImage(personSprite(p.arch, mood), -w / 2, -h, w, h);
  if (power > 0.05) { c.globalAlpha = Math.min(1, power * 1.1) * alpha; c.drawImage(personRimSprite(p.arch, lit.color), -w / 2, -h, w, h); }
  c.restore();
  c.globalAlpha = 1;
  if (!isWalking) drawPassengerBadge(c, x, Math.max(topY + 11.5, bottomY - (p.isVip ? 58 : 51) * sc - 8.5 + bob + badgeShift), p, mood);
}

// Куди їде й скільки ще чекатиме. Настрій видно і з кільця, і з обличчя
function drawPassengerBadge(c, x, y, p, mood) {
  const r = 9.5, left = clampNum(p.patience / p.maxPatience, 0, 1);
  fillDot(c, x, y, r + 1.6, 'rgba(8,12,32,0.3)'); fillDot(c, x, y, r, '#ffffff');
  c.lineWidth = 2.6; c.lineCap = 'butt';
  c.strokeStyle = '#d5dbe8'; c.beginPath(); c.arc(x, y, r - 0.8, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = MOOD_COLORS[mood]; c.beginPath(); c.arc(x, y, r - 0.8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); c.stroke();
  c.fillStyle = '#141c36'; c.font = '800 12px Manrope, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(String(p.toFloor), x, y + 0.7);
  const tag = p.arch === 'builder' ? '×2' : p.arch === 'courier' ? '₴' : ''; // займає два місця, платить більше
  if (!tag) return;
  const tw = tag.length > 1 ? 15 : 11;
  fillRound(c, x + 6, y + 2.5, tw, 11, 4, '#ffcf4a');
  c.fillStyle = '#3d2300'; c.font = '800 9px Manrope, sans-serif'; c.fillText(tag, x + 6 + tw / 2, y + 8.5);
}

// ---------- Кабіни ----------
// inner - стіни кабіни, door - стулки (верх і низ), frame - рама, light - колір світла
const CAB_LOOKS = {
  sovlift:   { inner: ['#e0a566', '#8a5226'], door: ['rgba(122,138,92,0.82)', 'rgba(84,98,60,0.86)'], frame: ['#c9b98a', '#6f6138'], light: '#ffc766' },
  huinyan:   { inner: ['#d3dbe4', '#7f8b99'], door: ['rgba(176,188,200,0.72)', 'rgba(112,124,138,0.76)'], frame: ['#dfe6ee', '#66717f'], light: '#d3e8ff' },
  otis:      { inner: ['#eef4fb', '#8c9db6'], door: ['rgba(224,236,250,0.34)', 'rgba(120,146,182,0.40)'], frame: ['#ffffff', '#8597b4'], light: '#62b8ff' },
  schindler: { inner: ['#5b4a58', '#231a26'], door: ['rgba(60,40,52,0.36)', 'rgba(24,16,26,0.46)'], frame: ['#ff9aa8', '#7e2338'], light: '#ff6f80' },
  kone:      { inner: ['#1b4f7a', '#0b1c40'], door: ['rgba(120,235,255,0.20)', 'rgba(60,140,230,0.26)'], frame: ['#c9fbff', '#2f86c9'], light: '#38f0d8' }
};
const WRENCH_PATH = new Path2D('M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z');
const CAB_SCALE = 2;

function cabBackSprite(brandId, w, h) {
  return getSprite(`cabBack-${brandId}-${w}-${h}`, w, h, CAB_SCALE, c => {
    const [hi, lo] = CAB_LOOKS[brandId].inner;
    c.beginPath(); c.roundRect(0, 0, w, h, 9); c.clip();
    c.fillStyle = linGrad(c, 0, 0, 0, h, lighten(hi, 0.3), hi, lo); c.fillRect(0, 0, w, h);
    if (brandId === 'sovlift') { // дошки й дзеркало
      c.fillStyle = 'rgba(80,38,8,0.28)'; for (let x = 10; x < w; x += 13) c.fillRect(x, 0, 1.2, h);
      fillRound(c, w * 0.32, h * 0.3, w * 0.36, h * 0.3, 3, 'rgba(255,244,214,0.4)');
    } else if (brandId === 'huinyan') { // оцинковані панелі й жовта смуга
      c.fillStyle = 'rgba(40,52,68,0.25)'; for (const x of [w / 3, w * 2 / 3]) c.fillRect(x, 0, 1.2, h);
      c.fillStyle = '#ffcf3f'; c.fillRect(0, h * 0.62, w, 2.4);
    } else if (brandId === 'otis') { // поручень
      fillRound(c, 6, h * 0.56, w - 12, 3, 1.5, '#ffffff'); fillRound(c, 6, h * 0.56 + 3, w - 12, 1.5, 0.7, 'rgba(30,50,90,0.35)');
    } else if (brandId === 'schindler') { // світні колони
      for (const x of [5, w - 9]) { fillRound(c, x, 6, 4, h - 14, 2, linGrad(c, 0, 0, 0, h, '#ff8a6a', '#ff3d63')); }
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.55; c.drawImage(glowSprite('#ff3d63'), -w * 0.4, 0, w * 0.8, h); c.drawImage(glowSprite('#ff3d63'), w * 0.6, 0, w * 0.8, h);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    } else { // північне сяйво
      c.globalCompositeOperation = 'lighter'; c.drawImage(glowSprite('#38f0d8'), -w * 0.3, h * 0.1, w, h * 1.1); c.drawImage(glowSprite('#a05bff'), w * 0.35, -h * 0.1, w, h * 1.1);
      c.globalCompositeOperation = 'source-over';
    }
    c.fillStyle = linGrad(c, 0, h - 7, 0, h, 'rgba(255,255,255,0.28)', 'rgba(0,0,0,0.3)'); c.fillRect(0, h - 7, w, 7);
  });
}
function cabDoorSprite(brandId, w, h) {
  return getSprite(`cabDoor-${brandId}-${w}-${h}`, w, h, CAB_SCALE, c => {
    c.fillStyle = linGrad(c, 0, 0, w, h, ...CAB_LOOKS[brandId].door); c.fillRect(0, 0, w, h);
    if (brandId === 'sovlift' || brandId === 'huinyan') { // віконце
      const x = w * 0.24, y = h * 0.32, ww = w * 0.52, wh = h * 0.34;
      c.clearRect(x, y, ww, wh); c.fillStyle = 'rgba(255,240,200,0.16)'; c.fillRect(x, y, ww, wh);
      c.strokeStyle = 'rgba(40,46,34,0.7)'; c.strokeRect(x, y, ww, wh);
    }
    c.fillStyle = 'rgba(255,255,255,0.34)';
    c.beginPath(); c.moveTo(w * 0.5, 0); c.lineTo(w * 0.78, 0); c.lineTo(w * 0.3, h); c.lineTo(w * 0.02, h); c.fill();
    c.fillStyle = 'rgba(10,16,36,0.4)'; c.fillRect(0, 0, 1, h); c.fillRect(w - 1, 0, 1, h);
  });
}
function cabFrontSprite(brandId, w, h) { // рама й глянець, на 6 px більша за кабіну з кожного боку
  return getSprite(`cabFront-${brandId}-${w}-${h}`, w + 12, h + 12, CAB_SCALE, c => {
    const [hi, lo] = CAB_LOOKS[brandId].frame;
    c.translate(6, 6);
    c.lineWidth = 4; c.strokeStyle = linGrad(c, w, 0, 0, h, hi, lo, hi); c.beginPath(); c.roundRect(0, 0, w, h, 9); c.stroke();
    c.lineWidth = 1; c.strokeStyle = 'rgba(8,12,30,0.5)'; c.beginPath(); c.roundRect(-2.4, -2.4, w + 4.8, h + 4.8, 11); c.stroke();
    c.save();
    c.beginPath(); c.roundRect(2, 2, w - 4, h - 4, 7); c.clip();
    c.fillStyle = linGrad(c, 0, 0, 0, h * 0.5, 'rgba(255,255,255,0.5)', 'rgba(255,255,255,0.03)');
    c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); c.lineTo(w, h * 0.2); c.quadraticCurveTo(w * 0.5, h * 0.34, 0, h * 0.5); c.fill();
    c.restore();
    fillRound(c, 8, -1.4, w - 16, 1.4, 1, 'rgba(255,255,255,0.85)');
  });
}

function drawElevatorCab(c, brandId, cx, cy, w, h, opts) {
  const { doorProgress = 0, floorNum = 1, dir = 0, passengers = [], isBroken = false, brokenProg = 0, arrivalPulse = 0, isSelected = false,
    blackoutPaused = false, power = 1, load = 0, capacity = 0, now = 0 } = opts;
  const x = cx - w / 2, y = cy - h / 2, look = CAB_LOOKS[brandId];
  // Під час зсуву екрана ширина міняється щокадру, тому заготовки кроком 8 px, а не на кожен піксель
  const sw = Math.max(8, Math.round(w / 8) * 8), sh = Math.max(8, Math.round(h / 4) * 4);
  // Стара лампа іноді блимає
  const flicker = brandId === 'sovlift' && !reducedMotion.matches && Math.sin(now * 24) * Math.sin(now * 7) > 0.72 ? 0.5 : 1;
  c.save();

  c.drawImage(cabBackSprite(brandId, sw, sh), x, y, w, h);
  c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.62 * power * flicker;
  c.drawImage(lampConeSprite(), x + w * 0.08, y + 2, w * 0.84, h - 6);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;

  const shown = Math.min(passengers.length, 6), sc = getPersonScale() * 0.92, step = Math.min(18, (w - 26) / Math.max(1, shown));
  for (let i = 0; i < shown; i++) {
    c.drawImage(personSprite(passengers[i].arch, getMood(passengers[i])), cx + (i - (shown - 1) / 2) * step - PERSON_W / 2 * sc, y + h - 4 - PERSON_H * sc, PERSON_W * sc, PERSON_H * sc);
  }

  // Стулки роз'їжджаються й ховаються за рамою
  const half = w / 2, closed = half * (1 - doorProgress * 0.9), door = cabDoorSprite(brandId, sw / 2, sh);
  c.save();
  c.beginPath(); c.roundRect(x, y, w, h, 9); c.clip();
  c.drawImage(door, x + closed - half, y, half, h);
  c.translate(x + w - closed + half, y); c.scale(-1, 1); c.drawImage(door, 0, 0, half, h);
  c.restore();
  if (power < 1) fillRound(c, x, y, w, h, 9, `rgba(4,7,20,${0.62 * (1 - power)})`);
  c.drawImage(cabFrontSprite(brandId, sw, sh), x - 6 * w / sw, y - 6 * h / sh, w + 12 * w / sw, h + 12 * h / sh);

  if (arrivalPulse > 0.05) { c.strokeStyle = hexAlpha(look.light, arrivalPulse * 0.9); c.lineWidth = 3; c.beginPath(); c.roundRect(x - 5, y - 5, w + 10, h + 10, 13); c.stroke(); }
  if (isSelected) { c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.beginPath(); c.roundRect(x - 4, y - 4, w + 8, h + 8, 12); c.stroke(); }

  // Табло: поверх і напрямок
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '800 12px Manrope, sans-serif';
  fillRound(c, cx - 17, y - 1, 34, 15, 5, '#0a1024');
  c.fillStyle = power > 0.5 ? lighten(look.light, 0.35) : '#7d88a6';
  c.fillText(String(floorNum), cx + (dir ? 5 : 0), y + 7.2);
  if (dir) { const ax = cx - 7, ay = y + 6.6; c.beginPath(); c.moveTo(ax, ay - 3.6 * dir); c.lineTo(ax - 4, ay + 2.8 * dir); c.lineTo(ax + 4, ay + 2.8 * dir); c.fill(); }

  if (isBroken) { drawBrokenCab(c, x, y, w, h, brokenProg, now); c.restore(); return; }

  // Зайняті місця. Коли всі зайнято, крапки жовті
  const gap = Math.min(7, (w - 14) / Math.max(1, capacity));
  for (let i = 0; i < capacity; i++) fillDot(c, cx + (i - (capacity - 1) / 2) * gap, y + 18.5, 2.3, i >= load ? 'rgba(10,16,36,0.5)' : load >= capacity ? '#ffcf4a' : '#ffffff');

  if (blackoutPaused) {
    fillRound(c, cx - 25, cy - 7, 50, 17, 7, '#ffcf4a');
    c.fillStyle = '#3d2300'; c.font = '800 11px Manrope, sans-serif'; c.fillText('ПАУЗА', cx, cy + 2);
  }

  // Куди їдуть пасажири
  const dests = [...new Set(passengers.map(p => p.toFloor))].sort((a, b) => a - b), chipW = 17;
  const fit = Math.max(1, Math.floor((w - 2) / (chipW + 2)));
  const chips = dests.length > fit ? [...dests.slice(0, fit - 1), `+${dests.length - fit + 1}`] : dests;
  c.font = '800 12px Manrope, sans-serif';
  chips.forEach((label, i) => {
    const chipX = cx + (i - (chips.length - 1) / 2) * (chipW + 2) - chipW / 2, chipY = y + h - 9;
    fillRound(c, chipX, chipY, chipW, 15, 5, '#ffffff');
    c.fillStyle = '#141c36'; c.fillText(String(label), chipX + chipW / 2, chipY + 8.2);
  });
  c.restore();
}

function drawBrokenCab(c, x, y, w, h, progress, now) {
  const pulse = reducedMotion.matches ? 0.6 : 0.56 + Math.sin(now * 9) * 0.14, cx = x + w / 2, cy = y + h / 2 + 5, r = Math.min(14, h * 0.27);
  fillRound(c, x + 1, y + 14, w - 2, h - 15, [0, 0, 8, 8], `rgba(214,30,62,${pulse})`);
  fillDot(c, cx, cy, r, '#ffffff');
  c.lineWidth = 3; c.strokeStyle = '#ffd4db'; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = '#1fb978'; c.beginPath(); c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clampNum(progress, 0, 1)); c.stroke();
  c.save(); c.translate(cx - r * 0.62, cy - r * 0.62); c.scale(r * 1.24 / 24, r * 1.24 / 24); c.fillStyle = '#c11d3f'; c.fill(WRENCH_PATH); c.restore();
}
