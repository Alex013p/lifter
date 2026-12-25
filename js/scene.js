// =========================================================================
// 7a. ОСВІТЛЕННЯ, ЗАГОТОВЛЕНІ КАРТИНКИ Й НЕРУХОМЕ ТЛО БУДИНКУ
// =========================================================================
// Як тут улаштоване світло. Будинок намальовано один раз для кожної пори дня, а гра лише плавно
// змішує дві сусідні картинки. Світло від кабін і ламп - теж готові картинки, які додаються зверху.
// Тому в кадрі немає розмиття, а гра лишається плавною на звичайному телефоні.

// sky - небо, grade - відтінок усього будинку, sun - сонце крізь вікна сходів: картинка, колір і сила.
// light: денна тема, панелі гри білі. lamp, spill, glow: сила ламп, світла кабін у коридорі та в шахті
const SKY_THEMES = [
  { // ранок
    light: true, sky: ['#7ba4d2', '#e9c7b4', '#f7dfbd'], city: '#a9b3c6', cityLights: 0.08, stars: 0, clouds: 0.5,
    grade: '#d9cdc4', shaft: '#8f8b92', slab: '#a39a93', slabHi: '#e0d6cb', sun: ['low', '#ffbf7a', 0.75],
    lamp: 0.42, spill: 0.40, glow: 0.42
  },
  { // день
    light: true, sky: ['#4a87cb', '#9cc4e6', '#dbeaf4'], city: '#b3c3d3', cityLights: 0, stars: 0, clouds: 0.85,
    grade: '#f3f4f6', shaft: '#a2a8b2', slab: '#a9adb2', slabHi: '#eceef0', sun: ['high', '#fff3d6', 0.95],
    lamp: 0.20, spill: 0.34, glow: 0.36
  },
  { // вечір
    light: false, sky: ['#3b3a68', '#b8637a', '#f0a468'], city: '#4b3f5e', cityLights: 0.6, stars: 0.15, clouds: 0.25,
    grade: '#80688a', shaft: '#5b4b66', slab: '#6b5a66', slabHi: '#c79a86', sun: ['low', '#ff8a3c', 0.85],
    lamp: 0.85, spill: 0.75, glow: 0.62
  },
  { // ніч
    light: false, sky: ['#070b1c', '#141f42', '#2b3860'], city: '#121830', cityLights: 0.9, stars: 1, clouds: 0,
    grade: '#2c385e', shaft: '#262f4e', slab: '#333c55', slabHi: '#7484a8', sun: ['low', '#6f93e0', 0.22],
    lamp: 1, spill: 0.95, glow: 0.8
  }
];

// ---------- Прораховані картинки ----------
// Під'їзд, кабіни й пасажирів змодельовано в 3D, а світло прораховано наперед (див. docs/style.md).
// Шари floorN-lamp, -side, -low, -high - це лише світло: від лампи, з боку ліфта, низьке й високе сонце.
const LOOK_BRANDS = ['sovlift', 'huinyan', 'otis', 'schindler', 'kone'];
// Порядок - це черга завантаження: спершу те, без чого будинок порожній, світло наприкінці
const LOOK_FLOORS = [1, 2, 3, 4, 5, 6, 7, 8];
const LOOK_PEOPLE = Object.keys(ARCHETYPES).filter(a => !ARCHETYPES[a].rare); // рідкісного сусіда вантажить loadRareLook
const LOOK_NAMES = [
  ...LOOK_PEOPLE.map(a => `${a}-body`),
  ...LOOK_PEOPLE.map(a => `${a}-face`),
  ...LOOK_FLOORS.map(f => `floor${f}-amb`),
  'shaft0', 'shaft1', 'shaft2',
  ...LOOK_BRANDS.flatMap(b => ['in0', 'in1', 'in2', 'frame0', 'frame1', 'frame2', 'door'].map(p => `${b}-${p}`)),
  'basement', 'pit',
  ...['lamp', 'low', 'high', 'side'].flatMap(l => LOOK_FLOORS.map(f => `floor${f}-${l}`)),
  ...LOOK_PEOPLE.map(a => `${a}-rim`),
  ...(newYear ? ['roof', 'roof-gl0', 'roof-gl1', ...LOOK_FLOORS.flatMap(f => [`floor${f}-gl0`, `floor${f}-gl1`])] : [])
];
const LOOK_REPAINT_MS = 700; // на повільній мережі тло оновлюється так часто, доки не довантажиться все
const lookPics = new Map();
let lookWaiting = LOOK_NAMES.length;

