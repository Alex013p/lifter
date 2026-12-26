// =========================================================================
// 6. MANUAL SHAFT DISPATCH, REPAIR & SHAFT UNLOCKS
// =========================================================================
// Наступна зачинена шахта: { shaftIdx, cost } або null, якщо відкрито всі. Відкриваються лише по черзі
function getNextShaftOffer() {
  const sh = state && state.shafts.find(s => s.locked);
  return sh ? { shaftIdx: sh.index, cost: getShaftCost(state.mode, sh.index) } : null;
}

// Одразу після купівлі під пальцем опиняється пропозиція наступної шахти, тому другий дотик не рахується
const SHAFT_UNLOCK_PAUSE_MS = 900;
let shaftUnlockedAt = -Infinity;

function unlockShaft(shaftIdx, fromShop = false) {
  const offer = getNextShaftOffer();
  if (!offer || offer.shaftIdx !== shaftIdx || performance.now() - shaftUnlockedAt < SHAFT_UNLOCK_PAUSE_MS) return false;
  const num = shaftIdx + 1;
  if (!buyShaft(shaftIdx)) {
    showToast(`На ${num}-${num === 2 ? 'гу' : 'тю'} шахту бракує ${offer.cost - state.coins} ₴`);
    return false;
  }
  shaftUnlockedAt = performance.now();

  const label = `Шахту ${num} відкрито!`;
  if (fromShop) {
    pendingInstallFx.push({ shaftIdx, color: GOOD, label });
  } else {
    const pos = getCabCenter(shaftIdx, 4.5);
    spawnSparks(pos.x, pos.y, 26, GOOD);
    addPopup(pos.x, pos.y, label, GOOD, shaftIdx);
  }
  sfx.fanfare('shaft');
  sfx.vibrate(25);
  updateHUD();
  return true;
}

// Купівлі без інтерфейсу: цим кодом користуються кнопки під шахтами, магазин і бот balance-sim
function buyShaft(shaftIdx) {
  const offer = getNextShaftOffer();
  if (!offer || offer.shaftIdx !== shaftIdx || state.coins < offer.cost) return false;
  state.coins -= offer.cost;
  const sh = state.shafts[shaftIdx];
  sh.locked = false; // шахта порожня, ліфт у неї купують окремо
  sh.state = 'idle';
  if (state.activeEvent && state.activeEvent.id === 'blackout') sh.blackoutPaused = true;
  startShaftSlide();
  return true;
}

// Ліфт на клас кращий за той, що стоїть у шахті, а для порожньої - найпростіший: { brand, cost } або null, якщо кращого немає
function getNextLiftOffer(shaftIdx) {
  const shaft = state.shafts[shaftIdx];
  const brand = shaft.locked ? null : ELEVATOR_BRANDS[getLiftTier(shaft) + 1];
  return brand ? { brand, cost: getLiftPrice(BRAND_MAP[shaft.brandId], brand, state.mode) } : null;
}

function installLift(shaftIdx, brandId) {
  const shaft = state.shafts[shaftIdx];
  const cur = BRAND_MAP[shaft.brandId];
  const next = BRAND_MAP[brandId];
  if (!next || shaft.locked || next.tier <= getLiftTier(shaft)) return false;
  const cost = getLiftPrice(cur, next, state.mode);
  if (state.coins < cost) return false;
  state.coins -= cost;
  shaft.brandId = brandId;
  if (shaft.state === 'broken') resumeTrip(shaft);
  return true;
}

function buyUpgrade(id) {
  const up = BUILDING_UPGRADES.find(u => u.id === id);
  const lvl = state.upgrades[id];
  if (lvl >= up.maxLvl) return false;
  const cost = getUpgradeCost(up, lvl, state.mode);
  if (state.coins < cost) return false;
  state.coins -= cost;
  state.upgrades[id]++;
  if (id === 'coffee') treatEveryone();
  return true;
}

