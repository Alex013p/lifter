// =========================================================================
// 7a. ОСВІТЛЕННЯ, ЗАГОТОВЛЕНІ КАРТИНКИ Й НЕРУХОМЕ ТЛО БУДИНКУ
// =========================================================================
// Як тут улаштоване світло. Будинок намальовано один раз для кожної пори дня, а гра лише плавно
// змішує дві сусідні картинки. Світло від кабін і ламп - теж готові картинки, які додаються зверху.
// Тому в кадрі немає розмиття, а гра лишається плавною на звичайному телефоні.
const SLAB_H = 7;
const LAMP_LIGHT = '#ffd98c';

// Фарба панелей у під'їзді, своя на кожному поверсі
const FLOOR_PAINT = ['#4f9d8f', '#4d86b8', '#c98a4b', '#6f9a5b', '#8a78b8', '#3f8fa8', '#c0708a', '#5b8fd0'];
const DOOR_WOOD = ['#a8623a', '#7a4a86', '#3f6f8f', '#8a4438', '#4d7a55', '#a37a35', '#5a5a8c'];

// light: денна тема, дерево й метал світлі, а панелі гри білі.
// dark, lamp, spill, glow: наскільки темний порожній поверх і яке сильне світло ламп, кабін у коридорі та кабін у шахті
const SKY_THEMES = [
  { // ранок
    light: true, sky: ['#6fa9e8', '#f6c9b4', '#ffe3b8'], city: '#9db0d4', cityLights: 0.1, stars: 0,
    wall: '#f4e4d3', tint: '#e7b59a', tintK: 0.22, slab: '#c9b8ae', slabHi: '#fff4e6', shaft: ['#43506f', '#5f6f94'],
    beam: '#ffd9a0', beamA: 0.62, beamSlope: 1.5, soil: ['#8d7468', '#5b4740'],
    dark: 0.16, lamp: 0.22, spill: 0.30, glow: 0.45
  },
  { // день
    light: true, sky: ['#3f97f0', '#8fcbfb', '#dff3ff'], city: '#a9c8e8', cityLights: 0, stars: 0,
    wall: '#f7f8f6', tint: '#9fc4e6', tintK: 0.12, slab: '#c3ccd8', slabHi: '#ffffff', shaft: ['#40557c', '#6480ab'],
    beam: '#fffbe8', beamA: 0.70, beamSlope: 0.8, soil: ['#8a7a6b', '#5d4d42'],
    dark: 0.10, lamp: 0.16, spill: 0.26, glow: 0.40
  },
  { // вечір
    light: false, sky: ['#4a3b8f', '#e0668a', '#ffb066'], city: '#5a3f77', cityLights: 0.75, stars: 0.15,
    wall: '#e2a58c', tint: '#7a3f63', tintK: 0.46, slab: '#8a5f6d', slabHi: '#ffd0a6', shaft: ['#2a1f42', '#4a3560'],
    beam: '#ff9a4d', beamA: 0.60, beamSlope: 2.0, soil: ['#5b3e48', '#33222f'],
    dark: 0.34, lamp: 0.50, spill: 0.55, glow: 0.75
  },
  { // ніч
    light: false, sky: ['#060a20', '#142254', '#33427c'], city: '#111a3c', cityLights: 1, stars: 1,
    wall: '#49587f', tint: '#18234a', tintK: 0.64, slab: '#3a4770', slabHi: '#8fa6dc', shaft: ['#070b1a', '#141d3a'],
    beam: '#8fb4ff', beamA: 0.16, beamSlope: 1.1, soil: ['#2a2b42', '#14152a'],
    dark: 0.52, lamp: 0.72, spill: 0.80, glow: 1.0
  }
];

const reducedMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

function clampNum(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function lerpNum(a, b, t) { return a + (b - a) * t; }
function hexToRgb(hex) { return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); }
function mixHex(a, b, t) {
  const to = hexToRgb(b);
  return '#' + hexToRgb(a).map((v, i) => Math.round(lerpNum(v, to[i], t)).toString(16).padStart(2, '0')).join('');
}
function lighten(hex, t) { return mixHex(hex, '#ffffff', t); }
function darken(hex, t) { return mixHex(hex, '#000000', t); }
function hexAlpha(hex, a) { return `rgba(${hexToRgb(hex).join()},${a})`; }

