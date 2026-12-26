// =========================================================================
// 8. MANUAL-ONLY POINTER (SHAFT TAP + DRAG & DROP) & KEYBOARD
// =========================================================================
function getCanvasCoords(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

// Ремонт - це серія швидких дотиків. Зайві після останнього удару не мають відправляти ліфт
const REPAIR_TAP_GUARD_MS = 600;
let lastRepairTapAt = -Infinity, lastRepairShaft = -1, lastRepairFloor = 0;
// Полагоджена кабіна їде з-під пальця, тому зайвий дотик може лягти і на кабіну, і поруч. Далекий поверх - це вже свідома команда
function isRepairEcho(shaftIdx, floor) {
  return shaftIdx === lastRepairShaft && Math.abs(floor - lastRepairFloor) <= 1 && performance.now() - lastRepairTapAt < REPAIR_TAP_GUARD_MS;
}
// Так само зайвий дотик по порожній шахті не має відправляти щойно встановлений ліфт
const NEW_LIFT_TAP_GUARD_MS = 500;
// Запізнілий дотик після вибору картки дня не має купувати шахту. Ліфтами керувати можна одразу
const CARD_PICK_TAP_GUARD_MS = 500;

canvas.addEventListener('pointerdown', (e) => {
  if (!state || state.isDemo || !state.running || state.paused || state.gameOver) return;
  e.preventDefault();
  sfx.init();
  drags.delete(e.pointerId);
  const { x, y } = getCanvasCoords(e);
  // Фундамент - не поверх. Кілька пікселів запасу, бо палець часто лягає трохи нижче першого
  if (y <= layout.roofH || y > layout.roofH + NUM_FLOORS * layout.floorH + 8) return;

  const row = Math.floor((y - layout.roofH) / layout.floorH);
  const floor = Math.max(1, Math.min(NUM_FLOORS, NUM_FLOORS - row));

  // 100% Manual Shaft Control: tapping left lobby NEVER auto-dispatches a lift
  if (x < layout.lobbyW + 5) {
    shaftHintTimer = 0.75;
    if (!shownManualHint) {
      shownManualHint = true;
      showToast('Тисни на поверх у шахті');
    }
    return;
  }

  const shaftIdx = getShaftAt(x);
  if (shaftIdx < 0) return;

  const shaft = state.shafts[shaftIdx];
  if (shaft.locked) {
    if (performance.now() - cardPickedAt >= CARD_PICK_TAP_GUARD_MS) unlockShaft(shaftIdx);
    return;
  }
  if (!hasLift(shaft)) {
    if (performance.now() - cardPickedAt >= CARD_PICK_TAP_GUARD_MS) tapEmptyShaft(shaftIdx, floor);
    return;
  }
  if (shaftIdx === lastFilledShaft && performance.now() - shaftFilledAt < NEW_LIFT_TAP_GUARD_MS) return;
  // Лагодити можна й під час блекауту, тому поломка йде першою
  if (shaft.state === 'broken') { lastRepairTapAt = performance.now(); lastRepairShaft = shaftIdx; lastRepairFloor = floor; repairShaftClick(shaftIdx); return; }
  if (shaft.blackoutPaused) { showToast('Блекаут: їде лише ліфт на генераторі'); return; }

  selectedShaftIdx = shaftIdx;

  const cabC = getCabCenter(shaftIdx, shaft.y);
  if (Math.abs(y - cabC.y) <= layout.floorH * 0.58) {
    drags.set(e.pointerId, { dragging: false, shaftIdx, startX: x, startY: y, targetFloor: floor });
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  } else if (!isRepairEcho(shaftIdx, floor)) {
    dispatchShaftToFloor(shaftIdx, floor, false);
  }
});

canvas.addEventListener('pointermove', (e) => {
  const drag = drags.get(e.pointerId);
  if (!drag) return;
  const { x, y } = getCanvasCoords(e);
  if (!drag.dragging && Math.hypot(x - drag.startX, y - drag.startY) > 10) {
    drag.dragging = true;
  }
  if (drag.dragging) {
    const row = Math.floor((y - layout.roofH) / layout.floorH);
    drag.targetFloor = Math.max(1, Math.min(NUM_FLOORS, NUM_FLOORS - row));
  }
});

function finishDrag(pointerId, commit) {
  const drag = drags.get(pointerId);
  if (!drag) return;
  const { dragging, shaftIdx, targetFloor } = drag;
  const shaft = state && state.shafts[shaftIdx];
  drags.delete(pointerId);
  if (commit && dragging) {
    dispatchShaftToFloor(shaftIdx, targetFloor, true);
  } else if (isRepairEcho(shaftIdx, targetFloor)) {
    // нічого: це зайвий удар ключем
  } else if (commit && shaft && shaft.queue.includes(targetFloor)) {
    dispatchShaftToFloor(shaftIdx, targetFloor, false); // кабіна поруч, але торкнулися зупинки з черги: прибираємо її
  } else if (commit && shaft && shaft.state === 'idle') {
    // Простий дотик до кабіни, що стоїть: відчинити двері тим, хто чекає на цьому поверсі,
    // а якщо вона застрягла між поверхами - доїхати до того, якого торкнулися
    dispatchShaftToFloor(shaftIdx, targetFloor, false);
  }
}

canvas.addEventListener('pointerup', e => finishDrag(e.pointerId, true));
canvas.addEventListener('pointercancel', e => finishDrag(e.pointerId, false));

window.addEventListener('keydown', (e) => {
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
  if (!state || state.isDemo || !state.running || state.gameOver || tutActive || e.ctrlKey || e.metaKey || e.altKey) return;
  // Літери беремо за місцем на клавіатурі: в українській розкладці P - це «з», а B - «и»
  const k = e.key === 'Escape' ? 'pause' : { KeyP: 'pause', KeyB: 'shop' }[e.code] || e.key;
  if (e.repeat && k !== ' ') return; // клавішу тримають: пауза не має блимати
  if (k === 'pause') { togglePause(); return; }
  if (k === 'shop') {
    if (document.getElementById('shopModal').classList.contains('hidden')) openShop('lifts', selectedShaftIdx);
    else closeShop();
    return;
  }
  if (state.paused) return;
  if (k === '1' || k === '2' || k === '3') {
    const idx = parseInt(k, 10) - 1;
    const sh = state.shafts[idx];
    if (sh && hasLift(sh) && !sh.blackoutPaused) {
      selectedShaftIdx = idx;
    }
  } else if (k === ' ') {
    e.preventDefault();
    const broken = state.shafts.find(s => s.state === 'broken');
    if (broken) repairShaftClick(broken.index);
  }
});