// Усі, хто чекає на поверхах або їде в кабінах
function getEveryone() { return [...state.waitingByFloor.flat(), ...state.shafts.flatMap(s => s.passengers)]; }

// Кава дістається і тим, хто вже чекає або їде: терпіння в них стає стільки, ніби автомат стояв тут завжди
function treatEveryone() {
  const { coffeePatience } = UPGRADE_FX, before = 1 + (state.upgrades.coffee - 1) * coffeePatience;
  for (const p of getEveryone()) {
    const extra = p.maxPatience / before * coffeePatience;
    p.maxPatience += extra;
    p.patience += extra;
  }
}

// Полагоджений ліфт їде далі туди, куди прямував. Черга зупинок чекає, як і до поломки
function resumeTrip(shaft) { shaft.state = shaft.targetFloor === null ? 'idle' : 'moving'; }

function dispatchShaftToFloor(shaftIdx, floor, immediate = false) {
  if (!state || !state.running || state.paused || state.gameOver) return;
  const shaft = state.shafts[shaftIdx];
  if (!shaft) return;
  if (shaft.locked) { unlockShaft(shaftIdx); return; }
  if (!hasLift(shaft)) return;
  // Лагодити можна й під час блекауту, тому поломка йде першою
  if (shaft.state === 'broken') { repairShaftClick(shaftIdx); return; }
  if (shaft.blackoutPaused) { showToast('Блекаут: їде лише ліфт на генераторі'); return; }

  sfx.click();
  sfx.vibrate(10);
  if (immediate) {
    shaft.queue = [];
    // Палець ковзнув по кабіні, яка вже стоїть тут із відчиненими дверима: їхати нікуди
    if (shaft.state === 'doors_open' && Math.abs(shaft.y - floor) < 0.06) return;
    if (Math.abs(shaft.y - floor) < 0.08 && shaft.state !== 'doors_open') {
      arriveAtFloor(shaft, floor);
    } else {
      shaft.targetFloor = floor;
      shaft.state = 'moving';
    }
    return;
  }

  if (shaft.state === 'moving' && shaft.targetFloor === floor) return;
  if (shaft.state === 'doors_open' && Math.abs(shaft.y - floor) < 0.06) return;

  const qIdx = shaft.queue.indexOf(floor);
  if (qIdx >= 0) {
    shaft.queue.splice(qIdx, 1);
  } else {
    if (shaft.state === 'idle' && Math.abs(shaft.y - floor) < 0.06) {
      arriveAtFloor(shaft, floor);
      return;
    }
    if (shaft.queue.length < 3) shaft.queue.push(floor);
    else shaft.queue[2] = floor;
  }
}

function repairShaftClick(shaftIdx) {
  const shaft = state.shafts[shaftIdx];
  if (!shaft || shaft.state !== 'broken') return;
  const clickPower = 1 + state.upgrades.toolkit;
  shaft.brokenClicks += clickPower;
  shaft.shakeTimer = 0.14;
  const prog = Math.min(1, shaft.brokenClicks / shaft.brokenClicksNeeded);
  sfx.wrench(prog, shaftIdx);

  const pos = getCabCenter(shaftIdx, shaft.y);
  spawnSparks(pos.x, pos.y, 7, CALM);

  if (shaft.brokenClicks >= shaft.brokenClicksNeeded) {
    const brand = BRAND_MAP[shaft.brandId];
    const feeMult = Math.pow(0.5, state.upgrades.toolkit);
    const fee = Math.round(brand.repairFee * feeMult);
    const actualFee = Math.min(state.coins, fee);
    state.coins = Math.max(0, state.coins - actualFee);

    resumeTrip(shaft);
    shaft.brokenClicks = 0;
    state.score += 20;
    checkDuelBeaten();
    addPopup(pos.x, pos.y - 20, actualFee > 0 ? `Ремонт -${actualFee} ₴` : 'Ремонт +20!', CALM);
    updateHUD();
  }
}