function loadLook() {
  for (const name of LOOK_NAMES) {
    const img = new Image();
    const done = () => { if (--lookWaiting === 0) loadCabLook(LOOK_PEOPLE); };
    img.onload = () => { lookPics.set(name, img); backdrop.stale = true; done(); };
    img.onerror = done; // без картинки гра йде далі, лише простіша
    img.src = getLookUrl(name);
  }
}

// Живі люди в кабіні вантажаться останніми, щоб не затримувати запуск. Доти в кабіні стоять спокійні
function loadCabLook(people) {
  for (const name of people.map(a => `${a}-cab`)) {
    if (lookPics.has(name)) continue;
    const img = new Image();
    img.onload = () => lookPics.set(name, img);
    img.src = getLookUrl(name);
  }
}

// Рідкісний сусід потрібен раз на кілька днів кар'єри, тому його картинки вантажаться вранці саме його дня
function loadRareLook(arch) {
  for (const name of [`${arch}-face`, `${arch}-body`, `${arch}-rim`]) {
    if (lookPics.has(name)) continue;
    const img = new Image();
    img.onload = () => lookPics.set(name, img);
    img.src = getLookUrl(name);
  }
  loadCabLook([arch]);
}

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
// Шар світла, пофарбований у колір джерела
function tintedLight(name, color) {
  const img = lookPics.get(name);
  return img && getSprite(`${name}${color}`, img.width, img.height, 1, c => {
    c.drawImage(img, 0, 0);
    c.globalCompositeOperation = 'multiply'; c.fillStyle = color; c.fillRect(0, 0, img.width, img.height);
  });
}
// Коридор видно справа, від ліфта: що ширший екран, то більше квартир ліворуч
function drawCorridorPic(c, pic, y, w, h) {
  if (!pic) return;
  const srcW = Math.min(pic.width, w * pic.height / h);
  c.drawImage(pic, pic.width - srcW, 0, srcW, pic.height, 0, y, w, h);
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
  for (const k of ['lamp', 'spill', 'glow']) light[k] = lerpNum(a[k], b[k], t);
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
const backdrop = { key: '', changedAt: -1e9, sharp: true, pics: new Map(), next: null, stale: false, paintedAt: -1e9 };

// Поки шахти зсуваються, тло малюється щокадру, тому беремо вчетверо менше пікселів, а потім знову чітко
function getBackdrop(themeIdx, nowMs) {
  const key = [layout.w, layout.h, layout.roofH, layout.floorH, ...state.shafts.map((s, i) => `${getShaftX(i).toFixed(1)}:${getShaftW(i).toFixed(1)}:${s.locked}`)].join('|');
  if (key !== backdrop.key) {
    backdrop.sharp = nowMs - backdrop.changedAt > 200;
    clearBackdrops();
    backdrop.key = key; backdrop.changedAt = nowMs;
  } else if (!backdrop.sharp && nowMs - backdrop.changedAt > 200) {
    backdrop.sharp = true; clearBackdrops();
  } else if (backdrop.stale && (lookWaiting === 0 || nowMs - backdrop.paintedAt > LOOK_REPAINT_MS)) clearBackdrops();
  let pic = backdrop.pics.get(themeIdx);
  if (!pic) {
    const job = backdrop.next && backdrop.next.themeIdx === themeIdx ? backdrop.next : startBackdrop(themeIdx);
    while (job.steps.length) job.steps.shift()();
    pic = job.pic;
    backdrop.next = null; backdrop.paintedAt = nowMs;
    if (backdrop.pics.size > 1) backdrop.pics.delete(backdrop.pics.keys().next().value);
    backdrop.pics.set(themeIdx, pic);
  }
  return pic;
}
function clearBackdrops() { backdrop.pics.clear(); backdrop.next = null; backdrop.stale = false; }
function resetBackdrop() { backdrop.key = ''; clearBackdrops(); }

// Тло для наступної пори дня готуємо заздалегідь, по шматочку за кадр, щоб гра не смикалася
function prepareBackdrop(themeIdx) {
  if (!backdrop.sharp || lookWaiting > 0 || backdrop.pics.has(themeIdx)) return;
  if (!backdrop.next || backdrop.next.themeIdx !== themeIdx) backdrop.next = startBackdrop(themeIdx);
  if (backdrop.next.steps.length) backdrop.next.steps.shift()();
}
function startBackdrop(themeIdx) {
  const scale = backdrop.sharp ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  let steps;
  const pic = paintOffscreen(layout.w, layout.h, scale, c => { steps = getBuildingSteps(c, SKY_THEMES[themeIdx]); });
  return { themeIdx, pic, steps };
}

function getBuildingSteps(c, T) {
  const { w, roofH, floorH } = layout, bottom = roofH + NUM_FLOORS * floorH;
  const steps = [() => paintSky(c, T)];
  for (let f = 1; f <= NUM_FLOORS; f++) steps.push(() => paintCorridor(c, T, f));
  for (let s = 0; s < state.shafts.length; s++) if (getShaftW(s) > 1) steps.push(() => paintShaft(c, T, s));
  steps.push(() => { paintPillar(c, T, w - 5, roofH, 10, bottom - roofH); paintRoof(c, T); }, () => paintBasement(c, T));
  return steps;
}

// Залити ділянку так, щоб картинка під нею набула відтінку пори дня
function gradeArea(c, color, x, y, w, h) { c.globalCompositeOperation = 'multiply'; c.fillStyle = color; c.fillRect(x, y, w, h); c.globalCompositeOperation = 'source-over'; }
function paintPillar(c, T, x, y, w, h) {
  c.fillStyle = linGrad(c, x, 0, x + w, 0, darken(T.slab, 0.45), T.slab, T.slabHi, T.slab, darken(T.slab, 0.5)); c.fillRect(x, y, w, h);
}

function paintSky(c, T) {
  const { w, roofH } = layout, h = roofH + 6;
  c.fillStyle = linGrad(c, 0, 0, 0, h, ...T.sky); c.fillRect(0, 0, w, layout.h);
  if (T.stars) for (let i = 0; i < w / 9; i++) fillDot(c, (i * 83.7) % w, (i * 37.3) % (roofH - 12), i % 5 ? 0.45 : 0.8, `rgba(255,255,255,${T.stars * (0.3 + (i % 4) * 0.16)})`);
  if (T.clouds) for (let i = 0; i < w / 26; i++) { // хмари з багатьох м'яких плям
    const x = (i * 97.3) % (w + 80) - 40, y = 7 + (i * 13.7) % (roofH * 0.45), r = 16 + (i * 29) % 26;
    c.globalAlpha = T.clouds * (0.16 + (i % 3) * 0.08); c.drawImage(glowSprite('#ffffff'), x - r * 1.7, y - r * 0.38, r * 3.4, r * 0.76);
  }
  c.globalAlpha = 1;
  for (let layer = 0; layer < 2; layer++) { // дальні будинки в серпанку
    const step = layer ? 47 : 31, color = mixHex(T.city, T.sky[2], layer ? 0.12 : 0.5);
    for (let i = 0; i * step < w + step; i++) {
      const bw = step * (0.62 + ((i * 7 + layer) % 4) * 0.09), bh = (layer ? 13 : 19) + ((i * 47 + layer * 11) % 17), x = i * step - 10 + layer * 9, y = roofH - bh;
      c.fillStyle = linGrad(c, x, 0, x + bw, 0, color, lighten(color, T.light ? 0.12 : 0.03), darken(color, 0.12)); c.fillRect(x, y, bw, bh + 4);
      for (let r = 0; r * 4 < bh - 4; r++) for (let q = 0; q * 4 < bw - 5; q++) {
        const lit = (i * 7 + r * 5 + q * 3 + layer) % 7 < 2;
        c.fillStyle = lit && T.cityLights ? `rgba(255,206,130,${T.cityLights * (layer ? 0.85 : 0.5)})` : `rgba(20,30,55,${layer ? 0.2 : 0.1})`;
        c.fillRect(x + 3 + q * 4, y + 3 + r * 4, 1.7, 2);
      }
    }
  }
}

function paintCorridor(c, T, f) {
  const w = getShaftX(0), y = layout.roofH + (NUM_FLOORS - f) * layout.floorH, h = layout.floorH - SLAB_H, bottom = y + h;
  c.fillStyle = f % 2 ? '#8b8f90' : '#8f8a86'; c.fillRect(0, y, w, h); // доки картинка вантажиться
  c.save();
  c.beginPath(); c.rect(0, y, w, h); c.clip();
  drawCorridorPic(c, lookPics.get(`floor${f}-amb`), y, w, h);
  gradeArea(c, T.grade, 0, y, w, h);
  const [layer, color, power] = T.sun;
  c.globalCompositeOperation = 'screen'; c.globalAlpha = power; drawCorridorPic(c, tintedLight(`floor${f}-${layer}`, color), y, w, h);
  c.restore();
  // Край перекриття
  c.fillStyle = linGrad(c, 0, bottom, 0, bottom + SLAB_H, T.slabHi, T.slab, darken(T.slab, 0.45)); c.fillRect(0, bottom, w, SLAB_H);
  c.fillStyle = linGrad(c, 0, y, 0, y + 5, 'rgba(4,6,16,0.4)', 'rgba(4,6,16,0)'); c.fillRect(0, y, w, 5);
}

function paintShaft(c, T, s) {
  const { roofH, floorH } = layout, x = getShaftX(s), w = getShaftW(s), bottom = roofH + NUM_FLOORS * floorH, locked = state.shafts[s].locked;
  c.fillStyle = '#6b6560'; c.fillRect(x, roofH, w, bottom - roofH);
  for (let f = 1; f <= NUM_FLOORS; f++) {
    const y = roofH + (NUM_FLOORS - f) * floorH, pic = lookPics.get(`shaft${(f + s) % 3}`);
    if (pic) { const srcW = Math.min(pic.width, w * pic.height / floorH); c.drawImage(pic, (pic.width - srcW) * 0.5, 0, srcW, pic.height, x, y, w, floorH); }
  }
  gradeArea(c, T.shaft, x, roofH, w, bottom - roofH);
  // Глибина: стіни шахти темнішають до країв
  c.fillStyle = linGrad(c, x, 0, x + w, 0, [0, 'rgba(3,5,14,0.72)'], [Math.min(0.4, 16 / w), 'rgba(3,5,14,0.16)'], [0.5, 'rgba(3,5,14,0)'], [Math.max(0.6, 1 - 16 / w), 'rgba(3,5,14,0.16)'], [1, 'rgba(3,5,14,0.72)']);
  c.fillRect(x, roofH, w, bottom - roofH);
  for (const railX of [x + 6, x + w - 10]) { // напрямні
    c.fillStyle = 'rgba(2,4,12,0.5)'; c.fillRect(railX + 3, roofH, 2.5, bottom - roofH);
    c.fillStyle = linGrad(c, railX, 0, railX + 3.6, 0, darken(T.slab, 0.3), T.slabHi, darken(T.slab, 0.5)); c.fillRect(railX, roofH, 3.6, bottom - roofH);
  }
  if (!locked && w >= 60) for (let f = 1; f <= NUM_FLOORS; f++) { // номер поверху трафаретом на стіні
    c.font = '800 13px Manrope, sans-serif'; c.textAlign = 'right'; c.textBaseline = 'top';
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillText(String(f), x + w - 16, roofH + (NUM_FLOORS - f) * floorH + 9);
  }
  paintPillar(c, T, x - 3.5, roofH, 7, bottom - roofH);
}

// Дах: бетон машинних відділень, парапет, антена й бак
function paintConcrete(c, T, x, y, w, h, k = 0.25) {
  const pic = lookPics.get('pit');
  if (pic) c.drawImage(pic, 0, 0, pic.width * 0.3, pic.height * 0.7, x, y, w, h); else { c.fillStyle = '#707276'; c.fillRect(x, y, w, h); }
  gradeArea(c, lighten(T.slabHi, k), x, y, w, h);
  c.fillStyle = linGrad(c, x, 0, x + w, 0, 'rgba(255,255,255,0.22)', 'rgba(255,255,255,0)', 'rgba(3,5,14,0.4)'); c.fillRect(x, y, w, h);
}
function paintRoof(c, T) {
  const { w, roofH } = layout, dark = mixHex(darken(T.slab, 0.55), T.sky[0], 0.15);
  c.strokeStyle = dark; c.lineWidth = 1.3;
  c.beginPath(); c.moveTo(20, roofH - 6); c.lineTo(20, roofH - 37);
  for (let i = 0; i < 4; i++) { c.moveTo(12 + i, roofH - 34 + i * 4); c.lineTo(28 - i, roofH - 34 + i * 4); }
  c.stroke();
  const tankX = Math.min(getShaftX(0) - 34, 74);
  if (tankX > 50) {
    c.fillStyle = dark; c.fillRect(tankX - 11, roofH - 12, 2, 8); c.fillRect(tankX + 9, roofH - 12, 2, 8);
    fillRound(c, tankX - 14, roofH - 28, 28, 18, 3, linGrad(c, tankX - 14, 0, tankX + 14, 0, darken(T.slab, 0.3), T.slabHi, darken(T.slab, 0.5)));
    c.fillStyle = 'rgba(3,5,14,0.25)'; for (const y of [22, 16]) c.fillRect(tankX - 14, roofH - y, 28, 1);
  }
  for (let s = 0; s < state.shafts.length; s++) {
    const sw = getShaftW(s), x = getShaftX(s) + 5, bw = sw - 10;
    if (bw < 6) continue;
    paintConcrete(c, T, x, 11, bw, roofH - 11);
    c.fillStyle = linGrad(c, 0, 8, 0, 12, T.slabHi, darken(T.slab, 0.3)); c.fillRect(x - 2, 8, bw + 4, 4);
    if (sw > 50) { // отвір, у якому крутиться шків
      fillRound(c, x + bw / 2 - 17, roofH / 2 - 11, 34, 25, 3, '#0b0e18');
      c.strokeStyle = darken(T.slab, 0.4); c.lineWidth = 1.5; c.beginPath(); c.roundRect(x + bw / 2 - 17, roofH / 2 - 11, 34, 25, 3); c.stroke();
    }
  }
  c.fillStyle = linGrad(c, 0, roofH - 7, 0, roofH, T.slabHi, T.slab, darken(T.slab, 0.5)); c.fillRect(0, roofH - 7, w, 7);
  paintNewYearRoof(c, T);
}

// Фундамент: комора з консервацією й котом, а під шахтами приямки з буферами
function paintBasement(c, T) {
  const top = layout.roofH + NUM_FLOORS * layout.floorH, depth = layout.h - top, w = layout.w, y = top + 7, h = depth - 7;
  c.fillStyle = '#4c4a4a'; c.fillRect(0, top, w, depth);
  const pic = lookPics.get('basement'), roomW = getShaftX(0), warm = mixHex('#ffffff', T.grade, T.light ? 0.2 : 0.45);
  if (pic) { const srcW = Math.min(pic.width, roomW * pic.height / h); c.drawImage(pic, pic.width - srcW, 0, srcW, pic.height, 0, y, roomW, h); gradeArea(c, warm, 0, y, roomW, h); }
  const pit = lookPics.get('pit');
  state.shafts.forEach((shaft, s) => {
    const sx = getShaftX(s), sw = getShaftW(s);
    if (sw < 1) return;
    if (pit) { const srcW = Math.min(pit.width, sw * pit.height / h); c.drawImage(pit, shaft.locked ? 0 : (pit.width - srcW) / 2, 0, srcW, pit.height, sx, top, sw, depth); }
    gradeArea(c, mixHex(T.shaft, '#ffffff', 0.15), sx, top, sw, depth);
    paintPillar(c, T, sx - 3.5, top, 7, depth);
  });
  paintPillar(c, T, w - 5, top, 10, depth);
  c.fillStyle = linGrad(c, 0, top, 0, top + 7, T.slabHi, T.slab, darken(T.slab, 0.45)); c.fillRect(0, top, roomW, 7);
}
// Де кіт на картинці комори: його очі блимають у грі
function getCatPos() {
  const h = layout.baseH - 7, k = h / 1.25;
  return { x: getShaftX(0) - 0.775 * k, y: layout.h - 0.425 * k, size: Math.max(0.8, 0.02 * k), gap: 0.055 * k };
}