// Лінійний градієнт. Кольори йдуть рівномірно або парами [місце, колір]
function linGrad(c, x0, y0, x1, y1, ...stops) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((s, i) => (Array.isArray(s) ? g.addColorStop(s[0], s[1]) : g.addColorStop(i / (stops.length - 1), s)));
  return g;
}
function fillRound(c, x, y, w, h, r, fill) { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); }
function fillDot(c, x, y, r, fill) { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }

// ---------- Заготовлені картинки ----------
const spriteCache = new Map();

function paintOffscreen(w, h, scale, draw) {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.ceil(w * scale));
  cv.height = Math.max(1, Math.ceil(h * scale));
  const c = cv.getContext('2d');
  c.scale(scale, scale);
  draw(c);
  return cv;
}
function getSprite(key, w, h, scale, draw) {
  let s = spriteCache.get(key);
  if (!s) {
    if (spriteCache.size > 400) spriteCache.clear();
    s = paintOffscreen(w, h, scale, draw);
    spriteCache.set(key, s);
  }
  return s;
}

// М'яка куля світла
function glowSprite(color) {
  return getSprite(`glow${color}`, 128, 128, 1, c => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, a] of [[0, 1], [0.2, 0.72], [0.45, 0.32], [0.7, 0.1], [1, 0]]) g.addColorStop(at, hexAlpha(color, a));
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  });
}
// Світло, що падає в коридор з боку шахти
function sideLightSprite(color) {
  return getSprite(`side${color}`, 128, 64, 1, c => {
    c.fillStyle = linGrad(c, 128, 0, 0, 0, [0, hexAlpha(color, 0.95)], [0.3, hexAlpha(color, 0.5)], [0.7, hexAlpha(color, 0.14)], [1, hexAlpha(color, 0)]);
    c.fillRect(0, 0, 128, 64);
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = linGrad(c, 0, 0, 0, 64, 'rgba(0,0,0,0.45)', 'rgba(0,0,0,1)', 'rgba(0,0,0,0.75)');
    c.fillRect(0, 0, 128, 64);
  });
}
// Конус світла від лампи під стелею
function lampConeSprite() {
  return getSprite('cone', 128, 64, 1, c => {
    const g = c.createRadialGradient(64, 2, 0, 64, 6, 74);
    g.addColorStop(0, hexAlpha('#fff2cf', 1)); g.addColorStop(0.25, hexAlpha(LAMP_LIGHT, 0.62));
    g.addColorStop(0.7, hexAlpha(LAMP_LIGHT, 0.2)); g.addColorStop(1, hexAlpha(LAMP_LIGHT, 0));
    c.fillStyle = g;
    c.beginPath(); c.moveTo(50, 0); c.lineTo(78, 0); c.lineTo(128, 64); c.lineTo(0, 64); c.fill();
  });
}
// Відблиск на глянцевій підлозі
function floorShineSprite(color) {
  return getSprite(`shine${color}`, 128, 8, 1, c => {
    c.fillStyle = linGrad(c, 0, 0, 128, 0, hexAlpha(color, 0), hexAlpha(color, 1), hexAlpha(color, 0));
    c.fillRect(0, 0, 128, 8);
  });
}

// ---------- Пора дня ----------
let shownSky = 0; // 0 - ранок, 1 - день, 2 - вечір, 3 - ніч. Наздоганяє час зміни плавно
let skyUiKey = '';

function advanceSky(target, dt) {
  // Новий день у кар'єрі: ніч переходить у світанок уперед, а не назад через вечір
  if (target < shownSky - 1.5) target += 4;
  shownSky += clampNum(target - shownSky, -dt * 3, dt * 3);
  if (shownSky >= 4) shownSky -= 4;
}

