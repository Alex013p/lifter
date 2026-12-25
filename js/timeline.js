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
// Скільки днів будинок уже «старіє»: 0 до дня CAREER_LATE.afterDay включно
function getLateDays(day) {
  return Math.max(0, day - CAREER_LATE.afterDay);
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
    const early = Math.max(0, CAREER_RAMP.fullDay - day) / (CAREER_RAMP.fullDay - 1); // 1 у перший день, 0 від fullDay
    const baseInt = Math.max(CAREER_LATE.intervalMin,
      CAREER_RAMP.full + (CAREER_RAMP.firstDay - CAREER_RAMP.full) * early - getLateDays(day) * CAREER_LATE.intervalStep);
    const bias = prog < 0.46 ? 'morning' : prog > 0.54 ? 'evening' : 'mixed';
    const name = isPause ? 'Перерва' : bias === 'morning' ? 'Ранковий виїзд' : 'Вечірній наплив';
    return { name, interval: isPause ? 5.5 : baseInt, bias, vip: Math.min(0.35, 0.12 + (day - 1) * 0.045), sky: prog };
  }
  const phases = mode === 'hardcore' ? HARDCORE.phases : SHIFT_PHASES;
  const ph = phases.find(p => t < p.end) || phases[phases.length - 1];
  return { ...ph, sky: Math.min(1, t / SHIFT_DURATION) };
}

function createEventTimeline(mode, seedKey) {
  const rng = createMulberry32(`${seedKey}-events`);
  const list = [];
  const plan = mode === 'hardcore' ? getHardcoreEvents(rng) : null;
  let nextAt = plan ? HARDCORE.firstEventAt : FIRST_EVENT_AT;
  const getGap = () => {
    if (plan) return HARDCORE.eventGapMin + rng() * HARDCORE.eventGapSpread;
    const late = mode === 'career' && getLateDays(getCareerDayAt(nextAt)) > 0;
    return late ? CAREER_LATE.eventGapMin + rng() * CAREER_LATE.eventGapSpread : EVENT_GAP_MIN + rng() * EVENT_GAP_SPREAD;
  };
  return {
    // Подія, яка триває в момент t, або null
    at(t) {
      while (nextAt <= t) {
        const ev = plan ? plan[list.length % plan.length] : OSBB_EVENTS[Math.floor(rng() * OSBB_EVENTS.length)];
        list.push({ ...ev, startsAt: nextAt, endsAt: nextAt + ev.dur });
        nextAt += ev.dur + getGap();
      }
      return list.find(ev => t >= ev.startsAt && t < ev.endsAt) || null;
    }
  };
}

// У хардкорі кожна подія трапляється по разу, тому жоден код зміни не легший за інші. Порядок вирішує код,
// але блекаут останнім не буває: у фіналі мають працювати всі три ліфти
function getHardcoreEvents(rng) {
  const plan = OSBB_EVENTS.map(ev => ({ ev, r: rng() })).sort((a, b) => a.r - b.r).map(x => x.ev), last = plan.length - 1;
  if (plan[last].id === 'blackout') plan.splice(Math.floor(rng() * last), 0, plan.pop());
  return plan;
}

// День, на який припадає код зміни дня: 241226 -> номер дня від 01.01.1970. Для звичайних кодів - null
function getDayOfDailyCode(code) {
  const m = /^(\d\d)(\d\d)(\d\d)$/.exec(code);
  if (!m) return null;
  const day = Date.UTC(2000 + Number(m[3]), m[2] - 1, Number(m[1]));
  return new Date(day).getUTCDate() === Number(m[1]) ? day / 864e5 : null; // 310226 - такого дня немає
}

// Хто з рідкісних їде у зміні дня: за тиждень усі по разу
function getDailyRareArch(day) {
  const { cycleDays } = RARE_GUEST;
  const week = Math.floor(day / cycleDays), order = createMulberry32(`rare-week-${week}`);
  const plan = Array.from({ length: cycleDays }, (_, i) => ({ arch: RARE_ARCH_KEYS[i] || null, r: order() })).sort((a, b) => a.r - b.r);
  return plan[day - week * cycleDays].arch;
}
// Хто їде у звичайному спринті. Поки є зміна дня, рідкісні сусіди їздять лише в ній
function getSprintRareArch(code) {
  if (DAILY_ON) return null;
  const r = createMulberry32(`rare-sprint-${code}`);
  return r() < RARE_GUEST.sprintChance ? RARE_ARCH_KEYS[Math.floor(r() * RARE_ARCH_KEYS.length)] : null;
}

// Рідкісний сусід залежить лише від коду зміни, тому в усіх гравців він той самий і в ту саму мить.
// Повертає { at, arch, fromFloor, toFloor, bobPhase } або null: цього разу нікого.
// Випадкові числа беремо з окремих потоків, щоб не зсунути решту пасажирів
function getRareGuest(code) {
  const day = getDayOfDailyCode(code), arch = day === null ? getSprintRareArch(code) : getDailyRareArch(day);
  if (!arch) return null;
  const { from, spread } = RARE_GUEST;
  const r = createMulberry32(`rare-${code}`), home = RESIDENTS.find(q => q.arch === arch).floor, goesHome = r() < 0.5;
  return { at: from + r() * spread, fromFloor: goesHome ? 1 : home, toFloor: goesHome ? home : 1, arch, bobPhase: r() * Math.PI * 2 };
}

function createPassengerTimeline(mode, seedKey, eventAt, rareGuest = null) {
  const rng = createMulberry32(`${seedKey}-passengers`);
  let nextAt = FIRST_PASSENGER_AT;
  let rare = rareGuest;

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
      const takeRare = until => { if (rare && rare.at <= until) { out.push(rare); rare = null; } };
      while (nextAt <= t) {
        takeRare(nextAt);
        out.push(roll(nextAt, rng));
        if (rng() < 0.22 && nextAt > 60) out.push(roll(nextAt, rng));
        const ev = eventAt(nextAt);
        const evMult = (ev && (ev.id === 'vip_wave' || ev.id === 'delivery')) ? 0.78 : 1.0;
        nextAt += getPhaseAt(mode, nextAt).interval * evMult * (0.78 + rng() * 0.44);
      }
      takeRare(t);
      return out;
    }
  };
}
