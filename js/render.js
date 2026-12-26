// =========================================================================
// 7. КАДР ГРИ: БУДИНОК, ШАХТИ, СВІТЛО Й ПАСАЖИРИ
// =========================================================================
function resizeCanvas() {
  const rect = wrapper.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // Новий розмір стирає полотно й змушує наново малювати тло, тому без потреби його не чіпаємо
  const fit = (cv, c, w, h) => {
    const pw = Math.floor(w * dpr), ph = Math.floor(h * dpr);
    if (cv.width === pw && cv.height === ph && c.getTransform().a === dpr) return false; // масштаб браузера міняє dpr, а розмір може лишитися
    cv.width = pw; cv.height = ph;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  };
  if (fit(canvas, ctx, rect.width, rect.height)) resetBackdrop();
  fit(fxCanvas, fxCtx, window.innerWidth, window.innerHeight);
  stillFrameAt = 0;

  layout.w = rect.width;
  layout.h = rect.height;
  const short = rect.height < 340; // телефон боком: висоту віддаємо поверхам
  layout.roofH = rect.width < 520 ? 46 : rect.height < 215 ? 34 : short ? 42 : 54;
  // Поверхи цілі в пікселях, щоб не було щілин. Залишок іде у фундамент: він відділяє перший поверх від кнопок під шахтами
  // У хардкорі у фундаменті ще й таблички з класом ліфтів (drawLiftClasses)
  const isHardcore = state && state.mode === 'hardcore';
  const minBase = short ? (isHardcore ? 18 : 10) : clampNum(rect.height * 0.034, isHardcore ? 34 : 20, 40);
  layout.floorH = Math.max(20, Math.floor((rect.height - layout.roofH - minBase) / NUM_FLOORS));
  layout.baseH = rect.height - layout.roofH - NUM_FLOORS * layout.floorH;
  refitShafts();
  placeLiftBar();
}

function floorToY(f) { return layout.roofH + (NUM_FLOORS - f) * layout.floorH + layout.floorH * 0.5; }
function getCabCenter(s, f) { return { x: getShaftX(s) + getShaftW(s) * 0.5, y: floorToY(f) }; }

// Світло плавно вмикається й гасне. Це лише вигляд, на гру не впливає
const lampLevel = new Array(NUM_FLOORS + 1).fill(0);
const cabPower = new Array(NUM_SHAFTS).fill(1);
let blackoutLevel = 0;
let lastRenderAt = 0;

function updateLights(now) {
  const dt = clampNum(now - lastRenderAt, 0, 0.1);
  lastRenderAt = now;
  const darkness = state.activeEvent && state.activeEvent.id === 'blackout' ? 1 : getMischief('dark') ? 0.75 : 0;
  blackoutLevel += clampNum(darkness - blackoutLevel, -dt * 2.2, dt * 2.2);
  for (let f = 1; f <= NUM_FLOORS; f++) {
    // Лампа з датчиком руху: горить лише там, де хтось є
    const busy = state.waitingByFloor[f].length > 0 || state.walkers.some(wk => wk.floor === f);
    lampLevel[f] += clampNum((busy ? 1 : 0) - lampLevel[f], -dt * 1.6, dt * 5);
  }
  // Напруга впала: світло в кабінах тьмяне й ледь тремтить
  const weak = !getMischief('slow') ? 1 : 0.7 + (reducedMotion.matches || isSceneStill() ? 0 : 0.1 * Math.sin(now * 9) * Math.sin(now * 2.3));
  for (const shaft of state.shafts) {
    const target = shaft.blackoutPaused ? 0 : shaft.state === 'broken' ? 0.25 : weak;
    cabPower[shaft.index] += clampNum(target - cabPower[shaft.index], -dt * 3, dt * 3);
  }
  advanceSky(clampNum(getCurrentPhase().sky, 0, 1) * 3, dt);
}

// Скільки світла кабіна кидає на поверх f: найбільше з відчиненими дверима на тому самому поверсі
function getCabLight(shaft, f) {
  const near = Math.max(0, 1 - Math.abs(shaft.y - f) / 1.35);
  return Math.pow(near, 1.5) * cabPower[shaft.index] * (0.62 + 0.38 * shaft.doorProgress);
}
// Гра стоїть: пауза, вікно або звіт. Тоді ніщо в будинку не має тремтіти
function isSceneStill() { return !state.isDemo && (state.paused || state.gameOver); }

