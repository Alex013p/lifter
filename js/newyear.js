// =========================================================================
// 7а-1. НОВОРІЧНИЙ ПІД'ЇЗД: ЛИШЕ ВИГЛЯД, НА ГРУ НЕ ВПЛИВАЄ
// =========================================================================
// Прикраси з'являються й зникають самі, за київською датою. У свята гра бере коридори й підвал
// з img/look/ny замість звичайних, тому на старті більше лише приблизно на 180 КБ. Світло гірлянд - окремі
// шари floorN-gl0 і -gl1, які м'яко світяться по черзі. Картинки робить tools/look/newyear.py.
const NEW_YEAR_FROM = { month: 12, day: 1 }, NEW_YEAR_TO = { month: 1, day: 14 }; // обидва дні включно

function isNewYearTime(day = getDailyDay()) {
  const date = new Date(day * 864e5), at = (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
  return at >= NEW_YEAR_FROM.month * 100 + NEW_YEAR_FROM.day || at <= NEW_YEAR_TO.month * 100 + NEW_YEAR_TO.day;
}
const newYear = isNewYearTime();
const NEW_YEAR_PIC = /^(floor\d-|basement|roof)/; // решта картинок цілий рік однакова
function getLookUrl(name) { return `img/look/${newYear && NEW_YEAR_PIC.test(name) ? 'ny/' : ''}${name}.webp?v=${GAME_VERSION}`; }

// Яскравість групи лампочок: удень слабша, у блекаут гірлянди гаснуть разом з усім будинком
function getGarlandPower(group, shift, light, now) {
  const wave = reducedMotion.matches ? 0.85 : 0.74 + 0.26 * Math.sin(now * 1.7 + group * Math.PI + shift);
  return wave * (0.55 + 0.45 * light.lamp) * (1 - blackoutLevel);
}
// Викликати, коли увімкнено накладання 'screen'
function drawGarlandLight(f, light, now, top, w, h) {
  if (!newYear || blackoutLevel > 0.98) return;
  // Що темніше надворі, то слабші гірлянди на порожніх поверхах: світло лампи має показувати, де чекають люди
  const calm = 1 - 0.65 * light.lamp * (1 - lampLevel[f]);
  for (let group = 0; group < 2; group++) {
    ctx.globalAlpha = getGarlandPower(group, f * 0.9, light, now) * calm;
    drawCorridorPic(ctx, lookPics.get(`floor${f}-gl${group}`), top, w, h);
  }
}

// ---------- Дах ----------
const ROOF_BULBS = ['#ffb545', '#ff4a38', '#4fdc62', '#5b93ff'];
// Ялинка стоїть між баком і машинним відділенням. Без місця чи картинки її немає, тоді немає і її вогників
function getRoofTree() {
  const h = layout.roofH - 5, w = h * 2 / 3, x = getShaftX(0) - w - 3;
  return x > 0 && lookPics.has('roof') ? { x, y: 1, w, h } : null;
}
// Лампочки вздовж краю даху
function eachRoofBulb(draw) {
  const step = 9, n = Math.floor((layout.w - 6) / step);
  for (let i = 0; i <= n; i++) draw(5 + i * step, layout.roofH - 3.4 + 1.5 * Math.abs(Math.sin(i * Math.PI / 5)), i);
}
function paintSnow(c, T, x, y, w, h) {
  const top = mixHex('#ffffff', T.grade, T.light ? 0.12 : 0.55), under = mixHex(mixHex('#b9cbe6', T.grade, 0.45), T.sky[0], 0.15);
  c.fillStyle = linGrad(c, 0, y - h, 0, y + 2, top, top, under);
  c.beginPath(); c.moveTo(x, y + 1);
  for (let i = 0; i <= w; i += 2) {
    const edge = Math.min(1, i / 5, (w - i) / 5); // до країв кучугура сходить нанівець
    c.lineTo(x + i, y - h * edge * (0.72 + 0.2 * Math.sin((x + i) * 0.21) + 0.12 * Math.sin((x + i) * 0.53)));
  }
  c.lineTo(x + w, y + 1);
  for (let i = w; i >= 0; i -= 2) c.lineTo(x + i, y + 1 + Math.max(0, Math.sin((x + i) * 0.37)) * 1.4);
  c.fill();
}
function paintNewYearRoof(c, T) {
  if (!newYear) return;
  const { roofH } = layout, tree = getRoofTree();
  for (let s = 0; s < state.shafts.length; s++) {
    if (getShaftW(s) < 16) continue;
    const room = getMachineRoom(s);
    paintSnow(c, T, room.x - 1, room.y + 1, room.w + 2, 5);
  }
  paintSnow(c, T, 0, roofH - 4, layout.w, 4);
  if (tree) {
    const pic = lookPics.get('roof');
    const shaded = getSprite(`roof${T.grade}`, pic.width, pic.height, 1, q => {
      q.drawImage(pic, 0, 0); gradeArea(q, lighten(T.grade, 0.15), 0, 0, pic.width, pic.height);
      q.globalCompositeOperation = 'destination-in'; q.drawImage(pic, 0, 0);
    });
    c.drawImage(shaded, tree.x, tree.y, tree.w, tree.h);
  }
  eachRoofBulb((x, y, i) => fillDot(c, x, y, 1.5, darken(ROOF_BULBS[i % 4], T.light ? 0.1 : 0.45)));
}
function drawNewYearRoof(light, now) {
  if (!newYear) return;
  const { w, roofH } = layout, tree = getRoofTree();
  if (blackoutLevel < 0.98) {
    ctx.globalCompositeOperation = 'screen';
    for (let group = 0; group < 2; group++) {
      const pic = lookPics.get(`roof-gl${group}`);
      ctx.globalAlpha = getGarlandPower(group, 0, light, now);
      if (tree && pic) ctx.drawImage(pic, tree.x, tree.y, tree.w, tree.h);
      eachRoofBulb((x, y, i) => {
        if (i % 2 !== group) return;
        ctx.drawImage(glowSprite(ROOF_BULBS[i % 4]), x - 6, y - 6, 12, 12); fillDot(ctx, x, y, 1.3, ROOF_BULBS[i % 4]);
      });
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  if (!reducedMotion.matches) { // сніг іде лише в небі: на поверхах він заважав би бачити чергу
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < w / 9; i++) {
      const near = (i * 0.37) % 1, fall = (i * 0.618 + now * (0.10 + near * 0.10)) % 1, size = 0.7 + near * 0.8;
      ctx.globalAlpha = 0.45 + near * 0.45;
      ctx.beginPath(); ctx.arc((i * 47.3 + Math.sin(now * 0.8 + i) * 5 + w) % w, fall * (roofH - 6), size, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}
