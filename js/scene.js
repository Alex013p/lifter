// =========================================================================
// 7a. ОСВІТЛЕННЯ, ЗАГОТОВЛЕНІ КАРТИНКИ Й НЕРУХОМЕ ТЛО БУДИНКУ
// =========================================================================
// Як тут улаштоване світло. Будинок намальовано один раз для кожної пори дня, а гра лише плавно
// змішує дві сусідні картинки. Світло від кабін і ламп - теж готові картинки, які додаються зверху.
// Тому в кадрі немає розмиття, а гра лишається плавною на звичайному телефоні.

// «Вечірнє світло»: шахти темні будь-якої пори, найяскравіше в кадрі - кабіни. Небо вгорі завжди таке темне,
// щоб на ньому читалися світлі цифри часу й рахунку.
// sky - небо, grade - відтінок коридорів, sun - сонце крізь вікна сходів: картинка, колір і сила. warm - чергове
// світло в порожніх коридорах. light: денна тема. lamp, spill, glow: сила ламп, світла кабін у коридорі та в шахті
const SKY_THEMES = [
  { // ранок
    light: true, sky: ['#2b3560', '#80708f', '#efb08a'], city: '#55557d', cityLights: 0.35, stars: 0, clouds: 0.22,
    grade: '#c3b2b4', shaft: '#474d72', sun: ['low', '#ffb56e', 0.75], warm: 0.1,
    lamp: 0.55, spill: 0.60, glow: 0.66
  },
  { // день
    light: true, sky: ['#27507f', '#5b90bd', '#b4d3e4'], city: '#6f8fae', cityLights: 0, stars: 0, clouds: 0.5,
    grade: '#e2e1e4', shaft: '#525c7c', sun: ['high', '#fff0cc', 0.9], warm: 0,
    lamp: 0.28, spill: 0.50, glow: 0.60
  },
  { // вечір
    light: false, sky: ['#141a33', '#4a4069', '#cf7d5c'], city: '#2f2a49', cityLights: 0.75, stars: 0.4, clouds: 0.14,
    grade: '#786c93', shaft: '#3b4160', sun: ['low', '#ff8a3c', 0.6], warm: 0.2,
    lamp: 0.95, spill: 0.85, glow: 0.80
  },
  { // ніч
    light: false, sky: ['#070a18', '#10162f', '#2a3156'], city: '#141a33', cityLights: 0.9, stars: 1, clouds: 0,
    grade: '#3a4469', shaft: '#2b3150', sun: ['low', '#6f93e0', 0.2], warm: 0.06,
    lamp: 1, spill: 0.95, glow: 0.86
  }
];
function gameFont(size, weight = 700) { return `${weight} ${size}px 'Golos Text', Manrope, sans-serif`; }

// ---------- Прораховані картинки ----------
// Під'їзд, кабіни й пасажирів змодельовано в 3D, а світло прораховано наперед (див. docs/style.md).
// Шари floorN-lamp, -side, -low, -high - це лише світло: від лампи, з боку ліфта, низьке й високе сонце.
const LOOK_BRANDS = ['sovlift', 'huinyan', 'otis', 'schindler', 'kone'];
// Порядок - це черга завантаження: спершу те, без чого будинок порожній, світло наприкінці
const LOOK_FLOORS = [1, 2, 3, 4, 5, 6, 7, 8];
const LOOK_PEOPLE = Object.keys(ARCHETYPES).filter(a => !ARCHETYPES[a].rare && !ARCHETYPES[a].like); // решту вантажить loadRareLook, коли вони вже в дорозі
const LOOK_NAMES = [
  ...LOOK_PEOPLE.map(a => `${a}-body`),
  ...LOOK_PEOPLE.map(a => `${a}-face`),
  ...LOOK_FLOORS.map(f => `floor${f}-amb`),
  'shaft',
  ...LOOK_BRANDS.flatMap(b => ['in0', 'in1', 'in2', 'frame0', 'frame1', 'frame2', 'door'].map(p => `${b}-${p}`)),
  'basement', 'pit',
  ...['lamp', 'low', 'high', 'side'].flatMap(l => LOOK_FLOORS.map(f => `floor${f}-${l}`)),
  ...LOOK_PEOPLE.map(a => `${a}-rim`),
  ...(newYear ? ['roof', 'roof-gl0', 'roof-gl1', ...LOOK_FLOORS.flatMap(f => [`floor${f}-gl0`, `floor${f}-gl1`])] : [])
];
const LOOK_REPAINT_MS = 700; // на повільній мережі тло оновлюється так часто, доки не довантажиться все
const lookPics = new Map();
let lookWaiting = LOOK_NAMES.length;