// Шанс поломки на поверх. На початку кар'єри він менший, у пізній зношуються всі ліфти, навіть найкращі
function getBreakdownRate(brand) {
  const wear = state.mode === 'career' ? getCareerDifficulty(state.day).wear : 0;
  const care = 1 - state.upgrades.toolkit * UPGRADE_FX.toolkitBreakdown;
  return Math.max(0, brand.breakdownRate + wear + getCardFx('wear')) * getCardFx('breakdown') * care;
}

function triggerBreakdown(shaft) {
  const brand = BRAND_MAP[shaft.brandId];
  shaft.state = 'broken';
  shaft.brokenClicks = 0;
  shaft.brokenClicksNeeded = brand.repairClicks;
  shaft.shakeTimer = 0.35;
  cameraShake = 0.25;
  sfx.breakdown(shaft.index);
  const pos = getCabCenter(shaft.index, shaft.y);
  spawnSparks(pos.x, pos.y, 20, BAD);
  addPopup(pos.x, pos.y - 22, 'Поломка!', BAD);
}

const FULL_CAB_KICK = 11; // як сильно повна кабіна осідає під вагою, лише вигляд

function arriveAtFloor(shaft, floor) {
  shaft.y = floor;
  shaft.targetFloor = null;
  shaft.state = 'doors_open';
  shaft.springVel = 2.9;
  shaft.arrivalPulse = 1.0;

  const brand = BRAND_MAP[shaft.brandId];
  const doorSpeedMult = Math.max(0.45, 1 - state.upgrades.doors * 0.15);
  let extraDoor = 0;

  const pos = getCabCenter(shaft.index, floor);
  if (!state.isDemo) {
    sfx.brandChime(shaft.brandId, shaft.index, floor);
    sfx.doorOpen(shaft.index);
    if (brand.speed >= 2.0) spawnSparks(pos.x, pos.y - layout.floorH * 0.35, 5, brand.accent);
  }
  if (shaft.brandId === 'kone') spawnSparks(pos.x, pos.y, 14, '#22d3ee');

  // 1. Unload passengers
  const remaining = [];
  let unloaded = 0, floorScore = 0, floorTips = 0, hadVip = false, hadFast = false;
  const evTipMult = (state.activeEvent && (state.activeEvent.id === 'blackout' || state.activeEvent.id === 'delivery')) ? 1.5 : 1.0;

  for (const p of shaft.passengers) {
    if (p.toFloor === floor) {
      unloaded++;
      shaft.totalCarried++;
      shaft.cleanRunDelivered++;
      state.delivered++;

      const spec = ARCHETYPES[p.arch];
      if (spec.isVip) hadVip = true;
      const fast = (p.patience / p.maxPatience) > 0.40;

      if (!state.isDemo) {
        if (!fast) noteTrouble(TRACK_NERVOUS);
        meetResident(p);
        if (fast) {
          hadFast = true;
          state.combo = Math.min(5, state.combo + 1);
          state.comboTimer = COMBO_DURATION;
          if (state.combo > state.maxCombo) state.maxCombo = state.combo;
        }
        const vipScoreMult = spec.isVip ? 2 : 1;
        const scoreMult = getScoreMult(state.combo);
        floorScore += Math.round((fast ? 30 : 15) * vipScoreMult * scoreMult * getCardFx('score'));

        const comboTipMult = 1 + (state.combo - 1) * 0.10;
        const modeBoost = !hasShop() ? 0 : state.mode === 'shift' ? 1.25 : 1.0;
        const baseTip = (fast ? 18 : 11) * spec.tipMult * modeBoost * evTipMult * getCardFx('tips');
        floorTips += Math.round(baseTip * comboTipMult * brand.tipMult);
      }

      state.walkers = state.walkers.filter(w => w.passenger.id !== p.id);
      state.walkingIds.delete(p.id);
      state.walkers.push({
        passenger: p, floor, x: pos.x, startX: pos.x,
        targetX: floor === 1 ? 14 : 44, dir: -1, speed: 160, walkPhase: 0, isBoarding: false
      });
    } else {
      remaining.push(p);
    }
  }
  shaft.passengers = remaining;

  if (unloaded > 0 && !state.isDemo) {
    state.score += floorScore;
    state.coins += floorTips;
    state.totalEarned += floorTips;
    sfx.deliveryCombo(state.combo, shaft.index, hadVip);
    launchFlyingCoins(pos.x, pos.y - 8, floorTips);
    spawnSparks(pos.x, pos.y, hadVip ? 18 : 8, AMBER);
    // Множники спливають тут, біля ліфта, а вгорі лише рахунок
    const news = [{ text: `+${floorScore}${floorTips ? `  +${floorTips} ₴` : ''}`, color: hadVip ? AMBER : GOOD }];
    if (isLastChance()) news.push({ text: `+${winTime(unloaded)} с`, color: '#ffffff', bonus: true });
    if (hadFast && state.combo > 1) news.push({ text: `Комбо ×${formatNum(getScoreMult(state.combo))}`, color: AMBER, bonus: true });
    if (hadVip) news.push({ text: 'VIP ×2', color: AMBER, bonus: true });

    // Бонус за кожних трьох. Хто лишився понад трійку, рахується в наступну, поки ліфт їде в той самий бік
    const cleanRuns = Math.floor(shaft.cleanRunDelivered / 3);
    if (cleanRuns > 0) {
      shaft.cleanRunDelivered %= 3;
      state.cleanTrips += cleanRuns;
      state.score += cleanRuns * 60;
      sfx.fanfare('clean');
      news.push({ text: `ЧИСТИЙ РЕЙС${cleanRuns > 1 ? ` ×${cleanRuns}` : ''} +${cleanRuns * 60}!`, color: '#7fd4ff' });
    }
    addPopupStack(pos.x, pos.y - 16, news);
    checkDuelBeaten();
  }

  // 2. Priority Boarding (рідкісний сусід, VIP, потім ті, кому уривається терпець)
  const waiting = state.waitingByFloor[floor];
  waiting.sort((a, b) => {
    const aPrio = (ARCHETYPES[a.arch].rare ? 4 : a.isVip ? 2 : 0) + ((a.patience / a.maxPatience) < 0.30 ? 1 : 0);
    const bPrio = (ARCHETYPES[b.arch].rare ? 4 : b.isVip ? 2 : 0) + ((b.patience / b.maxPatience) < 0.30 ? 1 : 0);
    return bPrio - aPrio;
  });

  let boardedAny = false, overloaded = false;
  const toBoard = [], seats = getLiftSeats(shaft);

  for (let i = 0; i < waiting.length; ) {
    const p = waiting[i];
    const w = ARCHETYPES[p.arch].weight;
    if (getShaftWeight(shaft) + w <= seats) {
      waiting.splice(i, 1);
      p.patience = Math.min(p.maxPatience, p.patience + 4.5 + state.upgrades.doors * UPGRADE_FX.doorsCalm);
      shaft.passengers.push(p);
      boardedAny = true;
      toBoard.push(p);
      if (ARCHETYPES[p.arch].boardMult > 1.2) extraDoor += 0.22;
    } else {
      overloaded = true;
      i++;
    }
  }

  const finalDoorTimer = Math.max(0.24, brand.doorTime * doorSpeedMult + extraDoor) * getCardFx('doors');
  shaft.doorTimer = finalDoorTimer;

  // Dynamic walker speed scaled to doorTimer so nobody teleports into fast lifts
  const startX = layout.lobbyW - 14;
  const dist = Math.max(30, Math.abs(pos.x - startX));
  const boardSpeed = Math.max(260, dist / Math.max(0.16, finalDoorTimer * 0.78));
  for (const p of toBoard) {
    state.walkers = state.walkers.filter(w => w.passenger.id !== p.id);
    state.walkingIds.add(p.id);
    state.walkers.push({
      passenger: p, floor, x: startX, startX, targetX: pos.x,
      dir: 1, speed: boardSpeed, walkPhase: 0, isBoarding: true
    });
  }

  const justFull = boardedAny && getShaftWeight(shaft) >= seats;
  if (justFull && !state.isDemo) shaft.fullTimer = finalDoorTimer * 0.78; // саме стільки люди заходять

  if (overloaded && !state.isDemo) {
    if (!justFull) sfx.overload(shaft.index); // повна кабіна дзенькне сама
    addPopup(pos.x, pos.y + 18, 'Перевантаження!', AMBER);
  }
  if (unloaded === 0 && !boardedAny) {
    shaft.cleanRunDelivered = 0;
    shaft.cleanRunDir = 0;
  }

}

