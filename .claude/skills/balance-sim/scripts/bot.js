// Бот виконується в тому самому контексті, що й код гри, тому бачить state, ELEVATOR_BRANDS тощо.
// Він грає за правилами гравця: думає між командами, інколи помиляється і не одразу помічає поломку.

const BOT_SKILLS = {
  // think - пауза між командами, с; miss - частка невдалих рішень; notice - за скільки помічає поломку, с
  novice: { label: 'новачок', think: 2.2, miss: 0.4, notice: 3, repairTap: 0.35 },
  average: { label: 'середній', think: 1.2, miss: 0.2, notice: 1.5, repairTap: 0.22 },
  skilled: { label: 'вправний', think: 0.8, miss: 0.08, notice: 1, repairTap: 0.18 }, // на ньому тримається фінал кар'єри, див. curve.mjs
  master: { label: 'майстер', think: 0.5, miss: 0.03, notice: 0.6, repairTap: 0.15 }
};

// Стратегії купівель: функція повертає наступну ціль або null
const BOT_PLANS = {
  none: { label: 'без покупок', next: () => null },
  cheap: { label: 'найдешевше з доступного', next: () => cheapestGoal() },
  panel: { label: 'лише шахти й кнопки під ними', next: () => cheapestGoal(false) },
  steady: { label: 'шахти, далі всі ліфти рівно', next: () => emptyGoal() || shaftGoal() || evenLiftGoal() || upgradeGoal() },
  rush: { label: 'шахти, далі одразу Сяйво Люкс', next: () => emptyGoal() || shaftGoal() || liftGoal(0, 'kone') || liftGoal(1, 'kone') || liftGoal(2, 'kone') || upgradeGoal() },
  otis: { label: 'шахти, три Вжух Про, далі Сяйво Люкс', next: () => emptyGoal() || shaftGoal() || [0, 1, 2].map(i => liftGoal(i, 'otis')).find(Boolean) || [0, 1, 2].map(i => liftGoal(i, 'kone')).find(Boolean) || upgradeGoal() }
};

// Порожня шахта нікого не возить, тому найпростіший ліфт у неї йде поза чергою
function emptyGoal() {
  const s = state.shafts.find(q => !q.locked && !hasLift(q));
  return s ? { ...liftGoal(s.index, ELEVATOR_BRANDS[0].id), id: `lift${s.index + 1}` } : null;
}
function shaftGoal() {
  const offer = getNextShaftOffer();
  return offer && { id: `shaft${offer.shaftIdx + 1}`, cost: offer.cost, buy: () => buyShaft(offer.shaftIdx) };
}
function liftGoal(idx, brandId) {
  const s = state.shafts[idx];
  if (s.locked || getLiftTier(s) >= BRAND_MAP[brandId].tier) return null;
  return { id: brandId, cost: getLiftPrice(BRAND_MAP[s.brandId], BRAND_MAP[brandId], state.mode), buy: () => installLift(idx, brandId) };
}
function evenLiftGoal() {
  const open = state.shafts.filter(hasLift).sort((a, b) => getLiftTier(a) - getLiftTier(b));
  const next = ELEVATOR_BRANDS[getLiftTier(open[0]) + 1];
  return next ? liftGoal(open[0].index, next.id) : null;
}
function upgradeGoal() {
  const goals = BUILDING_UPGRADES.filter(u => state.upgrades[u.id] < u.maxLvl)
    .map(u => ({ id: u.id, cost: getUpgradeCost(u, state.upgrades[u.id], state.mode), buy: () => buyUpgrade(u.id) }));
  return goals.sort((a, b) => a.cost - b.cost)[0] || null;
}
function cheapestGoal(withUpgrades = true) {
  const lifts = state.shafts.filter(hasLift).map(s => {
    const next = ELEVATOR_BRANDS[getLiftTier(s) + 1];
    return next ? liftGoal(s.index, next.id) : null;
  });
  return emptyGoal() || [shaftGoal(), withUpgrades ? upgradeGoal() : null, ...lifts].filter(Boolean).sort((a, b) => a.cost - b.cost)[0] || null;
}

// Стратегії вибору картки дня. pick отримує картки груп: { risk, calm, paid }
const BOT_CARDS = {
  none: { label: 'без карток', pick: () => null },
  risk: { label: 'завжди ризик', pick: o => o.risk },
  calm: { label: 'завжди спокій', pick: o => o.calm },
  paid: { label: 'платна, щойно вистачає', pick: o => o.paid || o.calm },
  // Як розважливий гравець: платить, коли купувати вже нічого, ризикує з повними серцями, інакше береже себе
  mixed: { label: 'за обставинами', pick: (o, goal) => (!goal && o.paid) || (state.hearts >= 4 ? o.risk : o.calm) }
};
function botPickCard(strategy, goal) {
  const [risk, calm, paid] = state.cardOffer;
  const id = strategy.pick({ risk, calm, paid: state.coins >= getCardPrice(CARD_MAP[paid], state.day) ? paid : null }, goal);
  if (id && pickDayCard(id)) return id;
  state.cardOffer = null; state.paused = false;
  return null;
}

