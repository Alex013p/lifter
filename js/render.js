// =========================================================================
// 7. КАДР ГРИ: БУДИНОК, ШАХТИ, СВІТЛО Й ПАСАЖИРИ
// =========================================================================
function resizeCanvas() {
  const rect = wrapper.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(rect.width * dpr);
  canvas.height = Math.floor(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  fxCanvas.width = Math.floor(window.innerWidth * dpr);
  fxCanvas.height = Math.floor(window.innerHeight * dpr);
  fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  layout.w = rect.width;
  layout.h = rect.height;
  const short = rect.height < 340; // телефон боком: висоту віддаємо поверхам
  layout.roofH = rect.width < 520 ? 46 : rect.height < 215 ? 34 : short ? 42 : 54;
  // Поверхи цілі в пікселях, щоб не було щілин. Залишок іде у фундамент: він відділяє перший поверх від кнопок під шахтами
  const minBase = short ? 10 : clampNum(rect.height * 0.034, 20, 40);
  layout.floorH = Math.max(20, Math.floor((rect.height - layout.roofH - minBase) / NUM_FLOORS));
  layout.baseH = rect.height - layout.roofH - NUM_FLOORS * layout.floorH;
  resetBackdrop();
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
  const blackout = Boolean(state.activeEvent && state.activeEvent.id === 'blackout');
  blackoutLevel += clampNum((blackout ? 1 : 0) - blackoutLevel, -dt * 2.2, dt * 2.2);
  for (let f = 1; f <= NUM_FLOORS; f++) {
    // Лампа з датчиком руху: горить лише там, де хтось є
    const busy = state.waitingByFloor[f].length > 0 || state.walkers.some(wk => wk.floor === f);
    lampLevel[f] += clampNum((busy ? 1 : 0) - lampLevel[f], -dt * 1.6, dt * 5);
  }
  for (const shaft of state.shafts) {
    const target = shaft.blackoutPaused ? 0 : shaft.state === 'broken' ? 0.25 : 1;
    cabPower[shaft.index] += clampNum(target - cabPower[shaft.index], -dt * 3, dt * 3);
  }
  advanceSky(clampNum(getCurrentPhase().sky, 0, 1) * 3, dt);
}

// Скільки світла кабіна кидає на поверх f: найбільше з відчиненими дверима на тому самому поверсі
function getCabLight(shaft, f) {
  const near = Math.max(0, 1 - Math.abs(shaft.y - f) / 1.35);
  return Math.pow(near, 1.5) * cabPower[shaft.index] * (0.62 + 0.38 * shaft.doorProgress);
}
function isShaftLive(shaft) { return !shaft.locked && Boolean(shaft.brandId) && getShaftW(shaft.index) >= 12; }

function render() {
  const { w, h } = layout;
  if (!state) { ctx.clearRect(0, 0, w, h); return; }
  const now = performance.now() / 1000;
  updateLights(now);
  const blend = getSkyBlend(), light = getSkyLight(blend);
  syncSkyUi(blend, light.theme, blackoutLevel);
  // У темряві блекауту кабіна на генераторі світить найяскравіше
  light.spill = Math.max(light.spill, blackoutLevel * 0.95);
  light.glow = Math.max(light.glow, blackoutLevel * 1.1);

  ctx.save();
  if (cameraShake > 0 && !state.paused && !reducedMotion.matches) ctx.translate((Math.random() - 0.5) * 24 * cameraShake, (Math.random() - 0.5) * 24 * cameraShake);

  ctx.drawImage(getBackdrop(blend.from, now * 1000), 0, 0, w, h);
  if (blend.t > 0.01) { ctx.globalAlpha = blend.t; ctx.drawImage(getBackdrop(blend.to, now * 1000), 0, 0, w, h); ctx.globalAlpha = 1; }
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
  for (const shaft of state.shafts) if (shaft.locked && getShaftW(shaft.index) >= 12) drawShaftPeek(ctx, shaft.index, now, light.theme);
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

// Номер поверху на табличці: читається за будь-якого світла. У тісній черзі табличка маленька, щоб не закрити обличчя.
// Золота з зіркою - тут чекає рідкісний сусід
function drawFloorPlate(f, light, small) {
  const top = layout.roofH + (NUM_FLOORS - f) * layout.floorH, pale = light.theme.light && blackoutLevel < 0.5, rare = isRareWaiting(f);
  const x = small ? 0 : 7, y = small ? top - 5 : top + 6, w = small ? 12 : 22, h = small ? 14 : 22;
  fillRound(ctx, x, y, w, h, small ? 5 : 7, rare ? '#ffcf4a' : pale ? 'rgba(255,255,255,0.94)' : 'rgba(14,20,46,0.9)');
  if (!small && !rare) fillRound(ctx, x + 2, y + 1, 18, 9, 5, pale ? '#ffffff' : 'rgba(255,255,255,0.16)');
  ctx.font = `800 ${small ? 11 : 15}px Manrope, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = rare ? '#3d2300' : pale ? '#24375f' : '#ffffff'; ctx.fillText(String(f), x + w / 2, y + h / 2 + 0.8);
  if (!rare || small) return;
  ctx.beginPath(); // зірка на розі таблички
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 3.8 : 8.5; ctx.lineTo(x + w + Math.cos(a) * r, y + 3 + Math.sin(a) * r); }
  ctx.closePath(); ctx.fillStyle = '#fff3b0'; ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 1.4; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fill();
}

// Золоте світло на поверсі, де чекає рідкісний сусід
function isRareWaiting(f) { return state.waitingByFloor[f].some(p => ARCHETYPES[p.arch].rare); }
function drawRareFloor(now) {
  for (let f = 1; f <= NUM_FLOORS; f++) {
    if (!isRareWaiting(f)) continue;
    ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = reducedMotion.matches ? 0.4 : 0.34 + 0.16 * Math.sin(now * 4);
    ctx.drawImage(sideLightSprite('#ffc53d'), 0, layout.roofH + (NUM_FLOORS - f) * layout.floorH, getShaftX(0), layout.floorH - SLAB_H);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  }
}

function drawShaftLight(shaft, light, now) {
  const s = shaft.index, x = getShaftX(s), w = getShaftW(s), { roofH, floorH } = layout, shaftH = NUM_FLOORS * floorH;
  const cabY = getCabCenter(s, shaft.y).y, color = CAB_LOOKS[shaft.brandId].light, power = cabPower[s];

  ctx.save();
  ctx.beginPath(); ctx.rect(x + 3.5, roofH, w - 7, shaftH + layout.baseH); ctx.clip();
  ctx.globalCompositeOperation = 'color-dodge'; // проявляє цеглу, а не затягує її туманом
  ctx.globalAlpha = Math.min(1, 0.95 * light.glow * power);
  ctx.drawImage(glowSprite(darken(color, 0.42)), x - w * 0.35, cabY - floorH * 2.4, w * 1.7, floorH * 4.8);
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, 0.16 * light.glow * power);
  ctx.drawImage(glowSprite(color), x - w * 0.35, cabY - floorH * 1.8, w * 1.7, floorH * 3.6);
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
  drawShaftStops(shaft, x, w, color);
  ctx.restore();

  // Шків на даху
  ctx.save();
  ctx.translate(x + w / 2, roofH / 2 + 1); ctx.rotate(shaft.sheaveAngle);
  fillDot(ctx, 0, 0, 9.5, '#d5deee'); fillDot(ctx, 0, 0, 6.6, '#5d6b8a');
  ctx.fillStyle = '#d5deee'; ctx.fillRect(-7.6, -1.3, 15.2, 2.6); ctx.fillRect(-1.3, -7.6, 2.6, 15.2);
  fillDot(ctx, 0, 0, 2.4, power > 0.5 ? color : '#7d8799');
  ctx.restore();
}

// Позначки поверхів у шахті. Яскрава - куди ліфт їде зараз, жовта - зупинка в черзі, крапки під номером
// показують, яка вона за порядком. Темна - туди хоче хтось із кабіни
function drawShaftStops(shaft, x, w, color) {
  const goals = new Set([...shaft.passengers.map(p => p.toFloor), ...shaft.queue]);
  if (shaft.targetFloor) goals.add(shaft.targetFloor);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '800 12px Manrope, sans-serif';
  for (const f of goals) {
    if (Math.abs(f - shaft.y) < 0.55) continue;
    const gx = x + w - 17, gy = layout.roofH + (NUM_FLOORS - f) * layout.floorH + 13, isTarget = f === shaft.targetFloor, order = shaft.queue.indexOf(f) + 1;
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = isTarget ? 0.8 : 0.4;
    ctx.drawImage(glowSprite(order && !isTarget ? '#ffc53d' : color), gx - 24, gy - 24, 48, 48);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    fillRound(ctx, gx - 10, gy - 10, 20, order && !isTarget ? 24 : 20, 7, isTarget ? lighten(color, 0.3) : order ? '#ffcf4a' : '#141c36');
    ctx.fillStyle = isTarget || order ? '#141c36' : '#ffffff'; ctx.fillText(String(f), gx, gy + 0.6);
    if (order && !isTarget) for (let i = 0; i < order; i++) fillDot(ctx, gx + (i - (order - 1) / 2) * 5, gy + 9.5, 1.6, '#3d2300');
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
  const cabW = Math.max(20, Math.min(w - 16, layout.cabMax)), cabH = layout.floorH - (layout.floorH < 40 ? 9 : 11), still = reducedMotion.matches, y = center.y - 2 + (still ? 0 : shaft.springOffset * 10);
  let x = center.x;
  if (shaft.brandId === 'sovlift' && shaft.state === 'moving' && !still) x += Math.sin(now * 48) * 0.8;
  if (shaft.shakeTimer > 0 && !still) x += (Math.random() - 0.5) * 6;

  ctx.fillStyle = 'rgba(196,202,214,0.6)'; // троси
  ctx.fillRect(center.x - 5, layout.roofH, 1.6, y - cabH / 2 - layout.roofH); ctx.fillRect(center.x + 3.4, layout.roofH, 1.6, y - cabH / 2 - layout.roofH);

  const gap = shaft.state === 'moving' && shaft.targetFloor ? shaft.targetFloor - shaft.y : 0;
  drawElevatorCab(ctx, shaft.brandId, x, y, cabW, cabH, {
    doorProgress: shaft.doorProgress, floorNum: Math.round(shaft.y), dir: Math.abs(gap) > 0.05 ? Math.sign(gap) : 0,
    passengers: shaft.passengers.filter(p => !state.walkingIds.has(p.id)),
    isBroken: shaft.state === 'broken', brokenProg: shaft.brokenClicks / shaft.brokenClicksNeeded,
    arrivalPulse: shaft.arrivalPulse, isSelected: s === selectedShaftIdx && !state.isDemo,
    blackoutPaused: shaft.blackoutPaused, power: cabPower[s], load: getShaftWeight(shaft), capacity: brand.weightCap, now,
    playTime: state.timeElapsed, targetFloor: shaft.targetFloor, arrivesIn: gap ? Math.abs(gap) / (brand.speed * getCardFx('speed')) : Infinity
  });
}

// Край наступної шахти з ціною. Коли грошей вистачає, табличка світиться золотом
function drawShaftPeek(c, s, now, theme) {
  const { cost } = getNextShaftOffer(), can = state.coins >= cost, { roofH, floorH } = layout, wallH = NUM_FLOORS * floorH;
  const x = getShaftX(s), width = getShaftW(s), plateW = Math.min(width - 4, 112), plateH = Math.min(156, Math.max(124, wallH * 0.36), wallH - 12);
  const cx = x + width / 2 + 1, cy = roofH + wallH / 2, left = cx - plateW / 2, top = cy - plateH / 2;
  c.save();
  c.fillStyle = theme.light ? 'rgba(20,34,70,0.34)' : 'rgba(3,6,18,0.5)'; c.fillRect(x + 3, roofH, width - 3, wallH);
  if (can) {
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.55 + (reducedMotion.matches ? 0 : 0.25 * Math.sin(now * 3.4));
    c.drawImage(glowSprite('#ffc53d'), cx - plateW * 1.3, cy - plateH, plateW * 2.6, plateH * 2);
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  }
  fillRound(c, left, top, plateW, plateH, 11, can ? linGrad(c, 0, top, 0, top + plateH, '#ffe48a', '#ffc83f', '#f7a81b') : linGrad(c, 0, top, 0, top + plateH, '#33406b', '#151d3a'));
  fillRound(c, left + 2.5, top + 2.5, plateW - 5, plateH * 0.34, 9, linGrad(c, 0, top, 0, top + plateH * 0.36, `rgba(255,255,255,${can ? 0.7 : 0.26})`, 'rgba(255,255,255,0.02)'));
  c.strokeStyle = can ? '#fff3c4' : 'rgba(255,207,74,0.75)'; c.lineWidth = 1.4; c.beginPath(); c.roundRect(left, top, plateW, plateH, 11); c.stroke();

  const ink = can ? '#3d2300' : '#ffdf8a';
  c.strokeStyle = ink; c.lineWidth = 3; c.lineCap = 'round';
  c.beginPath(); c.moveTo(cx - 6, top + 17); c.lineTo(cx + 6, top + 17); c.moveTo(cx, top + 11); c.lineTo(cx, top + 23); c.stroke();
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = can ? ink : '#ffffff'; c.font = '800 13px Manrope, sans-serif';
  if (plateH < 120) { /* назва не вміщується, досить плюса й ціни */ }
  else if (width < 90) { c.save(); c.translate(cx, cy + (plateH < 140 ? -5 : 1)); c.rotate(-Math.PI / 2); c.fillText(`Шахта ${s + 1}`, 0, 0); c.restore(); }
  else c.fillText(`Шахта ${s + 1}`, cx, cy);
  c.fillStyle = ink; c.font = '800 13px Manrope, sans-serif';
  c.fillText(String(cost), cx, top + plateH - 27); c.fillText('₴', cx, top + plateH - 12);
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
  if (!dragState.active || !dragState.dragging || dragState.targetFloor === null) return;
  const s = dragState.shaftIdx, x = getShaftX(s), w = getShaftW(s), top = layout.roofH + (NUM_FLOORS - dragState.targetFloor) * layout.floorH, h = layout.floorH - SLAB_H;
  fillRound(ctx, x + 6, top + 2, w - 12, h - 3, 10, 'rgba(255,255,255,0.2)');
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.roundRect(x + 6, top + 2, w - 12, h - 3, 10); ctx.stroke();
  const bx = s === 0 ? x + w + 20 : x - 20, by = top + h / 2;
  fillRound(ctx, clampNum(bx, 20, layout.w - 20) - 17, by - 16, 34, 32, 10, '#ffffff');
  ctx.fillStyle = '#141c36'; ctx.font = '800 18px Manrope, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(dragState.targetFloor), clampNum(bx, 20, layout.w - 20), by + 1);
}

function drawEffects() {
  for (const pt of state.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
    fillDot(ctx, pt.x, pt.y, pt.size, pt.color);
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '800 12px Manrope, sans-serif';
  for (const pop of state.popups) {
    ctx.globalAlpha = clampNum(pop.life / pop.maxLife * 2, 0, 1);
    const half = ctx.measureText(pop.text).width / 2 + 9, x = clampNum(pop.x, half + 2, Math.max(half + 2, layout.w - half - 2));
    fillRound(ctx, x - half, pop.y - 10, half * 2, 20, 10, 'rgba(10,16,38,0.9)');
    ctx.fillStyle = pop.color; ctx.fillText(pop.text, x, pop.y + 0.8);
  }
  ctx.globalAlpha = 1;
}

function updateAndRenderFlyingCoins(dt) {
  fxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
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

    fxCtx.fillStyle = '#fbbf24';
    fxCtx.beginPath(); fxCtx.ellipse(x, y, rx, 6, 0, 0, Math.PI * 2); fxCtx.fill();
    fxCtx.strokeStyle = '#fef08a'; fxCtx.lineWidth = 1.4; fxCtx.stroke();
  }
}