// cab - кабіна, у якій людина їхала, або null, якщо чекала на поверсі
function handleLostPassenger(x, y, passenger, cab = null) {
  if (state.isDemo) return;
  if (state.lost !== null) state.lost++;
  state.dayLost++;
  if (state.weekLost !== null) state.weekLost++;
  state.lastLost = passenger; // чия скарга була останньою і хто забрав останнє серце, каже звіт
  noteTrouble(TRACK_LOST);
  state.combo = 1;
  state.comboTimer = 0;
  sfx.angry();
  sfx.vibrate(35);
  if (state.mode === 'shift') {
    state.score = Math.max(0, state.score - 50);
    addPopup(x, y, '-50', BAD);
  } else if (state.mode === 'hardcore') {
    addPopup(x, y, 'Скарга!', BAD);
    flashLoss();
    if (!fileComplaint(passenger, cab)) endGame();
  } else if (state.shield > 0) {
    state.shield--;
    saveCareerLoss();
    addPopup(x, y, 'Страховка', AMBER);
    updateInfoStrip();
  } else {
    const loss = getCardFx('heartLoss');
    state.hearts = Math.max(0, state.hearts - loss);
    saveCareerLoss(); // до кінця гри: збереження без сердець не відкриється, навіть якщо гру тут же закрили
    addPopup(x, y, loss > 1 ? `-${loss} серця` : '-1 серце', BAD);
    if (state.hearts <= 0) endGame();
  }
}