// Нерухомий будинок щокадру не перемальовуємо, щоб не гріти телефон. Спершу дограє світло,
// далі вистачає кількох кадрів на секунду: на випадок купівлі в магазині чи картинки, що довантажилася
const STILL_SETTLE_MS = 1500, STILL_FRAME_MS = 250;
let stillSince = 0, stillFrameAt = 0;
// Екрани на 120 Гц просять удвічі більше кадрів, ніж помічає око в цій грі. Малюємо кожен другий, щоб не гріти телефон.
// Екрани на 60, 90 і 100 Гц малюють усі
const MIN_FRAME_MS = 9;
let drawnAt = 0;
function isFrameNeeded(ts) {
  if (isTrailerOpen()) return false; // відео й будинок разом гріли б телефон
  if (window.innerWidth < 700 && !document.getElementById('albumModal').classList.contains('hidden')) return false; // на телефоні альбом закриває весь будинок
  if (!state || !isSceneStill()) {
    stillSince = 0;
    if (Math.abs(ts - drawnAt) < MIN_FRAME_MS) return false;
    drawnAt = ts;
    return true;
  }
  if (!stillSince) stillSince = ts;
  if (ts - stillSince > STILL_SETTLE_MS && ts - stillFrameAt < STILL_FRAME_MS) return false;
  stillFrameAt = ts;
  return true;
}
let sceneNow = 0; // на паузі цей час стоїть, тому ніщо не блимає ривками
function isShaftLive(shaft) { return hasLift(shaft) && getShaftW(shaft.index) >= 12; }

function render() {
  const { w, h } = layout;
  if (!state) { ctx.clearRect(0, 0, w, h); return; }
  const realNow = performance.now() / 1000;
  if (!isSceneStill()) sceneNow = realNow;
  const now = sceneNow;
  updateLights(realNow);
  const blend = getSkyBlend(), light = getSkyLight(blend);
  syncSkyUi(blend, blackoutLevel);
  // У темряві блекауту кабіна на генераторі світить найяскравіше
  light.spill = Math.max(light.spill, blackoutLevel * 0.95);
  light.glow = Math.max(light.glow, blackoutLevel * 1.1);

  ctx.save();
  if (cameraShake > 0 && !isSceneStill() && !reducedMotion.matches) ctx.translate((Math.random() - 0.5) * 24 * cameraShake, (Math.random() - 0.5) * 24 * cameraShake);

  ctx.drawImage(getBackdrop(blend.from, realNow * 1000), 0, 0, w, h);
  if (blend.t > 0.01) { ctx.globalAlpha = blend.t; ctx.drawImage(getBackdrop(blend.to, realNow * 1000), 0, 0, w, h); ctx.globalAlpha = 1; }
  else prepareBackdrop(blend.to);
  if (blackoutLevel > 0.01) { ctx.fillStyle = `rgba(4,7,24,${0.66 * blackoutLevel})`; ctx.fillRect(-20, -20, w + 40, h + 40); }

  const live = state.shafts.filter(isShaftLive);
  for (let f = 1; f <= NUM_FLOORS; f++) drawCorridorLight(f, light, live, now);
  for (const shaft of live) drawShaftLight(shaft, light, now);
  drawNewYearRoof(light, now);
  drawEmergencyLight();
  drawRareFloor(now);
  for (let f = 1; f <= NUM_FLOORS; f++) drawWaiting(f, light, now);
  for (const shaft of live) drawShaftCab(shaft, now);
  for (const shaft of state.shafts) {
    if (hasLift(shaft) || getShaftW(shaft.index) < 12) continue;
    if (shaft.locked) drawShaftPeek(ctx, shaft.index, now); else drawEmptyShaft(shaft, now);
  }
  if (state.mode === 'hardcore') drawLiftClasses();
  drawWalkers(light, live);
  drawCatEyes(now);
  drawDragPreview();
  drawEffects();
  ctx.restore();
}

