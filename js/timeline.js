// =========================================================================
// 1b. SHIFT TIMELINE: PHASES, EVENTS & PASSENGERS (SAME FOR EVERY PLAYER WITH THE SAME CODE)
// =========================================================================
// Розклад зміни. Пасажири, події та поломки беруть випадкові числа з окремих потоків,
// а розклад рахується за ігровим часом. Тому за однакового коду зміни всі гравці
// отримують тих самих пасажирів у ті самі секунди, хоч би як вони керували ліфтами.
const FIRST_PASSENGER_AT = 0.6;
const FIRST_EVENT_AT = 45;
const EVENT_GAP_MIN = 46;
const EVENT_GAP_SPREAD = 10;

function getCareerDayAt(t) { return Math.floor(t / CAREER_DAY_DURATION) + 1; }
// Скільки вже триває важка частина кар'єри, у днях: 0 до дня CAREER_LATE.afterDay включно
function getLateDays(day) {
  return Math.max(0, day - CAREER_LATE.afterDay);
}
// Складність цього дня кар'єри: { interval, patience, wear } між сусідніми рядками CAREER_DAYS
function getCareerDifficulty(day) {
  const i = CAREER_DAYS.findIndex(row => row.day >= day);
  if (i <= 0) return CAREER_DAYS[i < 0 ? CAREER_DAYS.length - 1 : 0];
  const a = CAREER_DAYS[i - 1], b = CAREER_DAYS[i], part = (day - a.day) / (b.day - a.day);
  const mix = key => a[key] + (b[key] - a[key]) * part;
  return { interval: mix('interval'), patience: mix('patience'), wear: mix('wear') };
}

// Фаза за ігровим часом t (секунди від початку зміни або від дня 1 кар'єри)
function getPhaseAt(mode, t) {
  if (mode === 'demo') {
    return { name: 'Демо', interval: 2.0, bias: 'mixed', vip: 0.25, sky: (Math.sin(t * 0.16) + 1) * 0.45 };
  }
  if (mode === 'career') {
    const day = getCareerDayAt(t);
    const prog = (t % CAREER_DAY_DURATION) / CAREER_DAY_DURATION;
    const isPause = prog > 0.46 && prog < 0.54;
    const bias = prog < 0.46 ? 'morning' : prog > 0.54 ? 'evening' : 'mixed';
    const name = isPause ? 'Перерва' : bias === 'morning' ? 'Ранковий виїзд' : 'Вечірній наплив';
    return { name, interval: isPause ? 5.5 : getCareerDifficulty(day).interval, bias, vip: Math.min(0.35, 0.12 + (day - 1) * 0.045), sky: prog };
  }
  if (mode === 'hardcore') {
    const { wave, intervals, intervalStep, vip, vipStep } = HARDCORE, i = getWaveAt(t), over = Math.max(0, i - intervals.length + 1);
    return {
      name: '', interval: Math.max(0.3, intervals[i - over] * Math.pow(intervalStep, over)), bias: 'mixed',
      vip: Math.min(0.35, vip + vipStep * i), sky: Math.min(1, t / (wave * MISCHIEFS.length)) // остання капость приходить уночі
    };
  }
  const ph = SHIFT_PHASES.find(p => t < p.end) || SHIFT_PHASES[SHIFT_PHASES.length - 1];
  return { ...ph, sky: Math.min(1, t / SHIFT_DURATION) };
}

// Хардкор ділиться на відрізки по HARDCORE.wave секунд, на початку кожного з'являється капость. Порядок залежить лише від коду зміни
function getWaveAt(t) { return Math.floor(t / HARDCORE.wave); }
function getMischiefPlan(seedKey) {
  const rng = createMulberry32(`${seedKey}-mischief`);
  return MISCHIEFS.map(m => ({ m, r: rng() })).sort((a, b) => a.r - b.r).map(x => x.m);
}
function getMischiefsAt(plan, t) { return plan.slice(0, getWaveAt(t) + 1); }
// Кого й куди пожене кіт n-го разу: два числа від 0 до 1, однакові для всіх гравців із цим кодом
function getCatJump(seedKey, n) {
  const rng = createMulberry32(`${seedKey}-cat-${n}`);
  return [rng(), rng()];
}

