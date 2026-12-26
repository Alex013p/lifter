// =========================================================================
// 6c. ХАРДКОР: КАПОСТІ, СКАРГИ Й ГІРШІ ЛІФТИ
// =========================================================================
// Правила й числа - HARDCORE і MISCHIEFS у js/config.js, розклад капостей - js/timeline.js.
// Капості діють разом і до кінця гри, тому в інших режимах state.mischiefs порожній і тут нічого не відбувається
function getMischief(id) { return state.mischiefs.find(m => m.id === id) || null; }

// Скільки місць у кабіні. Частину займають речі того, хто переїжджає
function getLiftSeats(shaft) {
  const { weightCap } = BRAND_MAP[shaft.brandId], boxes = getMischief('boxes');
  return boxes ? Math.min(weightCap, Math.max(HARDCORE.minSeats, weightCap - boxes.fx.boxes)) : weightCap;
}

// Скільки терпіння має той, хто приходить зараз: з кожним відрізком менше
function getHardcorePatience() { return Math.pow(HARDCORE.patienceStep, getWaveAt(state.timeElapsed)); }

// Остання мить: гіршати вже нікуди, і наступна скарга закінчує гру
function isLastChance() { return state.mode === 'hardcore' && state.shafts.every(s => getLiftTier(s) === 0); }

// Усі, хто чекає або їде, терплять ще щонайменше стільки секунд. maxPatience теж росте: більше за нього терпіння не буває
function calmEveryone(seconds) {
  for (const p of getEveryone()) {
    p.maxPatience = Math.max(p.maxPatience, seconds);
    p.patience = Math.max(p.patience, seconds);
  }
}
// В останню мить кожен довезений додає терпіння решті. Повертає, скільки секунд виграно
function winTime(delivered) {
  const seconds = delivered * HARDCORE.lastGain;
  for (const p of getEveryone()) p.patience = Math.min(p.maxPatience, p.patience + seconds);
  return seconds;
}

function updateMischiefs() {
  const { duel } = state;
  if (duel && duel.held && !duel.outlived && Math.floor(state.timeElapsed) > duel.held) { // порівнюємо цілі секунди, як у звіті
    duel.outlived = true;
    sfx.fanfare('clean');
    showToast(`Протримано довше, ніж ${duel.nick}!`);
  }
  const due = getMischiefsAt(state.mischiefPlan, state.timeElapsed);
  if (due.length > state.mischiefs.length) {
    state.mischiefs = due;
    const news = due.at(-1);
    if (news.fx.cat) state.catAt = state.timeElapsed + HARDCORE.catDelay;
    sfx.mischief();
    addBonusPopup(layout.w / 2, floorToY(6), news.name, BAD, 2.6);
  }
  const cat = getMischief('cat');
  if (cat && state.timeElapsed >= state.catAt) letCatJump(cat.fx.cat);
}

const CAT_SHOW_TIME = 1.6; // скільки секунд кота видно біля кабіни
// Кіт пробігає пультом: ліфт, що їде, забуває свої зупинки й рушає на інший поверх. Де всі стоять, там котові нудно, він спробує за мить
function letCatJump(every) {
  const moving = state.shafts.filter(s => s.state === 'moving');
  if (!moving.length) { state.catAt = state.timeElapsed + 0.5; return; }
  const [who, where] = getCatJump(`${state.mode}-${state.seed}`, state.catJumps++), shaft = moving[Math.floor(who * moving.length)];
  const floors = Array.from({ length: NUM_FLOORS }, (_, i) => i + 1).filter(f => f !== shaft.targetFloor && Math.abs(f - shaft.y) > 1);
  shaft.targetFloor = floors[Math.floor(where * floors.length)];
  shaft.queue = [];
  shaft.catTimer = CAT_SHOW_TIME;
  state.catAt = state.timeElapsed + every;
  sfx.meow(shaft.index);
  const pos = getCabCenter(shaft.index, shaft.y);
  addPopup(pos.x, pos.y - 20, `Мяу! На ${shaft.targetFloor}-й`, AMBER, shaft.index);
}

// Скарга: ліфт міняють на клас гірший. Якщо людина чекала в кабіні, то саме цей, інакше найближчий до її поверху.
// Повертає false, коли гіршати вже нікуди
function fileComplaint(passenger, cab) {
  const distance = s => (s === cab ? -1 : Math.abs(s.y - passenger.fromFloor));
  const [shaft] = state.shafts.filter(s => getLiftTier(s) > 0).sort((a, b) => distance(a) - distance(b));
  if (!shaft) return false;
  state.complaintAt = state.timeElapsed + HARDCORE.complaintGap;
  const brand = ELEVATOR_BRANDS[getLiftTier(shaft) - 1];
  shaft.brandId = brand.id;
  if (shaft.state === 'broken') resumeTrip(shaft); // гірший, зате справний
  if (isLastChance()) calmEveryone(HARDCORE.lastCalm);
  shaft.shakeTimer = 0.5;
  shaft.arrivalPulse = 1;
  cameraShake = 0.3;
  sfx.downgrade(shaft.index, brand.id);
  const pos = getCabCenter(shaft.index, shaft.y);
  spawnSparks(pos.x, pos.y, 16, BAD);
  for (let i = 0; i < 6; i++) spawnSmoke(pos.x, pos.y);
  addPopup(pos.x, pos.y - 20, `Тепер ${brand.short}`, BAD, shaft.index);
  return true;
}

// Що каже рядок угорі: коли всі ліфти вже найгірші - про останню скаргу, а доти - про нову капость. null - нічого особливого.
// wide - рядок займає все місце, і капості праворуч на цей час ховаються
function getHardcoreNews() {
  if (isLastChance()) return { title: 'Ще скарга - і кінець!', sub: 'кожен довезений +1 с', color: BAD, wide: true };
  const wave = getWaveAt(state.timeElapsed), fresh = state.mischiefs.length > 0 && state.timeElapsed - wave * HARDCORE.wave < HARDCORE.newsTime;
  if (!fresh) return null;
  if (wave >= MISCHIEFS.length) return { title: 'Усі капості вже тут', sub: 'далі лише люди', color: AMBER, wide: true };
  const { name, desc, iconKey } = state.mischiefs.at(-1);
  return { title: name, sub: desc, icon: SVG_ICONS[iconKey], color: AMBER, wide: true };
}