// Дві сусідні теми й наскільки друга вже проступила
function getSkyBlend() {
  const i = Math.floor(shownSky) % 4;
  const k = clampNum((shownSky - Math.floor(shownSky) - 0.35) / 0.5, 0, 1);
  return { from: i, to: (i + 1) % 4, t: k * k * (3 - 2 * k) };
}
function getSkyLight({ from, to, t }) {
  const a = SKY_THEMES[from], b = SKY_THEMES[to];
  const light = { theme: t < 0.5 ? a : b };
  for (const k of ['dark', 'lamp', 'spill', 'glow']) light[k] = lerpNum(a[k], b[k], t);
  return light;
}
// Панелі над будинком стоять на тлі того самого неба
function syncSkyUi({ from, to, t }, theme, blackout) {
  const sky = mixHex(SKY_THEMES[from].sky[0], SKY_THEMES[to].sky[0], Math.round(t * 40) / 40);
  const top = mixHex(sky, '#0a1026', Math.round(blackout * 20) / 20 * 0.8), light = theme.light && blackout < 0.5;
  const key = `${top}${light}`;
  if (key === skyUiKey) return;
  skyUiKey = key;
  document.documentElement.style.setProperty('--sky-top', top);
  document.body.classList.toggle('sky-light', light);
}

// ---------- Нерухоме тло ----------
const backdrop = { key: '', changedAt: -1e9, sharp: true, pics: new Map() };

// Поки шахти зсуваються, тло малюється щокадру, тому беремо вчетверо менше пікселів, а потім знову чітко
function getBackdrop(themeIdx, nowMs) {
  const key = [layout.w, layout.h, layout.roofH, layout.floorH, ...state.shafts.map((s, i) => `${getShaftX(i).toFixed(1)}:${getShaftW(i).toFixed(1)}:${s.locked}`)].join('|');
  if (key !== backdrop.key) {
    backdrop.sharp = nowMs - backdrop.changedAt > 200;
    backdrop.key = key; backdrop.changedAt = nowMs; backdrop.pics.clear();
  } else if (!backdrop.sharp && nowMs - backdrop.changedAt > 200) {
    backdrop.sharp = true; backdrop.pics.clear();
  }
  let pic = backdrop.pics.get(themeIdx);
  if (!pic) {
    if (backdrop.pics.size > 1) backdrop.pics.delete(backdrop.pics.keys().next().value);
    const scale = backdrop.sharp ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    pic = paintOffscreen(layout.w, layout.h, scale, c => paintBuilding(c, SKY_THEMES[themeIdx]));
    backdrop.pics.set(themeIdx, pic);
  }
  return pic;
}
function resetBackdrop() { backdrop.key = ''; backdrop.pics.clear(); }

function paintBuilding(c, T) {
  paintSkyAndRoof(c, T);
  for (let f = 1; f <= NUM_FLOORS; f++) paintCorridor(c, T, f);
  c.fillStyle = linGrad(c, layout.w - 8, 0, layout.w, 0, T.slabHi, darken(T.slab, 0.3));
  c.fillRect(layout.w - 8, layout.roofH, 8, NUM_FLOORS * layout.floorH);
  for (let s = 0; s < state.shafts.length; s++) if (getShaftW(s) > 1) paintShaft(c, T, getShaftX(s), getShaftW(s), state.shafts[s].locked);
  c.fillStyle = linGrad(c, 0, layout.roofH - 7, 0, layout.roofH, T.slabHi, darken(T.slab, 0.25));
  c.fillRect(0, layout.roofH - 7, layout.w, 7);
  paintBasement(c, T);
}