function drawCorridorLight(f, light, live, now) {
  const top = layout.roofH + (NUM_FLOORS - f) * layout.floorH, h = layout.floorH - SLAB_H, w = getShaftX(0);
  const lamp = lampLevel[f] * (1 - blackoutLevel);

  ctx.globalCompositeOperation = 'screen'; // додає світло, але не засвічує світле до білих плям
  if (lamp > 0.02) { ctx.globalAlpha = light.lamp * lamp; drawCorridorPic(ctx, lookPics.get(`floor${f}-lamp`), top, w, h); }
  drawGarlandLight(f, light, now, top, w, h);
  if (state.waitingByFloor[f].some(p => getMood(p) === 2)) { // комусь уривається терпець
    ctx.globalAlpha = (reducedMotion.matches ? 0.3 : 0.22 + 0.13 * Math.sin(now * 7)) * (light.theme.light ? 0.7 : 1);
    ctx.drawImage(sideLightSprite('#ff4d5e'), 0, top, w, h);
  }
  for (const shaft of live) {
    const k = getCabLight(shaft, f) * light.spill * (1 - shaft.index * 0.16), color = CAB_LOOKS[shaft.brandId].light;
    if (k < 0.02) continue;
    ctx.globalAlpha = Math.min(1, k * 1.1); drawCorridorPic(ctx, tintedLight(`floor${f}-side`, color), top, w, h);
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// Номер поверху просто на стіні. У тісній черзі він маленький, на темній латці, щоб не закрити обличчя.
// Золотий із зіркою - тут чекає рідкісний сусід
function drawFloorPlate(f, light, small) {
  const top = layout.roofH + (NUM_FLOORS - f) * layout.floorH, rare = isRareWaiting(f), text = String(f), size = small ? 11 : Math.min(18, layout.floorH * 0.42);
  ctx.font = gameFont(size, small ? 800 : 700); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  if (small) {
    const w = 5 + 7 * text.length;
    fillRound(ctx, 0, top - 5, w, 14, 5, rare ? AMBER : 'rgba(14,16,32,0.92)');
    ctx.fillStyle = rare ? AMBER_INK : CREAM; ctx.fillText(text, 2.6, top + 2.8);
    return;
  }
  const x = 9, y = top + size * 0.86;
  ctx.lineJoin = 'round'; ctx.lineWidth = 3.4; ctx.strokeStyle = 'rgba(14,16,32,0.82)'; ctx.strokeText(text, x, y);
  ctx.fillStyle = rare ? AMBER : CREAM; ctx.fillText(text, x, y);
  if (!rare) return;
  const cx = x + ctx.measureText(text).width + 8;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 2.6 : 6; ctx.lineTo(cx + Math.cos(a) * r, y - 1 + Math.sin(a) * r); }
  ctx.closePath(); ctx.fillStyle = AMBER; ctx.strokeStyle = AMBER_INK; ctx.lineWidth = 1; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fill();
}

// Золоте світло на поверсі, де чекає рідкісний сусід
function isRareWaiting(f) { return state.waitingByFloor[f].some(p => ARCHETYPES[p.arch].rare); }
function drawRareFloor(now) {
  for (let f = 1; f <= NUM_FLOORS; f++) {
    if (!isRareWaiting(f)) continue;
    ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = reducedMotion.matches ? 0.4 : 0.34 + 0.16 * Math.sin(now * 4);
    ctx.drawImage(sideLightSprite(AMBER), 0, layout.roofH + (NUM_FLOORS - f) * layout.floorH, getShaftX(0), layout.floorH - SLAB_H);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  }
}

function drawShaftLight(shaft, light, now) {
  const s = shaft.index, x = getShaftX(s), w = getShaftW(s), { roofH, floorH } = layout, shaftH = NUM_FLOORS * floorH;
  const cabY = getCabCenter(s, shaft.y).y, color = CAB_LOOKS[shaft.brandId].light, power = cabPower[s];

  ctx.save();
  ctx.beginPath(); ctx.rect(x + 2.5, roofH, w - 5, shaftH + layout.baseH); ctx.clip();
  ctx.globalCompositeOperation = 'color-dodge'; // проявляє бетон, а не затягує його туманом
  ctx.globalAlpha = Math.min(1, light.glow * power);
  ctx.drawImage(glowSprite(darken(color, 0.4)), x - w * 0.7, cabY - floorH * 2.6, w * 2.4, floorH * 5.2);
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, 0.24 * light.glow * power);
  ctx.drawImage(glowSprite(color), x - w * 0.5, cabY - floorH * 1.9, w * 2, floorH * 3.8);
  for (const tr of shaft.trail) { // шлейф швидкого ліфта
    ctx.globalAlpha = tr.alpha * 0.7;
    ctx.drawImage(glowSprite(color), x, getCabCenter(s, tr.y).y - floorH * 0.7, w, floorH * 1.4);
  }
  for (const m of DUST_MOTES) { // порошинки видно лише у світлі кабіни
    if (m.shaftIdx !== s) continue;
    const my = roofH + m.ry * shaftH, near = 1 - Math.abs(my - cabY) / (floorH * 2.4);
    if (near <= 0) continue;
    ctx.globalAlpha = near * 0.55 * power; fillDot(ctx, x + m.rx * w + Math.sin(now * 1.4 + m.phase) * 3, my, m.size, color);
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  if (shaftHintTimer > 0 && !shaft.blackoutPaused) { // куди саме тиснути
    ctx.strokeStyle = `rgba(255,255,255,${Math.min(0.9, shaftHintTimer * 1.4)})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(x + 6, roofH + 4, w - 12, shaftH - 8, 10); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(214,218,230,0.32)'; // троси
  ctx.fillRect(x + w / 2 - 4.5, roofH, 1.3, cabY - roofH); ctx.fillRect(x + w / 2 + 3.2, roofH, 1.3, cabY - roofH);
  drawShaftStops(shaft, x, w);
  ctx.restore();
}

// Кола в шахті: куди їде цей ліфт. Повне бурштинове - наступна зупинка, з бурштиновим обідком - зупинка в черзі
// (крапки під номером показують, яка за порядком), зі світлим обідком - туди хоче хтось із кабіни
function drawShaftStops(shaft, x, w) {
  const goals = new Set([...shaft.passengers.map(p => p.toFloor), ...shaft.queue]);
  const target = shaft.targetFloor;
  if (target) goals.add(target);
  const { roofH, floorH } = layout, big = Math.min(15, floorH * 0.36, w * 0.3), gx = x + w / 2;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const f of goals) {
    if (Math.abs(f - shaft.y) < 0.55) continue;
    const gy = roofH + (NUM_FLOORS - f) * floorH + (floorH - SLAB_H) / 2, isTarget = f === target, order = isTarget ? 0 : shaft.queue.indexOf(f) + 1;
    const r = isTarget ? big : big * 0.84;
    if (isTarget) {
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45;
      ctx.drawImage(glowSprite(AMBER), gx - r * 2.2, gy - r * 2.2, r * 4.4, r * 4.4);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    }
    fillDot(ctx, gx, gy, r, isTarget ? AMBER : 'rgba(14,16,32,0.88)');
    if (!isTarget) { ctx.strokeStyle = order ? AMBER : 'rgba(255,233,207,0.6)'; ctx.lineWidth = order ? 2 : 1.4; ctx.stroke(); }
    ctx.font = gameFont(Math.round(r * 1.05)); ctx.fillStyle = isTarget ? AMBER_INK : order ? AMBER : CREAM;
    ctx.fillText(String(f), gx, gy + (order ? -1 : 0.8));
    if (order) for (let i = 0; i < order; i++) fillDot(ctx, gx + (i - (order - 1) / 2) * 4.4, gy + r * 0.62, 1.4, AMBER);
  }
}

// Найяскравіша кабіна біля поверху: від неї тінь і світла кромка
function getNearestLight(f, live) {
  let best = null;
  for (const shaft of live) {
    const power = getCabLight(shaft, f);
    if (power > (best ? best.power : 0.02)) best = { power, color: CAB_LOOKS[shaft.brandId].light, dy: shaft.y - f };
  }
  return best;
}
function getShadowPower(f, light, lit) {
  return Math.max((lit ? lit.power : 0) * 0.55 * light.spill, light.theme.light ? 0.14 : 0.2 * lampLevel[f]);
}
// Людина темніша там, де темно: уночі без лампи й у блекаут
function getPersonTone(f, light) { return Math.round(Math.max(blackoutLevel * 3.4, light.theme.light ? 0 : 2 * (1 - lampLevel[f]))); }

// Черга - це портрети з номерами. На повен зріст людину видно, коли вона йде
function drawWaiting(f, light, now) {
  const waiting = state.waitingByFloor[f];
  if (!waiting.length) { drawFloorPlate(f, light, false); return; }
  const tile = getQueueTiles(waiting.length), y = layout.roofH + (NUM_FLOORS - f) * layout.floorH + tile.top;
  const shown = waiting.map((p, i) => ({ p, x: tile.x(i) })).filter(t => !state.walkingIds.has(t.p.id)).reverse();
  for (const { p, x } of shown) drawPassengerBadge(ctx, x, y, p, tile, now);
  drawFloorPlate(f, light, tile.tight);
  for (const { p, x } of shown) drawPassengerTag(ctx, x, y, p, tile);
}

function drawWalkers(light, live) {
  for (const wk of state.walkers) {
    let jumpH = 0;
    if (wk.isBoarding) {
      const done = clampNum(Math.abs(wk.x - wk.startX) / Math.max(1, Math.abs(wk.targetX - wk.startX)), 0, 1);
      if (done > 0.65) jumpH = Math.sin((done - 0.65) / 0.35 * Math.PI) * 6.5;
    }
    // Хто проходить за чужою шахтою, той напівпрозорий, наче за склом
    const behind = live.some(sh => { const x = getShaftX(sh.index); return wk.x > x + 8 && wk.x < x + getShaftW(sh.index) - 8 && Math.abs(sh.y - wk.floor) > 0.4; });
    const lit = getNearestLight(wk.floor, live);
    drawPassenger(ctx, wk.x, wk.floor, wk.passenger, { walkPhase: wk.walkPhase, jumpH, alpha: behind ? 0.45 : 1, flip: wk.targetX < wk.startX, tone: getPersonTone(wk.floor, light), lit, shadow: getShadowPower(wk.floor, light, lit) });
  }
}

function drawShaftCab(shaft, now) {
  const s = shaft.index, w = getShaftW(s), center = getCabCenter(s, shaft.y), brand = BRAND_MAP[shaft.brandId];
  const cabW = Math.max(20, Math.min(w - 11, layout.cabMax)), cabH = layout.floorH - (layout.floorH < 40 ? 9 : 11), still = reducedMotion.matches || isSceneStill(), y = center.y - 2 + (reducedMotion.matches ? 0 : shaft.springOffset * 10);
  let x = center.x;
  if (shaft.brandId === 'sovlift' && shaft.state === 'moving' && !still) x += Math.sin(now * 48) * 0.8;
  if (shaft.shakeTimer > 0 && !still) x += (Math.random() - 0.5) * 6;

  const gap = shaft.state === 'moving' && shaft.targetFloor ? shaft.targetFloor - shaft.y : 0;
  drawElevatorCab(ctx, shaft.brandId, x, y, cabW, cabH, {
    doorProgress: shaft.doorProgress, floorNum: Math.round(shaft.y), dir: Math.abs(gap) > 0.05 ? Math.sign(gap) : 0,
    passengers: shaft.passengers.filter(p => !state.walkingIds.has(p.id)),
    isBroken: shaft.state === 'broken', brokenProg: shaft.brokenClicks / shaft.brokenClicksNeeded,
    arrivalPulse: shaft.arrivalPulse, isSelected: s === selectedShaftIdx && !state.isDemo,
    blackoutPaused: shaft.blackoutPaused, power: cabPower[s], load: getShaftWeight(shaft), capacity: brand.weightCap, boxes: brand.weightCap - getLiftSeats(shaft), now,
    playTime: state.timeElapsed, targetFloor: shaft.targetFloor, arrivesIn: gap ? Math.abs(gap) / (brand.speed * getCardFx('speed')) : Infinity
  });
  if (shaft.catTimer > 0) drawCabCat(shaft, x + cabW / 2, y - cabH / 2, Math.min(18, cabH * 0.45));
}
// Кіт, який щойно відправив ліфт не туди, визирає з кута кабіни
function drawCabCat(shaft, cx, cy, size) {
  const face = lookPics.get('cat-face'), r = size * (reducedMotion.matches ? 1 : Math.min(1, (CAT_SHOW_TIME - shaft.catTimer) / 0.15, shaft.catTimer / 0.15));
  const x = Math.min(cx, layout.w - size - 2), y = Math.max(cy, size + 2);
  if (!face || r <= 0) return;
  ctx.save();
  fillDot(ctx, x, y, r + 2, AMBER_INK); fillDot(ctx, x, y, r, AMBER);
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  const k = r * 2 / (FACE_CELL_H * 0.86);
  ctx.drawImage(face, 0, 0, FACE_CELL_W, FACE_CELL_H, x - FACE_CELL_W * k * FACE_CENTER, y - r, FACE_CELL_W * k, FACE_CELL_H * k);
  ctx.restore();
}

// Хардкор: під шахтою видно, який там ліфт і скільки разів йому ще є куди гіршати. Самі порожні риски - наступна скарга вже не до нього
function drawLiftClasses() {
  const top = layout.roofH + NUM_FLOORS * layout.floorH + 2, h = layout.baseH - 4, inRow = h < 26, steps = ELEVATOR_BRANDS.length - 1;
  ctx.textBaseline = 'middle'; ctx.font = gameFont(12);
  for (const shaft of state.shafts) {
    const x = getShaftX(shaft.index) + 5, w = getShaftW(shaft.index) - 10, tier = getLiftTier(shaft), { short } = BRAND_MAP[shaft.brandId];
    const barW = inRow ? Math.min(64, w * 0.3) : Math.min(72, w - 14), step = barW / steps, barX = inRow ? x + w - barW - 7 : x + (w - barW) / 2, barY = top + (inRow ? h / 2 - 2 : h * 0.74 - 1);
    const name = ctx.measureText(short).width > (inRow ? w - barW - 20 : w - 8) ? short.split(' ')[0] : short; // «Сяйво Люкс» на вузькому екрані - просто «Сяйво»
    fillRound(ctx, x, top, w, h, 6, 'rgba(14,16,32,0.9)');
    ctx.fillStyle = tier ? CREAM : BAD; ctx.textAlign = inRow ? 'left' : 'center';
    ctx.fillText(name, inRow ? x + 8 : x + w / 2, top + (inRow ? h / 2 + 0.8 : h * 0.38));
    for (let i = 0; i < steps; i++) fillRound(ctx, barX + i * step + 1.2, barY, step - 2.4, 4, 2, i < tier ? GOOD : 'rgba(255,233,207,0.22)');
  }
}

// Порожня шахта: троси з гаком і пунктирне місце для ліфта над кнопкою, яка його ставить. Вистачає грошей - місце світиться
function drawEmptyShaft(shaft, now) {
  const s = shaft.index, x = getShaftX(s), w = getShaftW(s), { roofH, floorH } = layout, can = state.coins >= getNextLiftOffer(s).cost;
  const cabW = Math.max(20, Math.min(w - 11, layout.cabMax)), cabH = floorH - (floorH < 40 ? 9 : 11), { x: cx, y } = getCabCenter(s, shaft.y), cy = y - 2;
  const still = reducedMotion.matches || isSceneStill();
  ctx.save();
  ctx.beginPath(); ctx.rect(x + 2.5, roofH, w - 5, NUM_FLOORS * floorH); ctx.clip();
  drawHook(ctx, cx, roofH, floorH * 2.4, still ? 0 : Math.sin(now * 1.3) * 0.035);
  if (can) {
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45 + (still ? 0 : 0.2 * Math.sin(now * 3.4));
    ctx.drawImage(glowSprite(AMBER), cx - cabW, cy - cabH * 1.4, cabW * 2, cabH * 2.8);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  }
  fillRound(ctx, cx - cabW / 2, cy - cabH / 2, cabW, cabH, 7, 'rgba(14,16,32,0.72)');
  ctx.strokeStyle = can ? AMBER : 'rgba(255,233,207,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([7, 5]);
  ctx.beginPath(); ctx.roundRect(cx - cabW / 2, cy - cabH / 2, cabW, cabH, 7); ctx.stroke(); ctx.setLineDash([]);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = gameFont(13); ctx.fillStyle = can ? AMBER : CREAM;
  if (cabW >= 62) ctx.fillText('+ Ліфт', cx, cy + 0.8);
  ctx.restore();
}
function drawHook(c, cx, top, length, angle) {
  c.save();
  c.translate(cx, top); c.rotate(angle);
  c.fillStyle = 'rgba(214,218,230,0.5)'; c.fillRect(-3.9, 0, 1.3, length); c.fillRect(2.6, 0, 1.3, length);
  c.fillStyle = '#d99a4a'; c.beginPath(); c.roundRect(-7, length - 1, 14, 8, 2.5); c.fill();
  c.strokeStyle = '#d6dae6'; c.lineWidth = 2.6; c.lineCap = 'round';
  c.beginPath(); c.moveTo(0, length + 7); c.lineTo(0, length + 11); c.arc(0, length + 16, 5, -Math.PI / 2, Math.PI * 0.8); c.stroke();
  c.restore();
}
// Та сама порожня шахта для картки в магазині, 58 на 58
function drawEmptyShaftPic(c) {
  c.fillStyle = '#2a2d3c'; c.fillRect(9, 0, 40, 58);
  c.fillStyle = 'rgba(6,8,20,0.45)'; c.fillRect(9, 0, 7, 58); c.fillRect(42, 0, 7, 58);
  drawHook(c, 29, 0, 22, 0);
}

// Край наступної шахти з ціною. Коли грошей вистачає, табличка світиться золотом
function drawShaftPeek(c, s, now) {
  const { cost } = getNextShaftOffer(), can = state.coins >= cost, { roofH, floorH } = layout, wallH = NUM_FLOORS * floorH;
  const x = getShaftX(s), width = getShaftW(s), plateW = Math.min(width - 4, 112), plateH = Math.min(156, Math.max(124, wallH * 0.36), wallH - 12);
  const cx = x + width / 2 + 1, cy = roofH + wallH / 2, left = cx - plateW / 2, top = cy - plateH / 2;
  c.save();
  c.fillStyle = 'rgba(8,10,24,0.55)'; c.fillRect(x + 2.5, roofH, width - 2.5, wallH);
  if (can) {
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.5 + (reducedMotion.matches ? 0 : 0.22 * Math.sin(now * 3.4));
    c.drawImage(glowSprite(AMBER), cx - plateW * 1.3, cy - plateH, plateW * 2.6, plateH * 2);
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  }
  fillRound(c, left, top, plateW, plateH, 12, can ? AMBER : '#1f2340');
  if (!can) { c.strokeStyle = 'rgba(255,183,94,0.45)'; c.lineWidth = 1.2; c.beginPath(); c.roundRect(left, top, plateW, plateH, 12); c.stroke(); }

  const ink = can ? AMBER_INK : AMBER;
  c.strokeStyle = ink; c.lineWidth = 3; c.lineCap = 'round';
  c.beginPath(); c.moveTo(cx - 6, top + 18); c.lineTo(cx + 6, top + 18); c.moveTo(cx, top + 12); c.lineTo(cx, top + 24); c.stroke();
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = can ? ink : CREAM; c.font = gameFont(13);
  if (plateH < 120) { /* назва не вміщується, досить плюса й ціни */ }
  else if (width < 90) { c.save(); c.translate(cx, cy + (plateH < 140 ? -5 : 1)); c.rotate(-Math.PI / 2); c.fillText(`Шахта ${s + 1}`, 0, 0); c.restore(); }
  else c.fillText(`Шахта ${s + 1}`, cx, cy);
  c.fillStyle = ink; c.font = gameFont(13, 800);
  c.fillText(formatNum(cost), cx, top + plateH - 27); c.fillText('₴', cx, top + plateH - 12);
  c.restore();
}

function drawEmergencyLight() {
  if (blackoutLevel < 0.05) return;
  const x = getShaftX(0) / 2;
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = blackoutLevel * 0.6;
  for (let f = 1; f <= NUM_FLOORS; f++) ctx.drawImage(glowSprite('#ff5a4a'), x - 26, layout.roofH + (NUM_FLOORS - f) * layout.floorH - 21, 52, 46);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}
function drawCatEyes(now) {
  if (Math.sin(now * 0.7) < -0.9) return; // кліпає
  const cat = getCatPos();
  fillDot(ctx, cat.x - cat.gap / 2, cat.y, cat.size, '#e8f06a'); fillDot(ctx, cat.x + cat.gap / 2, cat.y, cat.size, '#e8f06a');
}

// Кабіну тягнуть пальцем: підсвічуємо поверх і показуємо його номер збоку, щоб палець не закривав
function drawDragPreview() {
  for (const { dragging, shaftIdx, targetFloor } of drags.values()) if (dragging) drawDragTarget(shaftIdx, targetFloor);
}
function drawDragTarget(s, floor) {
  const x = getShaftX(s), w = getShaftW(s), top = layout.roofH + (NUM_FLOORS - floor) * layout.floorH, h = layout.floorH - SLAB_H;
  fillRound(ctx, x + 6, top + 2, w - 12, h - 3, 10, 'rgba(255,183,94,0.22)');
  ctx.strokeStyle = AMBER; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.roundRect(x + 6, top + 2, w - 12, h - 3, 10); ctx.stroke();
  const bx = s === 0 ? x + w + 20 : x - 20, by = top + h / 2;
  fillRound(ctx, clampNum(bx, 20, layout.w - 20) - 17, by - 16, 34, 32, 10, AMBER);
  ctx.fillStyle = AMBER_INK; ctx.font = gameFont(18, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(floor), clampNum(bx, 20, layout.w - 20), by + 1);
}

function drawEffects() {
  for (const pt of state.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
    fillDot(ctx, pt.x, pt.y, pt.size, pt.color);
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const pop of state.popups) {
    ctx.globalAlpha = clampNum(pop.life / pop.maxLife * 2, 0, 1);
    if (pop.bonus) { drawBonusPopup(pop); continue; }
    ctx.font = gameFont(12.5);
    const half = ctx.measureText(pop.text).width / 2 + 9, x = clampNum(pop.x, half + 2, Math.max(half + 2, layout.w - half - 2));
    fillRound(ctx, x - half, pop.y - 10, half * 2, 20, 10, 'rgba(14,16,32,0.92)');
    ctx.fillStyle = pop.color; ctx.fillText(pop.text, x, pop.y + 0.8);
  }
  ctx.globalAlpha = 1;
}

// Множник балів чи чайових: спливає великим біля ліфта, двічі блимає і зникає
function drawBonusPopup(pop) {
  const age = pop.maxLife - pop.life, still = reducedMotion.matches, grow = still ? 1 : 1 + 0.5 * Math.max(0, 1 - age / 0.18);
  if (!still && age < 0.75) ctx.globalAlpha *= 0.65 + 0.35 * Math.cos(age * Math.PI * 2 / 0.375);
  ctx.font = gameFont(20, 800);
  const half = ctx.measureText(pop.text).width / 2 + 2, x = clampNum(pop.x, half + 4, Math.max(half + 4, layout.w - half - 4));
  ctx.save();
  ctx.translate(x, pop.y); ctx.scale(grow, grow);
  ctx.lineJoin = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(14,16,32,0.92)'; ctx.strokeText(pop.text, 0, 0);
  ctx.fillStyle = pop.color; ctx.fillText(pop.text, 0, 0);
  ctx.restore();
}

let coinsShown = false;
function updateAndRenderFlyingCoins(dt) {
  if (!coinsShown && flyingCoins.length === 0) return; // порожній екран стирати не треба
  fxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  coinsShown = flyingCoins.length > 0;
  for (let i = flyingCoins.length - 1; i >= 0; i--) {
    const fc = flyingCoins[i];
    fc.t += dt / fc.dur;
    fc.spin += dt * 16;
    if (fc.t < 0) continue;
    if (fc.t >= 1) {
      flyingCoins.splice(i, 1);
      popCashPill();
      continue;
    }
    const u = 1 - fc.t;
    const x = u * u * fc.sx + 2 * u * fc.t * fc.cx + fc.t * fc.t * fc.ex;
    const y = u * u * fc.sy + 2 * u * fc.t * fc.cy + fc.t * fc.t * fc.ey;
    const rx = Math.max(2, Math.abs(Math.cos(fc.spin)) * 6);

    fxCtx.fillStyle = AMBER;
    fxCtx.beginPath(); fxCtx.ellipse(x, y, rx, 6, 0, 0, Math.PI * 2); fxCtx.fill();
    fxCtx.strokeStyle = CREAM; fxCtx.lineWidth = 1.4; fxCtx.stroke();
  }
}