function updateDemoAI() {
  for (const s of state.shafts) {
    if (s.state !== 'idle') continue;
    if (s.passengers.length > 0) {
      s.targetFloor = s.passengers[0].toFloor;
      s.state = 'moving';
      continue;
    }
    for (let f = 1; f <= NUM_FLOORS; f++) {
      if (state.waitingByFloor[f].length > 0) {
        s.targetFloor = f; s.state = 'moving'; break;
      }
    }
    // Низ будинку в меню закриває пульт, тому без роботи ліфти чекають угорі, де їх видно
    if (s.state === 'idle' && s.y < 5) { s.targetFloor = 5 + s.index; s.state = 'moving'; }
  }
}

// Зсув шахт, іскри й написи. На правила гри не впливають, тому рухаються і тоді, коли урок тримає час
function updateEffects(dt) {
  updateShaftSlide(dt);
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    if (!pt.smoke) pt.vy += 260 * dt;
    pt.life -= dt;
    if (pt.life <= 0) state.particles.splice(i, 1);
  }
  for (let i = state.popups.length - 1; i >= 0; i--) {
    const pop = state.popups[i];
    pop.y -= POPUP_RISE * dt; pop.life -= dt;
    if (pop.life <= 0) state.popups.splice(i, 1);
  }
}