function paintSkyAndRoof(c, T) {
  const { w, roofH } = layout;
  c.fillStyle = linGrad(c, 0, 0, 0, roofH + 12, ...T.sky);
  c.fillRect(0, 0, w, layout.h);
  if (T.stars) for (let i = 0; i < w / 9; i++) fillDot(c, (i * 83.7) % w, (i * 37.3) % (roofH - 12), i % 5 ? 0.7 : 1.2, `rgba(255,255,255,${T.stars * (0.35 + (i % 4) * 0.18)})`);
  if (T.light) for (let i = 0; i < w / 150; i++) {
    const x = 60 + i * 158, y = 12 + (i % 2) * 7;
    for (const [dx, dy, r] of [[-13, 3, 7], [0, -1, 10], [14, 3, 7]]) fillDot(c, x + dx, y + dy, r, 'rgba(255,255,255,0.8)');
  }
  const blockW = 35, blocks = Math.ceil(w / (blockW * 0.92)) + 1;
  for (let i = 0; i < blocks; i++) {
    const x = i * blockW * 0.92 - 8, h = Math.min(roofH - 8, 16 + ((i * 47) % 26)), y = roofH - h;
    c.fillStyle = linGrad(c, 0, y, 0, roofH, T.city, mixHex(T.city, T.sky[2], 0.35));
    c.fillRect(x, y, blockW - 2, h);
    if (!T.cityLights) continue;
    c.fillStyle = `rgba(255,214,128,${0.75 * T.cityLights})`;
    for (let r = 0; r < 4; r++) for (let q = 0; q < 4; q++) if ((i * 7 + r * 5 + q * 3) % 5 < 2) c.fillRect(x + 4 + q * 7, y + 5 + r * 8, 3, 4);
  }
  // Антена й бак з водою
  c.strokeStyle = mixHex(T.slab, T.sky[0], 0.3); c.lineWidth = 2;
  c.beginPath();
  c.moveTo(20, roofH - 8); c.lineTo(20, roofH - 36); c.moveTo(12, roofH - 31); c.lineTo(28, roofH - 31); c.moveTo(14, roofH - 25); c.lineTo(26, roofH - 25);
  c.stroke();
  const tankX = Math.min(getShaftX(0) - 32, 76);
  if (tankX > 50) {
    fillRound(c, tankX - 17, roofH - 27, 34, 20, 6, linGrad(c, tankX + 17, 0, tankX - 17, 0, lighten(T.slab, 0.4), darken(T.slab, 0.2)));
    c.fillStyle = hexAlpha('#ffffff', T.light ? 0.5 : 0.16); c.fillRect(tankX + 9, roofH - 25, 3, 15);
  }
}

function paintCorridor(c, T, f) {
  const w = getShaftX(0), y = layout.roofH + (NUM_FLOORS - f) * layout.floorH, h = layout.floorH - SLAB_H;
  const bottom = y + h, mid = y + h * 0.5, paint = mixHex(FLOOR_PAINT[f - 1], T.tint, T.tintK);

  // Побілка зверху, глянцева фарба знизу, як у справжньому під'їзді
  c.fillStyle = linGrad(c, 0, y, 0, mid, mixHex(T.wall, T.shaft[0], 0.16), T.wall); c.fillRect(0, y, w, h);
  c.fillStyle = linGrad(c, 0, mid, 0, bottom, lighten(paint, T.light ? 0.16 : 0.1), paint, mixHex(paint, '#0a0c20', 0.16)); c.fillRect(0, mid, w, h * 0.5);
  c.fillStyle = hexAlpha('#ffffff', T.light ? 0.75 : 0.22); c.fillRect(0, mid, w, 1.4);
  c.fillStyle = linGrad(c, 0, mid, 0, mid + h * 0.16, hexAlpha('#ffffff', T.light ? 0.4 : 0.13), hexAlpha('#ffffff', 0)); c.fillRect(0, mid + 1, w, h * 0.16);

  c.save();
  c.beginPath(); c.rect(0, y, w, h); c.clip();
  if (f === 1) paintEntrance(c, T, y, h, w); else paintLanding(c, T, f, y, h, w);

  // Сонце або місяць крізь вікно ліворуч
  const winY = y + h * 0.16, winH = h * 0.36, len = Math.min(w * 1.1, 260), drop = len / T.beamSlope * 0.5;
  c.globalCompositeOperation = T.light ? 'soft-light' : 'lighter';
  c.fillStyle = linGrad(c, 0, 0, len, 0, hexAlpha(T.beam, T.beamA), hexAlpha(T.beam, 0));
  c.beginPath(); c.moveTo(4, winY); c.lineTo(4, winY + winH); c.lineTo(len, winY + winH + drop); c.lineTo(len, winY + drop - 4);
  c.fill(); if (T.light) c.fill();
  c.globalCompositeOperation = 'source-over';
  fillRound(c, -3, winY - 2, 9, winH + 4, 2, lighten(T.slab, 0.5));
  fillRound(c, -2, winY, 6, winH, 1, linGrad(c, 0, winY, 0, winY + winH, T.sky[1], T.sky[2]));
  c.restore();

  fillRound(c, w * 0.5 - 11, y, 22, 3.6, [0, 0, 3, 3], lighten(T.slab, 0.35)); // світильник
  c.fillStyle = linGrad(c, 0, bottom, 0, bottom + SLAB_H, T.slabHi, T.slab, darken(T.slab, 0.38)); c.fillRect(0, bottom, w, SLAB_H);
  c.fillStyle = linGrad(c, 0, y, 0, y + 7, 'rgba(5,8,25,0.34)', 'rgba(5,8,25,0)'); c.fillRect(0, y, w, 7);
}