// Картинку, що не дійшла через поганий зв'язок, просимо ще двічі. Далі гра йде без неї, лише простіша
const LOOK_RETRY_MS = [2000, 6000];
function loadPic(name, onDone = () => {}, tries = 0) {
  const img = new Image();
  img.onload = () => { lookPics.set(name, img); onDone(); };
  img.onerror = () => {
    if (tries < LOOK_RETRY_MS.length) setTimeout(() => loadPic(name, onDone, tries + 1), LOOK_RETRY_MS[tries]);
    else onDone();
  };
  img.src = getLookUrl(name);
}

function loadLook() {
  for (const name of LOOK_NAMES) loadPic(name, () => { backdrop.stale = true; if (--lookWaiting === 0) loadCabLook(LOOK_PEOPLE); });
}

// Живі люди в кабіні вантажаться останніми, щоб не затримувати запуск. Доти в кабіні стоять спокійні
function loadCabLook(people) {
  for (const name of people.map(a => `${a}-cab`)) if (!lookPics.has(name)) loadPic(name);
}

// Рідкісний сусід потрібен раз на кілька днів кар'єри, тому його картинки вантажаться вранці саме його дня
function loadRareLook(arch) {
  for (const name of [`${arch}-face`, `${arch}-body`, `${arch}-rim`]) if (!lookPics.has(name)) loadPic(name);
  loadCabLook([arch]);
}

// Сусіди, що їздять лише в кар'єрі: картинки починають вантажитися, щойно гравець відкрив її вікно
function loadCareerLook() { Object.keys(CAREER_NEIGHBOURS).forEach(loadRareLook); }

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
const SPRITE_LIMIT = 400;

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
  if (s) spriteCache.delete(key); // і назад у кінець: на початку лишається те, що давно не потрібне
  else {
    s = paintOffscreen(w, h, scale, draw);
    if (spriteCache.size >= SPRITE_LIMIT) spriteCache.delete(spriteCache.keys().next().value);
  }
  spriteCache.set(key, s);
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
// Час і рахунок над будинком стоять на тому самому небі
function syncSkyUi({ from, to, t }, blackout) {
  const sky = mixHex(SKY_THEMES[from].sky[0], SKY_THEMES[to].sky[0], Math.round(t * 40) / 40);
  const top = mixHex(sky, '#0a1026', Math.round(blackout * 20) / 20 * 0.8);
  if (top === skyUiKey) return;
  skyUiKey = top;
  document.documentElement.style.setProperty('--sky-top', top);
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
  const { w, roofH } = layout;
  const steps = [() => { paintSky(c, T); c.fillStyle = FRAME_DARK; c.fillRect(0, roofH, w, layout.h - roofH); }];
  for (let f = 1; f <= NUM_FLOORS; f++) steps.push(() => paintCorridor(c, T, f));
  for (let s = 0; s < state.shafts.length; s++) if (getShaftW(s) > 1) steps.push(() => paintShaft(c, T, s));
  steps.push(() => { paintRoof(c, T); }, () => paintBasement(c, T));
  return steps;
}

// Залити ділянку так, щоб картинка під нею набула відтінку пори дня
function gradeArea(c, color, x, y, w, h) { c.globalCompositeOperation = 'multiply'; c.fillStyle = color; c.fillRect(x, y, w, h); c.globalCompositeOperation = 'source-over'; }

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
  if (T.warm) { c.globalAlpha = T.warm; drawCorridorPic(c, tintedLight(`floor${f}-lamp`, '#ffcf96'), y, w, h); }
  c.restore();
  // Край перекриття: темний, з теплою лінією там, де на нього падає світло коридору
  c.fillStyle = FRAME_DARK; c.fillRect(0, bottom, w, SLAB_H);
  c.fillStyle = FRAME_EDGE; c.fillRect(0, bottom, w, 1);
  c.fillStyle = linGrad(c, 0, y, 0, y + 5, 'rgba(4,6,16,0.45)', 'rgba(4,6,16,0)'); c.fillRect(0, y, w, 5);
}