function createEventTimeline(mode, seedKey) {
  if (mode === 'hardcore') return { at: () => null }; // замість коротких подій там капості
  const rng = createMulberry32(`${seedKey}-events`);
  const list = [];
  let nextAt = FIRST_EVENT_AT;
  return {
    // Подія, яка триває в момент t, або null
    at(t) {
      while (nextAt <= t) {
        const ev = OSBB_EVENTS[Math.floor(rng() * OSBB_EVENTS.length)];
        list.push({ ...ev, startsAt: nextAt, endsAt: nextAt + ev.dur });
        const late = mode === 'career' && getLateDays(getCareerDayAt(nextAt)) > 0;
        nextAt += ev.dur + (late ? CAREER_LATE.eventGapMin + rng() * CAREER_LATE.eventGapSpread : EVENT_GAP_MIN + rng() * EVENT_GAP_SPREAD);
      }
      return list.find(ev => t >= ev.startsAt && t < ev.endsAt) || null;
    }
  };
}

// Хто приїздить у кар'єрі понад звичайний розклад. Залежить лише від коду кар'єри й номера дня, тому повтор дня
// привезе того самого. Дні йдуть парами (RARE_GUEST.everyDays): в один із них приїздить рідкісний сусід, інший вільний,
// і на нього може припасти суперрідкісний чи пізній. Повертає { at, arch, fromFloor, toFloor, bobPhase } або null.
// Випадкові числа беремо з окремих потоків, щоб не зсунути решти пасажирів
function getCareerGuest(seedKey, day) {
  const { firstDay, everyDays, from, spread } = RARE_GUEST;
  const turn = Math.floor((day - firstDay) / everyDays);
  if (turn < 0) return null;
  const r = createMulberry32(`${seedKey}-rare-${turn}`);
  const isRareDay = day === firstDay + turn * everyDays + Math.floor(r() * everyDays);
  const arch = isRareDay ? pickFromLap(`${seedKey}-rare-lap`, RARE_ARCH_KEYS, turn) : getSpecialGuest(seedKey, turn);
  if (!arch) return null;
  const q = isRareDay ? r : createMulberry32(`${seedKey}-special-${turn}`);
  const home = RESIDENTS.find(w => w.arch === arch).floor, goesHome = q() < 0.5;
  return {
    at: (day - 1) * CAREER_DAY_DURATION + from + q() * spread,
    fromFloor: goesHome ? 1 : home, toFloor: goesHome ? home : 1, arch, bobPhase: q() * Math.PI * 2
  };
}

// Усі з keys по разу, перш ніж хтось повториться, а порядок у кожному колі новий
function pickFromLap(key, keys, i) {
  const order = createMulberry32(`${key}-${Math.floor(i / keys.length)}`);
  return keys.map(a => ({ a, r: order() })).sort((x, y) => x.r - y.r)[i % keys.length].a;
}

// Хто приїздить у вільний день пари turn, або null
function getSpecialGuest(seedKey, turn) {
  const { superEvery, weekDays, lateChance } = SPECIAL_GUEST, { firstDay, everyDays } = RARE_GUEST;
  // Перша пара, що цілком лежить у тижні мешканця: тоді він приїде саме того тижня, хоч котрий день вільний
  const debut = a => Math.ceil(((ARCHETYPES[a].fromWeek - 1) * weekDays + 1 - firstDay) / everyDays);
  const newcomer = LATE_ARCH_KEYS.find(a => debut(a) === turn);
  if (newcomer) return newcomer;
  // Остання пара кола заходить на день у наступне десятидення, а на 51-й день, після 10 тижнів, чекати пізно
  const lap = Math.floor(turn / superEvery), free = [];
  for (let i = lap * superEvery; i < (lap + 1) * superEvery - 1; i++) if (!LATE_ARCH_KEYS.some(a => debut(a) === i)) free.push(i);
  if (free[Math.floor(createMulberry32(`${seedKey}-super-${lap}`)() * free.length)] === turn) return pickFromLap(`${seedKey}-super-lap`, SUPER_ARCH_KEYS, lap);
  const known = LATE_ARCH_KEYS.filter(a => debut(a) < turn), r = createMulberry32(`${seedKey}-late-${turn}`);
  return known.length && r() < lateChance ? known[Math.floor(r() * known.length)] : null;
}

