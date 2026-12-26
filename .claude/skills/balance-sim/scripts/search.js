// Пошук гри без втрат. Виконується разом із кодом гри та bot.js, тому бачить state, BOT_PLANS тощо.
// Гравець тут знає наперед, хто й коли прийде, і перебирає багато манер гри на тому самому коді зміни.

// Поверх, куди вигідно відправити ліфт. style - манера гри: ваги, випадковість, на скільки секунд дивитися вперед
function searchPickFloor(shaft, style, rnd, coming) {
  const brand = BRAND_MAP[shaft.brandId], room = getLiftSeats(shaft) - getShaftWeight(shaft), speed = brand.speed * getCardFx('speed');
  const others = state.shafts.filter(s => s !== shaft && hasLift(s) && !s.blackoutPaused);
  let best = 0, bestScore = 0;
  for (let f = 1; f <= NUM_FLOORS; f++) {
    const eta = Math.abs(f - shaft.y) / speed;
    let value = 0;
    for (const p of shaft.passengers) if (p.toFloor === f) value += style.drop + (p.patience / 0.34 - eta < style.slack * 3 ? style.urgent : 0);
    if (room > 0 && !others.some(s => s.state === 'moving' && s.targetFloor === f)) {
      let free = room;
      for (const p of state.waitingByFloor[f]) {
        const w = ARCHETYPES[p.arch].weight, slack = p.patience - eta;
        if (w > free || slack < 0) continue;
        free -= w;
        value += style.pick + (p.isVip ? style.vip : 0) + (slack < style.slack ? style.urgent : 0);
      }
      for (const p of coming) {
        if (p.at > state.timeElapsed + style.ahead) break;
        if (p.fromFloor === f && free > 0 && state.timeElapsed + eta >= p.at - 0.6) { value += style.pick * 0.7; free--; }
      }
    }
    const nothingHere = Math.abs(f - shaft.y) < 0.06 && !shaft.passengers.some(p => p.toFloor === f)
      && !state.waitingByFloor[f].some(p => ARCHETYPES[p.arch].weight <= room);
    if (value <= 0 || nothingHere) continue;
    const score = value / (eta + brand.doorTime * getCardFx('doors') + style.wait) * (1 + (rnd() - 0.5) * 2 * style.noise);
    if (score > bestScore) { bestScore = score; best = f; }
  }
  if (!best && style.ahead && room > 0) { // порожній ліфт їде назустріч наступному пасажирові
    const next = coming.find(p => p.at <= state.timeElapsed + 8 && Math.abs(p.fromFloor - shaft.y) > 0.1
      && !others.some(s => s.targetFloor === p.fromFloor || Math.abs(s.y - p.fromFloor) < 0.1));
    if (next) best = next.fromFloor;
  }
  return best;
}

function searchStyle(rnd, plans) {
  return {
    drop: 0.8 + rnd() * 1.6, pick: 0.4 + rnd() * 1.4, urgent: rnd() * 4, vip: rnd() * 0.8, wait: 0.2 + rnd() * 1.2, slack: rnd() * 8,
    ahead: rnd() < 0.3 ? 0 : 1 + rnd() * 7, noise: rnd() < 0.35 ? 0 : rnd() * 0.7, plan: plans[Math.floor(rnd() * plans.length)]
  };
}

// Одна спроба. gap - пауза між командами в секундах, 0 - команди миттєві. Повертає моменти втрат.
// Втрата - це і той, хто не дочекався, і той, хто не прийшов, бо на поверсі вже шестеро: у грі за нього не карають, але це теж перевантаження.
// Хардкор пройти не можна, тому там гра йде до останньої скарги, а повертаємо, на якій секунді вона скінчилася
const SEARCH_HARDCORE_END = 900; // хто протримався стільки, той, мабуть, протримається й вічно
function searchTry({ mode, seed, fromDay, days, park, upgrades, gap }, style, rnd, limit) {
  const start = mode === 'career' ? (fromDay - 1) * CAREER_DAY_DURATION : 0;
  const end = mode === 'career' ? start + days * CAREER_DAY_DURATION : mode === 'hardcore' ? SEARCH_HARDCORE_END : SHIFT_DURATION;
  state = createState(mode, { seed, day: mode === 'career' ? fromDay : 1 });
  state.hearts = state.maxHearts = 1e9; // рахуємо всі втрати, а не лише до програшу
  if (park) park.forEach((id, i) => { state.shafts[i].brandId = id; state.shafts[i].locked = !id; });
  Object.assign(state.upgrades, upgrades);

  // Той самий розклад, але відомий наперед
  const key = `${mode}-${seed}`, timeline = createPassengerTimeline(mode, key, t => state.eventTimeline.at(t));
  timeline.takeUntil(start);
  const coming = timeline.takeUntil(end + 10);
  const lostAt = [], strategy = style.plan && BOT_PLANS[style.plan], dt = 1 / 30;
  botHooks.lost = () => lostAt.push(Math.round(state.timeElapsed - start));
  botHooks.turnedAway = botHooks.lost;
  spawnOpeningPassengers(3);
  let pause = 0;
  while (!state.gameOver && state.timeElapsed < end - 2 * dt && lostAt.length < limit) {
    if (state.cardOffer) { state.cardOffer = null; state.paused = false; } // картку дня не беремо: перевіряємо саму гру
    updateGame(dt);
    while (coming.length && coming[0].at <= state.timeElapsed) coming.shift();
    for (let goal = strategy && strategy.next(); goal && state.coins >= goal.cost; goal = strategy.next()) goal.buy();
    if ((pause -= dt) > 0) continue;
    for (const s of state.shafts) {
      if (!hasLift(s) || s.blackoutPaused) continue;
      if (s.state === 'broken') { repairShaftClick(s.index); if (gap) { pause = 0.18; break; } continue; }
      if (s.state !== 'idle' || s.queue.length) continue;
      const floor = searchPickFloor(s, style, rnd, coming);
      if (!floor) continue;
      dispatchShaftToFloor(s.index, floor);
      if (gap) { pause = gap; break; }
    }
  }
  return mode === 'hardcore' ? Math.round(state.timeElapsed) : lostAt;
}

// Найкраща гра з tries спроб: [] означає, що зміну можна пройти без жодної втрати. Для хардкору - скільки секунд тривала найдовша
function searchBestGame(job) {
  const rnd = createMulberry32(`${job.seed}-search`);
  if (job.mode === 'hardcore') return Math.max(...Array.from({ length: job.tries }, () => searchTry(job, searchStyle(rnd, job.plans), rnd, Infinity)));
  let best = null;
  for (let i = 0; i < job.tries; i++) {
    const lost = searchTry(job, searchStyle(rnd, job.plans), rnd, best ? best.length : Infinity);
    if (!best || lost.length < best.length) best = lost;
    if (!best.length) break;
  }
  return best;
}