function paintEntrance(c, T, y, h, w) {
  const bottom = y + h, dw = clampNum(w * 0.2, 24, 38), x = 34, dh = h * 0.72, arch = [dw / 2, dw / 2, 0, 0];
  const shade = hex => mixHex(hex, T.tint, T.light ? 0 : 0.3);
  fillRound(c, x, bottom - dh, dw, dh, arch, lighten(T.slab, 0.4));
  fillRound(c, x + 3, bottom - dh + 3, dw - 6, dh - 3, arch, linGrad(c, 0, y, 0, bottom, T.sky[1], T.sky[2]));
  c.fillStyle = 'rgba(255,255,255,0.4)';
  c.beginPath(); c.moveTo(x + 7, bottom - 4); c.lineTo(x + dw - 8, bottom - h * 0.55); c.lineTo(x + dw - 5, bottom - h * 0.5); c.lineTo(x + 13, bottom - 4); c.fill();
  if (w < 130) return;
  const boxesY = y + h * 0.3; // поштові скриньки
  for (let i = 0; i < 6; i++) fillRound(c, x + dw + 10 + (i % 3) * 13, boxesY + Math.floor(i / 3) * 9, 11.5, 7.6, 1.6, linGrad(c, 0, boxesY, 0, boxesY + 18, shade('#7fa6d9'), shade('#4a72ad')));
}