function updateGame(dt) {
  if (!state || !state.running || state.paused || state.gameOver) return;

  state.timeElapsed += dt;
  updateEffects(dt);
  if (cameraShake > 0) cameraShake = Math.max(0, cameraShake - dt);
  if (shaftHintTimer > 0) shaftHintTimer = Math.max(0, shaftHintTimer - dt);

  // Drift ambient dust motes
  for (const m of DUST_MOTES) {
    m.ry -= m.vy * dt;
    if (m.ry < 0) m.ry = 1;
  }

  if (!state.isDemo) {
    if (state.mode === 'hardcore') updateMischiefs();
    else state.timeLeft = (state.mode === 'career' ? state.day * CAREER_DAY_DURATION : SHIFT_DURATION) - state.timeElapsed;
    if (state.combo > 1) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 1;
    }

    syncOsbbEvent();

    if (state.timeLeft <= 0) {
      if (state.mode !== 'career') {
        state.timeLeft = 0;
        endGame();
        return;
      } else {
        const today = getDayResult(), week = closeCareerDay();
        state.score += 250;
        checkDuelBeaten();
        if (state.won) { // остання п'ятниця: далі днів немає
          state.timeLeft = 0;
          endGame();
          return;
        }
        state.day++;
        state.dayLost = 0;
        state.timeLeft = state.day * CAREER_DAY_DURATION - state.timeElapsed;
        const healed = state.hearts < state.maxHearts;
        if (healed) state.hearts++;
        recordCareerDay(state.day);
        commitCareerCheckpoint();
        saveCareerProgress();
        countShiftEnd();
        hasPlayed = true; // повне меню відкрито, див. isNewcomer
        sfx.fanfare('day');
        offerDayCards({ today, healed, week });
        return;
      }
    }
  }

  for (const spec of state.passengerTimeline.takeUntil(state.timeElapsed)) spawnPassenger(spec);

  if (state.isDemo) updateDemoAI();

  const blackoutPatienceMult = (state.activeEvent && state.activeEvent.id === 'blackout') ? 0.75 : 1.0;

  for (let f = 1; f <= NUM_FLOORS; f++) {
    const list = state.waitingByFloor[f];
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.patience = Math.max(0, p.patience - dt * blackoutPatienceMult);
      if (!state.isDemo && !p.warnedRed && (p.patience / p.maxPatience) < 0.25) {
        p.warnedRed = true;
        noteTrouble(TRACK_NERVOUS);
        sfx.urgentTick();
      }
      if (p.patience <= 0 && state.timeElapsed >= state.complaintAt) {
        list.splice(i, 1);
        state.walkingIds.delete(p.id);
        handleLostPassenger(layout.lobbyW * 0.55, floorToY(f), p);
        if (state.gameOver) return;
      }
    }
  }

  for (let i = state.walkers.length - 1; i >= 0; i--) {
    const wk = state.walkers[i];
    wk.walkPhase += dt * 15;
    wk.x += wk.dir * wk.speed * dt;
    if ((wk.dir > 0 && wk.x >= wk.targetX) || (wk.dir < 0 && wk.x <= wk.targetX)) {
      state.walkingIds.delete(wk.passenger.id);
      state.walkers.splice(i, 1);
    }
  }

  for (const shaft of state.shafts) {
    if (!hasLift(shaft)) continue;
    const brand = BRAND_MAP[shaft.brandId];

    const sf = -shaft.springOffset * 145 - shaft.springVel * 14;
    shaft.springVel += sf * dt;
    shaft.springOffset += shaft.springVel * dt;
    if (Math.abs(shaft.springOffset) < 0.002 && Math.abs(shaft.springVel) < 0.01) {
      shaft.springOffset = 0; shaft.springVel = 0;
    }

    if (shaft.shakeTimer > 0) shaft.shakeTimer = Math.max(0, shaft.shakeTimer - dt);
    if (shaft.catTimer > 0) shaft.catTimer = Math.max(0, shaft.catTimer - dt);
    if (shaft.fullTimer > 0) {
      shaft.fullTimer -= dt;
      if (shaft.state === 'moving') shaft.fullTimer = 0; // кабіну відправили, не дочекавшись: на ходу не дзенькає
      else if (shaft.fullTimer <= 0) {
        shaft.fullTimer = 0;
        shaft.springVel += FULL_CAB_KICK;
        sfx.cabFull(shaft.index);
      }
    }
    if (shaft.arrivalPulse > 0) shaft.arrivalPulse = Math.max(0, shaft.arrivalPulse - dt * 2.0);

    const targetDoor = shaft.state === 'doors_open' ? 1 : 0, doorSpeed = targetDoor && getMischief('doors') ? 3.5 : 12; // заїдають і на вигляд
    shaft.doorProgress += (targetDoor - shaft.doorProgress) * Math.min(1, dt * doorSpeed);

    for (let i = shaft.trail.length - 1; i >= 0; i--) {
      shaft.trail[i].alpha -= dt * 2.6;
      if (shaft.trail[i].alpha <= 0) shaft.trail.splice(i, 1);
    }

    // Fair Blackout: passengers stuck inside blackout-paused cabins do NOT lose patience
    for (let i = shaft.passengers.length - 1; i >= 0; i--) {
      const p = shaft.passengers[i];
      const rate = shaft.blackoutPaused ? 0 : shaft.state === 'broken' ? 1.0 : 0.34;
      if (rate > 0) {
        p.patience = Math.max(0, p.patience - dt * rate * blackoutPatienceMult);
        if (p.patience <= 0 && state.timeElapsed >= state.complaintAt) {
          shaft.passengers.splice(i, 1);
          state.walkingIds.delete(p.id);
          const pos = getCabCenter(shaft.index, shaft.y);
          handleLostPassenger(pos.x, pos.y, p, shaft);
          if (state.gameOver) return;
        }
      }
    }

    if (shaft.blackoutPaused) continue;

    if (shaft.state === 'broken') {
      if (Math.random() < dt * 7) {
        const pos = getCabCenter(shaft.index, shaft.y);
        spawnSparks(pos.x + (Math.random() - 0.5) * 24, pos.y - 6, 2, '#f97316');
      }
      if (Math.random() < dt * 4.5) {
        const pos = getCabCenter(shaft.index, shaft.y);
        spawnSmoke(pos.x, pos.y - 10);
      }
      continue;
    }

    if (shaft.state === 'doors_open') {
      shaft.doorTimer -= dt;
      if (shaft.doorTimer <= 0) { shaft.state = 'idle'; }
      continue;
    }

    if (shaft.state === 'idle' && shaft.queue.length > 0) {
      shaft.targetFloor = shaft.queue.shift();
      if (Math.abs(shaft.y - shaft.targetFloor) < 0.05) {
        arriveAtFloor(shaft, shaft.targetFloor);
      } else {
        const newDir = shaft.targetFloor > shaft.y ? 1 : -1;
        if (shaft.cleanRunDir !== 0 && shaft.cleanRunDir !== newDir) {
          shaft.cleanRunDelivered = 0;
        }
        shaft.cleanRunDir = newDir;
        shaft.state = 'moving';
      }
    }

    if (shaft.state === 'moving' && shaft.targetFloor !== null) {
      const dir = shaft.targetFloor > shaft.y ? 1 : -1;
      if (shaft.cleanRunDir !== 0 && shaft.cleanRunDir !== dir) {
        shaft.cleanRunDelivered = 0;
      }
      shaft.cleanRunDir = dir;

      const step = brand.speed * getCardFx('speed') * dt;
      shaft.travelAccum += step;

      if (shaft.brandId === 'kone' && Math.random() < 0.78) {
        shaft.trail.push({ y: shaft.y, alpha: 0.62 });
      }

      // Кожна шахта має власний потік поломок: він не впливає на пасажирів
      if (!state.isDemo && shaft.travelAccum >= 1.0) {
        shaft.travelAccum -= 1.0;
        if (state.breakdownRngs[shaft.index]() < getBreakdownRate(brand)) {
          triggerBreakdown(shaft);
          continue;
        }
      }

      if (Math.abs(shaft.targetFloor - shaft.y) <= step) {
        arriveAtFloor(shaft, shaft.targetFloor);
      } else {
        shaft.y += dir * step;
      }
    }
  }

  if (!state.isDemo) updateHUD();
}