// У кар'єрі на своєму поверсі звичайного пасажира заступає його сусід: студента з 3-го - школярка.
// Випадкових чисел не бере, тому хто, коли й куди їде, лишається таким самим
function getCareerNeighbour(arch, fromFloor, toFloor) {
  const who = RESIDENTS.find(q => ARCHETYPES[q.arch].like === arch && (q.floor === fromFloor || q.floor === toFloor));
  return who ? who.arch : arch;
}

function createPassengerTimeline(mode, seedKey, eventAt) {
  const rng = createMulberry32(`${seedKey}-passengers`), mischiefs = mode === 'hardcore' ? getMischiefPlan(seedKey) : [];
  let nextAt = FIRST_PASSENGER_AT;
  let guestDay = 1; // перший день, рідкісного сусіда якого ще не випустили

  function roll(t, r) {
    const ph = getPhaseAt(mode, t);
    const ev = eventAt(t);
    const evId = ev ? ev.id : null;
    let fromFloor, toFloor, arch = null;

    if (evId === 'vip_wave' && r() < 0.65) {
      fromFloor = 1;
      toFloor = 5 + Math.floor(r() * 4);
      arch = 'vip';
    } else if (evId === 'delivery' && r() < 0.72) {
      fromFloor = 1;
      toFloor = 2 + Math.floor(r() * (NUM_FLOORS - 1));
      arch = 'courier';
    } else if (ph.bias === 'morning' && r() < 0.72) {
      fromFloor = 2 + Math.floor(r() * (NUM_FLOORS - 1));
      toFloor = 1;
    } else if (ph.bias === 'evening' && r() < 0.70) {
      fromFloor = 1;
      toFloor = 2 + Math.floor(r() * (NUM_FLOORS - 1));
    } else {
      fromFloor = 1 + Math.floor(r() * NUM_FLOORS);
      do { toFloor = 1 + Math.floor(r() * NUM_FLOORS); } while (toFloor === fromFloor);
    }
    if (!arch) arch = r() < ph.vip ? 'vip' : REGULAR_ARCH_KEYS[Math.floor(r() * REGULAR_ARCH_KEYS.length)];
    if (mode === 'career') arch = getCareerNeighbour(arch, fromFloor, toFloor);
    return { at: t, fromFloor, toFloor, arch, bobPhase: r() * Math.PI * 2 };
  }

  return {
    // Хто вже чекає на старті. Окремий потік, щоб не зсувати основний розклад
    opening(count, t) {
      const r = createMulberry32(`${seedKey}-opening-${t}`);
      return Array.from({ length: count }, () => roll(t, r));
    },
    // Усі нові пасажири до моменту t включно
    takeUntil(t) {
      const out = [];
      const takeRare = until => {
        for (; mode === 'career' && (guestDay - 1) * CAREER_DAY_DURATION <= until; guestDay++) {
          const guest = getCareerGuest(seedKey, guestDay);
          if (guest && guest.at > until) return;
          if (guest) out.push(guest);
        }
      };
      while (nextAt <= t) {
        takeRare(nextAt);
        out.push(roll(nextAt, rng));
        if (rng() < 0.22 && nextAt > 60) out.push(roll(nextAt, rng));
        const ev = eventAt(nextAt);
        const evMult = (ev && (ev.id === 'vip_wave' || ev.id === 'delivery')) ? 0.78 : 1.0;
        const crowd = getMischiefsAt(mischiefs, nextAt).reduce((k, m) => k * (m.fx.crowd || 1), 1);
        nextAt += getPhaseAt(mode, nextAt).interval * evMult * crowd * (0.78 + rng() * 0.44);
      }
      takeRare(t);
      return out;
    }
  };
}