function paintLanding(c, T, f, y, h, w) {
  const bottom = y + h, dw = clampNum(h * 0.42, 20, 32), dh = h * 0.74, wood = DOOR_WOOD[f - 2];
  const shade = hex => mixHex(hex, T.tint, T.light ? 0 : 0.3);
  const paintDoor = x => {
    fillRound(c, x - 2, bottom - dh - 2, dw + 4, dh + 2, 3, shade(lighten(wood, 0.45)));
    fillRound(c, x, bottom - dh, dw, dh, 2, linGrad(c, x + dw, 0, x, 0, shade(lighten(wood, 0.22)), shade(wood), shade(darken(wood, 0.22))));
    c.strokeStyle = 'rgba(0,0,0,0.2)'; c.lineWidth = 1;
    for (const [at, len] of [[0.12, 0.34], [0.56, 0.32]]) { c.beginPath(); c.roundRect(x + 4, bottom - dh + dh * at, dw - 8, dh * len, 2); c.stroke(); }
    fillDot(c, x + dw - 4, bottom - dh * 0.47, 1.7, '#ffd67a');
    fillDot(c, x + dw / 2, bottom - dh * 0.82, 1.3, '#ffe9b0');
    fillRound(c, x - 1, bottom - 2.4, dw + 2, 2.4, 1, shade('#6b4b3a'));
  };
  paintDoor(34);
  if (w < 165) return;
  const x2 = w * 0.5 + 14, x = (34 + dw + x2) / 2;
  paintDoor(x2);
  if (f % 3 === 0) { // вазон
    fillRound(c, x - 6, bottom - 11, 12, 11, [2, 2, 4, 4], shade('#e08a5a'));
    c.fillStyle = shade('#4fae62');
    for (const [dx, dy] of [[-6, -18], [0, -24], [6, -18], [-3, -15], [4, -14]]) { c.beginPath(); c.ellipse(x + dx, bottom + dy, 4, 7, dx * 0.09, 0, Math.PI * 2); c.fill(); }
  } else if (f % 3 === 1) { // лічильник
    fillRound(c, x - 8, y + h * 0.24, 16, 20, 2, shade('#dfe5ee'));
    fillRound(c, x - 6, y + h * 0.24 + 3, 12, 6, 1, shade('#5e738f'));
  } else { // велосипед
    c.strokeStyle = shade('#e0525f'); c.lineWidth = 2;
    c.beginPath(); c.arc(x - 8, bottom - 8, 7, 0, Math.PI * 2); c.moveTo(x + 15, bottom - 8); c.arc(x + 8, bottom - 8, 7, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(x - 8, bottom - 8); c.lineTo(x - 2, bottom - 18); c.lineTo(x + 6, bottom - 18); c.lineTo(x + 8, bottom - 8); c.moveTo(x + 6, bottom - 18); c.lineTo(x + 4, bottom - 23); c.stroke();
  }
}

function paintShaft(c, T, x, w, locked) {
  const { roofH, floorH } = layout, bottom = roofH + NUM_FLOORS * floorH, [edge, deep] = T.shaft, side = mixHex(edge, deep, 0.7);
  c.fillStyle = linGrad(c, x, 0, x + w, 0, [0, edge], [0.18, side], [0.5, deep], [0.82, side], [1, edge]);
  c.fillRect(x, roofH, w, bottom - roofH);
  c.fillStyle = hexAlpha('#000000', T.light ? 0.05 : 0.13); // цегла
  for (let y = roofH + 9, row = 0; y < bottom; y += 11, row++) {
    c.fillRect(x, y, w, 1);
    for (let q = (row % 2) * 11; q < w; q += 22) c.fillRect(x + q, y - 10, 1, 10);
  }
  for (let f = 1; f <= NUM_FLOORS; f++) {
    const top = roofH + (NUM_FLOORS - f) * floorH, slabY = top + floorH - SLAB_H;
    c.fillStyle = hexAlpha('#000000', T.light ? 0.13 : 0.3); c.fillRect(x, slabY + 3, w, 4);
    c.fillStyle = hexAlpha('#ffffff', T.light ? 0.42 : 0.13); c.fillRect(x, slabY + 2, w, 1.2);
    if (locked || w < 60) continue;
    c.font = '800 12px Manrope, sans-serif'; c.textAlign = 'right'; c.textBaseline = 'top';
    c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillText(String(f), x + w - 12, top + 5);
  }
  for (const railX of [x + 5, x + w - 8]) {
    c.fillStyle = linGrad(c, railX, 0, railX + 3, 0, hexAlpha('#ffffff', T.light ? 0.6 : 0.34), hexAlpha('#ffffff', 0.06));
    c.fillRect(railX, roofH, 3, bottom - roofH);
  }
  c.fillStyle = linGrad(c, x - 3, 0, x + 3, 0, darken(T.slab, 0.3), T.slabHi, darken(T.slab, 0.2));
  c.fillRect(x - 3, roofH, 6, bottom - roofH);
  // Машинне відділення на даху
  const roomH = roofH - 9;
  fillRound(c, x + 6, 9, Math.max(4, w - 12), roomH, [10, 10, 0, 0], linGrad(c, 0, 9, 0, roofH, lighten(T.slab, T.light ? 0.5 : 0.16), darken(T.slab, 0.16)));
  if (w > 50) {
    fillRound(c, x + w / 2 - 17, roofH / 2 - 11, 34, 25, 8, linGrad(c, 0, roofH / 2 - 11, 0, roofH / 2 + 14, darken(edge, 0.2), deep));
    c.fillStyle = hexAlpha('#ffffff', T.light ? 0.8 : 0.3); c.fillRect(x + 14, 9.6, w - 28, 1.4);
  }
}

// Фундамент: комора з трубою, консервацією й котом, а під шахтами приямки з пружинами
function paintBasement(c, T) {
  const top = layout.roofH + NUM_FLOORS * layout.floorH, depth = layout.h - top, w = layout.w;
  c.fillStyle = linGrad(c, 0, top, 0, layout.h, ...T.soil); c.fillRect(0, top, w, depth);
  for (let i = 0; i < w / 9; i++) fillDot(c, (i * 61.3) % w, top + 12 + (i * 23.7) % Math.max(8, depth - 12), 1 + i % 3, hexAlpha(i % 2 ? '#000000' : '#ffffff', 0.1));
  c.fillStyle = linGrad(c, 0, top, 0, top + 9, T.slabHi, darken(T.slab, 0.16)); c.fillRect(0, top, w, 9);

  const y = top + 9, h = depth - 14, roomW = getShaftX(0) - 14, shade = hex => mixHex(hex, T.soil[1], T.light ? 0.12 : 0.5);
  fillRound(c, 6, y + 2, roomW, h, 7, linGrad(c, 0, y, 0, y + h, darken(T.soil[1], 0.34), darken(T.soil[1], 0.12)));
  c.fillStyle = linGrad(c, 0, y + 4, 0, y + 9, shade('#dfe6f2'), shade('#7f8da8')); c.fillRect(6, y + 4, roomW, 4);
  fillRound(c, roomW * 0.55, y + 2.4, 6, 7, 2, shade('#c7d0e0'));
  const jarH = Math.min(15, h - 9), jars = Math.min(7, Math.max(2, Math.floor((roomW - 46) / 14)));
  for (let i = 0; i < jars; i++) {
    const x = 13 + i * 14, color = ['#6fae4a', '#e0503f', '#f2a33a', '#9c3f77'][i % 4], jarY = y + h - jarH + 1;
    fillRound(c, x, jarY, 11, jarH, 3, linGrad(c, x + 11, 0, x, 0, shade(lighten(color, 0.3)), shade(color)));
    fillRound(c, x + 1, jarY - 2.4, 9, 3, 1, shade('#f3e3b0'));
    c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillRect(x + 7.6, jarY + 3, 1.4, Math.max(2, jarH - 6));
  }
  const cat = getCatPos();
  c.fillStyle = '#1a1626';
  c.beginPath(); c.ellipse(cat.x, cat.y - 6, 10, 6.5, 0, 0, Math.PI * 2); c.fill();
  fillDot(c, cat.x - 8, cat.y - 12, 5.4, '#1a1626');
  c.beginPath();
  c.moveTo(cat.x - 13, cat.y - 14); c.lineTo(cat.x - 12, cat.y - 20); c.lineTo(cat.x - 8, cat.y - 16.5); c.lineTo(cat.x - 4.4, cat.y - 20); c.lineTo(cat.x - 3, cat.y - 13);
  c.fill();

  state.shafts.forEach((shaft, s) => {
    const sx = getShaftX(s), sw = getShaftW(s);
    if (shaft.locked || sw < 40) return;
    fillRound(c, sx + 6, top, sw - 12, h * 0.8 + 9, [0, 0, 8, 8], linGrad(c, 0, top, 0, y + h, T.shaft[1], T.shaft[0]));
    for (const side of [-0.2, 0.2]) {
      const x = sx + sw / 2 + sw * side;
      c.strokeStyle = lighten(T.slab, 0.5); c.lineWidth = 2;
      c.beginPath(); for (let q = 0; q < 6; q++) c.lineTo(x + (q % 2 ? 5 : -5), y + h * 0.74 - q * h * 0.11); c.stroke();
      fillRound(c, x - 7, y + h * 0.12 - 3, 14, 4, 2, '#ff8a5a');
    }
  });
}
function getCatPos() { return { x: getShaftX(0) - 24, y: layout.h - 4 }; }