function paintShaft(c, T, s) {
  const { roofH, floorH } = layout, x = getShaftX(s), w = getShaftW(s), wallH = NUM_FLOORS * floorH, pic = lookPics.get('shaft');
  c.fillStyle = '#8d8e90'; c.fillRect(x, roofH, w, wallH);
  if (pic) for (let f = 1; f <= NUM_FLOORS; f++) { // шматок стіни щоразу інший, щоб поверхи не повторювалися
    const srcW = Math.min(pic.width, w * pic.height / floorH), from = ((f * 3 + s * 2) % 5) / 4;
    c.drawImage(pic, (pic.width - srcW) * from, 0, srcW, pic.height, x, roofH + (NUM_FLOORS - f) * floorH, w, floorH);
  }
  gradeArea(c, T.shaft, x, roofH, w, wallH);
  c.fillStyle = linGrad(c, x, 0, x + w, 0, 'rgba(6,8,20,0.75)', 'rgba(6,8,20,0.15)', 'rgba(6,8,20,0.05)', 'rgba(6,8,20,0.15)', 'rgba(6,8,20,0.75)');
  c.fillRect(x, roofH, w, wallH);
  if (!state.shafts[s].locked && w >= 60) for (let f = 1; f <= NUM_FLOORS; f++) { // ледь видний номер на стіні: у третій шахті далеко до номерів ліворуч
    c.font = gameFont(12, 600); c.textAlign = 'right'; c.textBaseline = 'top';
    c.fillStyle = 'rgba(255,233,207,0.3)'; c.fillText(String(f), x + w - 7, roofH + (NUM_FLOORS - f) * floorH + 6);
  }
  c.fillStyle = FRAME_DARK; c.fillRect(x - 2.5, roofH, 5, wallH);
  c.fillStyle = 'rgba(255,205,150,0.1)'; c.fillRect(x + 2.5, roofH, 0.75, wallH);
}

// Дах: темний силует машинних відділень і антени, край ловить світло заходу
function getMachineRoom(s) {
  const w = getShaftW(s), h = Math.min(20, layout.roofH * 0.44);
  return { x: getShaftX(s) + w * 0.18, y: layout.roofH - 5 - h, w: w * 0.64, h };
}
function paintRoof(c, T) {
  const { w, roofH } = layout, wall = mixHex(FRAME_DARK, T.sky[1], 0.16), edge = hexAlpha(mixHex(T.sky[2], '#ffffff', 0.2), 0.5);
  c.strokeStyle = wall; c.lineWidth = 1.3;
  c.beginPath(); c.moveTo(20, roofH - 5); c.lineTo(20, roofH - 36);
  for (let i = 0; i < 4; i++) { c.moveTo(12 + i, roofH - 33 + i * 4); c.lineTo(28 - i, roofH - 33 + i * 4); }
  c.stroke();
  for (let s = 0; s < state.shafts.length; s++) {
    if (getShaftW(s) < 16) continue;
    const room = getMachineRoom(s);
    c.fillStyle = wall; c.fillRect(room.x, room.y, room.w, room.h);
    c.fillStyle = edge; c.fillRect(room.x, room.y, room.w, 1);
    if (room.w > 34) { c.fillStyle = hexAlpha('#ffcf8a', T.light ? 0.35 : 0.85); c.fillRect(room.x + room.w / 2 - 6, room.y + room.h * 0.36, 12, 3.4); } // віконце
  }
  c.fillStyle = FRAME_DARK; c.fillRect(0, roofH - 5, w, 6);
  c.fillStyle = edge; c.fillRect(0, roofH - 5, w, 1);
  paintNewYearRoof(c, T);
}

// Фундамент: комора з консервацією й котом, а під шахтами приямки з буферами
function paintBasement(c, T) {
  const top = layout.roofH + NUM_FLOORS * layout.floorH, depth = layout.h - top, y = top + 7, h = depth - 7;
  const pic = lookPics.get('basement'), roomW = getShaftX(0), warm = mixHex('#ffffff', T.grade, T.light ? 0.5 : 0.7);
  if (pic) { const srcW = Math.min(pic.width, roomW * pic.height / h); c.drawImage(pic, pic.width - srcW, 0, srcW, pic.height, 0, y, roomW, h); gradeArea(c, warm, 0, y, roomW, h); }
  const pit = lookPics.get('pit');
  state.shafts.forEach((shaft, s) => {
    const sx = getShaftX(s), sw = getShaftW(s);
    if (sw < 1) return;
    if (pit) { const srcW = Math.min(pit.width, sw * pit.height / h); c.drawImage(pit, shaft.locked ? 0 : (pit.width - srcW) / 2, 0, srcW, pit.height, sx, top, sw, depth); }
    gradeArea(c, T.shaft, sx, top, sw, depth);
    c.fillStyle = FRAME_DARK; c.fillRect(sx - 2.5, top, 5, depth);
  });
  c.fillStyle = FRAME_DARK; c.fillRect(0, top, roomW, 7);
  c.fillStyle = FRAME_EDGE; c.fillRect(0, top + 6, roomW, 1);
}
// Де кіт на картинці комори: його очі блимають у грі
function getCatPos() {
  const h = layout.baseH - 7, k = h / 1.25;
  return { x: getShaftX(0) - 0.775 * k, y: layout.h - 0.425 * k, size: Math.max(0.8, 0.02 * k), gap: 0.055 * k };
}