// Поверхи, куди варто їхати, від найвигіднішого: скільки людей обслужимо за секунду дороги, з увагою до терпіння
function rankFloors(shaft) {
  const brand = BRAND_MAP[shaft.brandId];
  const room = getLiftSeats(shaft) - getShaftWeight(shaft);
  const options = [];
  for (let f = 1; f <= NUM_FLOORS; f++) {
    // На своєму поверсі двері варто відчиняти, лише коли хтось вийде чи увійде. Після ремонту ліфт стоїть між поверхами, тоді найближчий теж годиться
    if (Math.abs(f - shaft.y) < 0.06 && !shaft.passengers.some(p => p.toFloor === f) && !state.waitingByFloor[f].some(p => ARCHETYPES[p.arch].weight <= room)) continue;
    let value = 0;
    for (const p of shaft.passengers) if (p.toFloor === f) value += 1.2 + (p.patience / p.maxPatience < 0.45 ? 1 : 0);
    const claimed = state.shafts.some(s => s !== shaft && !s.locked && s.targetFloor === f);
    if (room > 0 && !claimed) {
      for (const p of state.waitingByFloor[f].slice(0, room)) value += 0.8 + (p.isVip ? 0.5 : 0) + (p.patience / p.maxPatience < 0.4 ? 1.2 : 0);
    }
    if (value > 0) options.push({ f, score: value / (Math.abs(f - shaft.y) / brand.speed + brand.doorTime + 0.4) });
  }
  return options.sort((a, b) => b.score - a.score).map(o => o.f);
}

// live - купівля кнопкою під шахтою: гра не стоїть, тому дотик забирає час.
// Число - яку частку звичайної паузи між командами. 0 - магазин, де гра стоїть
function playGame({ mode, seed, skill, plan, maxDays, cards = 'mixed', live = 0 }) {
  const cfg = BOT_SKILLS[skill], strategy = BOT_PLANS[plan];
  state = createState(mode, { seed });
  spawnOpeningPassengers(3);
  const res = { lost: 0, lostAt: [], bought: {}, cards: {}, cardSpend: 0, incomeByMinute: [0, 0, 0] }; // lostAt - на якій секунді хто пішов
  botHooks.lost = () => { res.lost++; res.lostAt.push(Math.round(state.timeElapsed)); };
  const rides = {}; // мешканці альбому: скільки разів довезено й на який день зібрано потрібне для фото
  res.photoDays = [];
  res.rareSeen = 0; res.rareMet = 0; // рідкісні сусіди: скільки приїхало й скількох довезено
  botHooks.guest = () => { res.rareSeen++; };
  botHooks.met = p => { if (ARCHETYPES[p.arch].rare) res.rareMet++; const who = RESIDENTS.find(r => r.arch === p.arch && (r.floor === p.fromFloor || r.floor === p.toFloor)); if (who && (rides[who.id] = (rides[who.id] || 0) + 1) === who.need) res.photoDays.push(state.day); };
  const luck = createMulberry32(`${seed}-bot`); // помилки бота теж відтворювані
  let think = 0, tap = 0, goal = strategy.next(); // goal міняється лише після купівлі
  const dt = 1 / 30;
  while (!state.gameOver && !(mode === 'career' && state.day > maxDays)) {
    const before = state.totalEarned;
    updateGame(dt);
    if (mode === 'shift') res.incomeByMinute[Math.min(2, Math.floor(state.timeElapsed / 60))] += state.totalEarned - before;
    if (state.gameOver) break;
    if (state.cardOffer) {
      if (state.day > maxDays) break;
      const had = state.coins, id = botPickCard(BOT_CARDS[cards], goal);
      if (id) res.cards[id] = (res.cards[id] || 0) + 1;
      res.cardSpend += had - state.coins;
    }

    // think - dt: купівля має чергу перед наступною командою, інакше повільний бот ніколи до неї не дійде
    while (goal && state.coins >= goal.cost && (!live || think - dt <= 0)) {
      goal.buy();
      if (live) think = live * cfg.think * (0.7 + luck() * 0.6);
      if (!(goal.id in res.bought)) res.bought[goal.id] = mode === 'career' ? state.day : state.timeElapsed;
      goal = strategy.next();
    }

    const broken = state.shafts.find(s => s.state === 'broken');
    if (!broken) tap = cfg.notice;
    else if ((tap -= dt) <= 0) { repairShaftClick(broken.index); tap = cfg.repairTap; }

    think -= dt;
    if (think > 0 || (broken && tap < cfg.repairTap)) continue; // поки ремонтує, іншими ліфтами не керує
    for (const s of state.shafts) {
      if (!hasLift(s) || s.blackoutPaused || s.state !== 'idle' || s.queue.length) continue;
      const floors = rankFloors(s);
      if (!floors.length) continue;
      dispatchShaftToFloor(s.index, luck() < cfg.miss ? floors[Math.floor(luck() * floors.length)] : floors[0]);
      think = cfg.think * (0.7 + luck() * 0.6) * (getMischief('dark') ? 1.2 : 1); // у темряві не видно, кому куди, і людина вагається довше
      break;
    }
  }
  return {
    ...res, coins: state.coins, score: state.score, delivered: state.delivered, earned: state.totalEarned, time: Math.round(state.timeElapsed), hearts: state.hearts, cleanTrips: state.cleanTrips,
    maxCombo: state.maxCombo, stars: state.stars, day: state.day + (state.won ? 1 : 0), // після фіналу - 51: останній день теж пройдено
    topTier: Math.max(...state.shafts.map(s => s.brandId ? BRAND_MAP[s.brandId].tier : 0))
  };
}
