// =========================================================================
// 11. URL HASH PARSING (SEED + DUEL), GAME FLOW, END REPORT & EVENTS
// =========================================================================
function safeDecode(s) { try { return decodeURIComponent(s); } catch { return s; } }
// Обрізає нікнейм до 16 символів. Половинка емодзі в кінці не дала б скласти посилання й почати гру
function cutNick(nick) { return nick.slice(0, 16).replace(/[\ud800-\udbff]$/, ''); }

function parseUrlHash() {
  const raw = (window.location.hash || '').replace('#', '').trim();
  if (!raw) return { mode: null, seed: null, duel: null };
  const short = parseShortHash(raw);
  if (short) return readChallenge(short);
  const parts = raw.split('&');
  const [modePart, seedPart] = parts[0].split('=');
  const mode = Object.keys(MODE_NAMES).includes(modePart) ? modePart : null;
  let nick = '', score = 0, held = 0;
  for (let i = 1; i < parts.length; i++) {
    if (parts[i].startsWith('beat=')) {
      const val = parts[i].slice(5);
      const sep = val.lastIndexOf(':');
      if (sep > 0) {
        nick = safeDecode(val.slice(0, sep));
        score = parseInt(val.slice(sep + 1), 10);
      }
    }
    if (parts[i].startsWith('held=')) held = parseInt(parts[i].slice(5), 10);
  }
  return readChallenge({ mode, seed: seedPart, score, held, nick });
}

// Адресу міг хтось зіпсувати, тому перевіряємо кожне поле
function readChallenge({ mode, seed, score, held, nick }) {
  // База приймає до 6 літер коду, а в хардкорі одну з них бере позначка режиму (js/leaderboard.js)
  const code = seed ? seed.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, mode === 'hardcore' ? 5 : 6) : null, name = cutNick(nick);
  const duel = name && score > 0 ? { nick: name, score } : null;
  if (duel && mode === 'hardcore' && held > 0 && held < 3600) duel.held = held; // скільки секунд протримався друг
  return { mode, seed: code, duel };
}

// Ціль дуелі в посиланні, а в реченні - так: «1:47 і 4320», у спринті й кар'єрі лише рахунок
function getDuelHash({ nick, score, held }) { return `&beat=${encodeURIComponent(nick)}:${score}${held ? `&held=${held}` : ''}`; }
function getDuelGoal({ score, held }) { return `${held ? `${formatHeldTime(held)} і ` : ''}${formatNum(score)}`; }

function isPageReload() {
  const nav = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
  return Boolean(nav && (nav.type === 'reload' || nav.type === 'back_forward'));
}

// Після старту зміни її код лишається в адресі сторінки. Коли гравець перезавантажує сторінку,
// це його власна зміна, а не виклик друга.
function isOwnHash({ mode, seed, duel }, isBoot) {
  if (duel) return false;
  if (mode === 'career') {
    const save = loadCareerSave('main');
    if (save && save.seed === seed) return true;
  }
  return isBoot && isPageReload() && lsGet(LS_OWN_HASH, '') === window.location.hash;
}

function clearUrlHash() {
  setPageUrl(window.location.pathname + window.location.search);
}

function applyIncomingHash(isBoot = false) {
  closeModeInfo(); // нове посилання змінює те, що запустить режим
  closeTrailer(); // виклик друга чекає в меню під вікном
  // Старі посилання на те, чого в грі вже немає, ведуть у звичайне меню. Рахунок бліцу (версії 7.12-7.16)
  // зі спринтом не порівняти, тому спринтом такий виклик не стає
  const gone = /^#blitz=/i.test(window.location.hash) ? 'Бліцу в грі більше немає'
    : !DAILY_ON && /^#liga=/i.test(window.location.hash) ? "Ліги під'їзду зараз немає" : '';
  if (gone) {
    clearUrlHash();
    setIncomingChallenge(null);
    showToast(gone);
    return;
  }
  const invite = parseLeagueInvite();
  if (invite) {
    const mine = loadLeague(), isMine = mine && mine.code === invite.code;
    setLeagueInvite(isMine ? null : invite);
    setIncomingChallenge(null);
    if (isMine) { clearUrlHash(); openLeague(); }
    return;
  }
  const parsed = parseUrlHash();
  const challenge = parsed.seed ? { mode: parsed.mode || 'shift', seed: parsed.seed, duel: parsed.duel } : null;
  if (challenge && isOwnHash(challenge, isBoot)) {
    clearUrlHash();
    setIncomingChallenge(null);
  } else {
    setIncomingChallenge(challenge);
  }
}

function setIncomingChallenge(challenge) {
  incomingChallenge = challenge;
  document.getElementById('seedChallengeBanner').classList.toggle('hidden', !challenge);
  if (challenge) {
    const { mode, seed, duel } = challenge;
    const isDaily = mode === 'shift' && isDailyCode(seed);
    const txtEl = document.getElementById('seedChallengeText');
    if (duel) {
      const goal = n => `<b class="red-ink">${n}</b>`;
      txtEl.innerHTML = `Тебе викликає <b>${escapeHtml(duel.nick)}</b>: ` + (duel.held
        ? `протримайся в хардкорі ${goal(formatHeldTime(duel.held))} і набери ${goal(formatNum(duel.score))}`
        : `побий ${goal(formatNum(duel.score))} у ${isDaily ? 'зміні дня' : MODE_NAMES[mode].where}`);
    } else if (isDaily) {
      txtEl.textContent = 'Виклик друга: зміна дня';
    } else {
      txtEl.textContent = `Виклик друга: ${MODE_NAMES[mode].same} пасажирами`;
    }
  }
  refreshMenu();
}

// Що запускає велика кнопка: виклик друга чи запрошення в лігу, а без них - зміну дня
function getMainStart() {
  if (!incomingChallenge) return leagueInvite ? 'league' : 'daily';
  const { mode, seed } = incomingChallenge;
  return mode === 'shift' && isDailyCode(seed) ? 'daily' : mode;
}

// Новачок ще не дограв жодної гри: ні до звіту, ні до кінця першого дня кар'єри з виклику друга.
// Хто грав до появи цієї позначки, того видно з його рекордів і збережень. Далі вона лишається, навіть коли кар'єру стерто
let hasPlayed = false; // якщо пам'ять браузера недоступна, повне меню тримається хоча б до перезавантаження сторінки
function isNewcomer() {
  const duelCareer = loadCareerSave('challenge');
  hasPlayed = hasPlayed || Boolean(lsGet(LS_PLAYED, '') || loadDaily() || LeaderboardService.getLocal().length || loadCareerSave('main') || (duelCareer && duelCareer.day > 1));
  if (hasPlayed) lsSet(LS_PLAYED, '1');
  return !hasPlayed;
}

function refreshMenu() {
  const first = isNewcomer();
  document.getElementById('startModal').classList.toggle('no-nick', !hasNickname());
  document.getElementById('startModal').classList.toggle('is-first', first);
  document.getElementById('startModal').classList.toggle('no-daily', !DAILY_ON);
  const notice = (!first && DAILY_ON) || Boolean(incomingChallenge || leagueInvite);
  document.getElementById('menuNotice').classList.toggle('hidden', !notice);
  document.getElementById('startModal').classList.toggle('has-notice', notice); // на малому екрані табло поступається місцем оголошенню
  document.getElementById('mainStartLabel').textContent = incomingChallenge ? 'Виклик друга' : leagueInvite ? 'Увійти в лігу' : first ? 'Перша зміна' : 'Зміна дня';
  // Світиться те, з чого варто почати: режим, куди кличе друг, а новачкові - спринт. Хардкор теж за кнопкою «Спринт»
  const lit = DAILY_ON ? null : incomingChallenge ? (incomingChallenge.mode === 'career' ? 'career' : 'shift') : first ? 'shift' : null;
  document.getElementById('btnStartShift').classList.toggle('is-lit', lit === 'shift');
  document.getElementById('btnStartCareer').classList.toggle('is-lit', lit === 'career');
  document.getElementById('leagueInviteBanner').classList.toggle('hidden', Boolean(incomingChallenge) || !leagueInvite);
  document.getElementById('dailyNotice').classList.toggle('hidden', Boolean(incomingChallenge || leagueInvite));
  document.getElementById('btnStartLeague').classList.toggle('hidden', !DAILY_ON || Boolean(incomingChallenge || leagueInvite)); // оголошення з кнопкою вище, місця для таблички немає
  refreshStartCareerCard();
  refreshDailyCard();
  refreshLeague();
  showMenuLed();
}

// Табло на пульті по черзі показує, чого гравець уже досяг
let menuLedStep = 0;
function getMenuLedLines() {
  if (document.getElementById('startModal').classList.contains('is-first')) return ['Ліфти чекають на тебе'];
  const lines = [], streak = getDailyStreak(), save = loadCareerSave('main');
  const best = getOwnBest('shift', playerNickname), hardBest = getOwnBest('hardcore', playerNickname);
  if (streak > 1) {
    lines.push(`${formatDays(streak)} поспіль`);
    lines.push(isStreakOnSickLeave() ? 'Зіграй зміну дня сьогодні' : getSickLeaveNote());
  }
  if (loadBook().wins) lines.push(CAREER_POSTS.at(-1).name);
  if (save) lines.push("Кар'єра чекає на тебе");
  if (best) lines.push(`Рекорд спринту ${formatNum(best)}`);
  if (hardBest) lines.push(`Рекорд хардкору ${formatNum(hardBest)}`);
  return lines.length ? lines : ['Ліфти чекають на тебе'];
}
function showMenuLed() {
  const lines = getMenuLedLines();
  document.getElementById('menuLed').textContent = lines[menuLedStep % lines.length];
}

let scoreAnimRaf = null;
let toastTimer = null;

// Нікнейм обов'язковий, і гравець вписує його сам: без нього не починається жодна гра, зокрема й за посиланням друга.
// Порожній рядок - нікнейма ще немає
function readNickname(input = document.getElementById('nicknameInput')) {
  const nick = input.value.trim();
  const visible = nick.replace(/[\u115F\u1160\u2800\u3164\uFFA0]/g, ''); // «порожні» літери з сайтів невидимих ніків
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(visible) && !isReadyNickname(nick) ? nick : '';
}

// До версії 7.45.0 гра сама називала новачка «Диспетчер 4721». Це не власний нікнейм, тож його просимо вписати
function isReadyNickname(nick) { return /^Диспетчер \d{4}$/.test(nick); }

function hasNickname() { return Boolean(playerNickname) && !isReadyNickname(playerNickname); }

function showNicknameError(show) {
  const input = document.getElementById('nickAskInput');
  document.getElementById('nicknameError').classList.toggle('hidden', !show);
  input.parentElement.classList.toggle('nick-missing', show);
  input.setAttribute('aria-invalid', String(show));
}

// Нікнейм для нової гри. Стерте поле на пульті повертає попередній, а якщо нікнейма ще не було, меню питає його посередині екрана
function takeNickname() {
  const nick = readNickname();
  if (nick) { setNickname(nick); return true; }
  if (hasNickname()) { document.getElementById('nicknameInput').value = playerNickname; return true; }
  refreshMenu();
  document.getElementById('nickAskInput').focus();
  return false;
}

function getTakenText(nick) { return `Нікнейм «${nick}» уже зайнято`; }

// Доки не було зв'язку, нікнейм зайняв хтось інший, а попереднього в гравця немає: питаємо ще раз
function askNicknameAgain() {
  const { lost } = NickService.load();
  if (!lost || (playerNickname && playerNickname !== lost)) return;
  playerNickname = '';
  lsSet(LS_NICK, '');
  document.getElementById('nicknameInput').value = '';
  closeModeInfo();
  hideToast(); // те саме вже каже панель
  document.getElementById('nickAskInput').value = lost;
  document.getElementById('nicknameError').textContent = `${getTakenText(lost)}, впиши інший`;
  showNicknameError(true);
  refreshMenu();
}

function showNickCheck(on) {
  document.getElementById('btnNickGo').disabled = on;
  document.getElementById('nickGoText').textContent = on ? 'Перевіряю нікнейм...' : 'Відчинити двері';
}

// «Відчинити двері» під запитанням про нікнейм. Якщо база мовчить, двері відчиняються все одно
async function answerNickname() {
  if (document.getElementById('btnNickGo').disabled) return;
  const input = document.getElementById('nickAskInput'), nick = readNickname(input);
  document.getElementById('nicknameError').textContent = isReadyNickname(input.value.trim()) ? "Це ім'я роздавала гра, впиши своє" : 'Щоб почати гру, впиши свій нікнейм';
  showNicknameError(!nick);
  if (!nick) { input.focus(); return; }
  if (!NickService.isMine(nick)) {
    showNickCheck(true);
    const answer = await Promise.race([NickService.check(nick), new Promise(done => setTimeout(done, NICK_WAIT_MS))]);
    showNickCheck(false);
    if (readNickname(input) !== nick) return; // за цей час вписали інше: чекаємо на новий дотик
    if (answer === 'taken') {
      document.getElementById('nicknameError').textContent = `${getTakenText(nick)}, впиши інший`;
      showNicknameError(true);
      input.focus();
      return;
    }
  }
  document.getElementById('nicknameInput').value = nick;
  setNickname(nick);
  input.blur(); // ховає клавіатуру
  refreshMenu();
  const menu = document.getElementById('startModal');
  menu.classList.add('is-opening');
  setTimeout(() => menu.classList.remove('is-opening'), 650); // стільки ж роз'їжджаються двері в css/panel.css
  sfx.cabFull(); sfx.doorOpen();
  ignoreTaps('startModal'); // «Спринт» і «Кар'єра» щойно з'явилися, другий дотик подвійного їх не чіпає
}

function setNickname(nick) {
  playerNickname = nick;
  lsSet(LS_NICK, nick);
  const book = NickService.load(), { lost } = book;
  if (lost) { book.lost = ''; NickService.save(); }
  LeaderboardService.claimReadyRecords(nick, lost);
  NickService.confirm();
}

function startGame(mode, { seed = null, duel = null, save = null, careerSlot = 'main' } = {}) {
  if (!takeNickname()) return;
  hideToast(); // напис із меню не має висіти над першими пасажирами
  if (scoreAnimRaf) { cancelAnimationFrame(scoreAnimRaf); scoreAnimRaf = null; }
  flyingCoins = [];
  cameraShake = 0;
  drags.clear(); // пальці, що лишилися на екрані, не керують новою грою
  sfx.init();
  const isOwnGame = !seed; // код друга завжди приходить у seed, власна кар'єра продовжується без нього
  const seedToUse = save ? save.seed : (seed || generateSeedCode());
  // Зміна з посилання друга, навіть якщо в ньому немає рахунку: недограною вона лишиться в меню
  const isFromLink = Boolean(duel || (seed && [incomingChallenge, state.isFromLink && state].some(c => c && c.mode === mode && c.seed === seed)));
  setIncomingChallenge(null);

  // Зміною дня її робить сам код, тому працюють і картка в меню, і посилання друга, і повторна гра.
  // День запам'ятовуємо на старті: зміна може закінчитися вже після півночі
  const today = getDailyDay();
  const dailyDay = DAILY_ON && mode === 'shift' && seedToUse === getDailyCode(today) ? today : null;

  const hashBase = `#${mode}=${seedToUse}`;
  setPageUrl(duel ? hashBase + getDuelHash(duel) : hashBase);
  if (isOwnGame || (dailyDay && !duel)) lsSet(LS_OWN_HASH, hashBase);

  state = createState(mode, { seed: seedToUse, duel, day: save ? save.day : 1, careerSlot });
  state.dailyDay = dailyDay;
  state.isFromLink = isFromLink;

  if (mode === 'career') {
    // Книжка за цей час могла вирости від іншої кар'єри, власної чи з виклику
    const bookDay = loadBook().day;
    state.bestDay = save && Number.isFinite(save.bestDay) ? Math.max(save.bestDay, bookDay > save.day ? bookDay : 0) : bookDay;
    recordCareerDay(state.day);
  }
  if (save) {
    state.hearts = save.hearts;
    state.coins = save.coins;
    state.totalEarned = save.totalEarned;
    state.score = save.score;
    state.maxCombo = save.maxCombo;
    state.delivered = save.delivered;
    state.cleanTrips = save.cleanTrips;
    state.lost = save.lost ?? null;
    state.weekLost = save.weekLost ?? null;
    state.dayLost = save.dayLost ?? 0;
    state.stars = Array.isArray(save.stars) ? [...save.stars] : createWeekStars(state.day).filter(Boolean);
    state.upgrades = { ...state.upgrades, ...save.upgrades }; // новий апгрейд у старому збереженні має рівень 0
    save.shafts.forEach((sv, idx) => {
      if (state.shafts[idx]) {
        state.shafts[idx].brandId = sv.brandId;
        state.shafts[idx].locked = sv.locked;
        state.shafts[idx].totalCarried = sv.totalCarried || 0;
      }
    });
  }

  selectedShaftIdx = 0;
  pendingInstallFx = [];
  document.body.classList.toggle('no-shop', !hasShop()); // без магазину пульт під будинком зайвий, його місце бере будинок
  placeShafts();

  showMenu(false);
  hideFired();
  document.getElementById('gameOverModal').classList.add('hidden');
  document.getElementById('pauseOverlay').classList.add('hidden');
  document.getElementById('shopModal').classList.add('hidden');
  hideCardPicker();
  document.getElementById('pauseCareerNote').classList.toggle('hidden', mode !== 'career');
  document.getElementById('pauseSeedInfo').textContent = `Код зміни: ${seedToUse}`;
  shopPreviews = [];
  updateInfoStrip();

  // Продовжена кар'єра починається з вибору картки: перші пасажири приходять після нього, щоб картка діяла й на них
  if (mode === 'career') { loadCareerLook(); loadProtocolPic('osbbhead-photo'); } // наказ про звільнення підписує голова ОСББ
  if (mode === 'hardcore' && !lookPics.has('cat-face')) loadPic('cat-face'); // кіт прийде на пульт, а звідти міг не довантажитися
  if (mode === 'career' && state.day > 1) state.openingCount = 3;
  else spawnOpeningPassengers(3);
  updateHUD(true);

  if (mode === 'career') { commitCareerCheckpoint(); saveCareerProgress(); }
  countShiftStart(); // до уроку: з його позначки видно, чи грали тут раніше
  loadProtocolPic('report-lift'); // щоб звіт відкрився вже з картинкою
  startCoach();
  if (mode === 'career' && state.day > 1) offerDayCards();
}

function pointsWord(n) { return n % 10 === 1 && n % 100 !== 11 ? 'очка' : 'очок'; } // «забракло 1 очка, 5 очок»
function scoreWord(n) { return formatCount(n, 'очко', 'очки', 'очок').split(' ')[1]; } // «1 очко, 2 очки, 5 очок»

// Під картинкою один рядок: чого забракло до найближчої цілі, наступного рангу чи власного рекорду
function getEndGoal(mode, score, ownBest) {
  if (mode === 'career') return getCareerGoals(state);
  const next = getNextRank(mode, score), { from } = getRank(mode, score), goals = [];
  if (next) goals.push({ name: `рангу ${next.id}`, gap: next.from - score, part: (score - from) / (next.from - from) });
  if (ownBest > score) goals.push({ name: `рекорду ${formatNum(ownBest)}`, gap: ownBest - score, part: score / ownBest });
  const goal = goals.sort((a, b) => a.gap - b.gap)[0];
  return goal ? { title: `До ${goal.name} забракло ${formatNum(goal.gap)} ${pointsWord(goal.gap)}`, part: goal.part } : { title: 'Найвищий ранг!', part: 1 };
}
function renderEndGoal({ title, part }) {
  document.getElementById('endGoal').textContent = title;
  const fill = document.getElementById('endGoalFill');
  fill.style.width = '0%';
  void fill.offsetWidth; // щоб смужка щоразу росла від нуля
  fill.style.width = `${Math.round(100 * part)}%`;
}

// 125 секунд -> «2:05»
function formatHeldTime(sec) { return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`; }
// «кур'єр, 5-й поверх»
function describePassenger({ arch, fromFloor }) {
  const { label } = ARCHETYPES[arch];
  return `${label === 'VIP' ? label : label.toLowerCase()}, ${fromFloor}-й поверх`;
}

// Дивимося на кінцевий рахунок: рекорд друга можна побити посеред зміни, а потім втратити очки.
// У хардкорі хваляться й часом, тому хто протримався довше, але набрав менше, бачить і те, і те
function getDuelResult(duel, score) {
  const gap = duel.score - score, friend = `${duel.nick}: ${getDuelGoal(duel)}`;
  return gap < 0 ? `Дуель виграно!\n${friend}, твій рахунок: ${formatNum(score)}`
    : gap > 0 ? `${duel.outlived ? 'Довше, але очок менше' : 'Дуель програно'}\n${friend}, забракло ${formatNum(gap)} ${pointsWord(gap)}`
    : `Нічия!\n${friend}, у тебе стільки ж`;
}

function endGame() {
  state.gameOver = true;
  state.running = false;
  hasPlayed = true;
  countShiftEnd();
  clearActiveEvent();
  updateHUD(); // остання втрата обриває кадр до оновлення панелі, і за звітом лишалося б зайве серце
  if (state.mode === 'career') clearCareerSave(state.careerSlot);

  const grade = getRank(state.mode, state.score).id;

  const activeShafts = state.shafts.filter(hasLift);
  let bestTierBrand = BRAND_MAP[(activeShafts[0] || state.shafts[0]).brandId] || ELEVATOR_BRANDS[0];
  for (const s of activeShafts) {
    const b = BRAND_MAP[s.brandId];
    if (b && b.tier > bestTierBrand.tier) bestTierBrand = b;
  }

  const subtitleEl = document.getElementById('endSubtitle');
  subtitleEl.classList.toggle('hidden', !state.duel && !state.won);
  subtitleEl.textContent = [
    state.won && `Лариса Петрівна, голова ОСББ:\n«${WEEK_NOTES.at(-1)}»`,
    state.duel && getDuelResult(state.duel, state.score)
  ].filter(Boolean).join('\n');
  // Без сердець власна кар'єра закінчується, тож і «Переграти», і «Нова зміна» були б тим самим першим днем
  const isOwnCareer = state.mode === 'career' && state.careerSlot === 'main';
  document.getElementById('gameOverModal').classList.toggle('is-own-career', isOwnCareer);
  document.getElementById('btnPlayNewSeed').textContent = isOwnCareer ? (state.won ? "Нова кар'єра" : "Почати кар'єру заново") : state.mode === 'career' ? "Моя кар'єра" : 'Нова зміна';

  document.getElementById('endGrade').textContent = grade;
  document.getElementById('endDelivered').textContent = state.delivered;
  document.getElementById('endLost').textContent = state.lost ?? '-';
  const heldTime = state.mode === 'hardcore' ? formatHeldTime(state.timeElapsed) : '';
  document.getElementById('endHeld').textContent = heldTime ? `Протримано ${heldTime}. ` : '';

  const daily = state.dailyDay ? recordDaily(state.dailyDay, state.score) : null;
  const dailyEl = document.getElementById('endDaily');
  dailyEl.classList.toggle('hidden', !daily);
  if (daily) {
    dailyEl.textContent = `Твій рекорд дня: ${daily.best}${streakSuffix(daily.streak)}${daily.streak > 1 && daily.sick === daily.day - 1 ? '\nЛікарняний урятував серію' : ''}`;
  }

  lastEndSummary = {
    mode: state.mode,
    seed: state.seed,
    score: state.score,
    grade,
    delivered: state.delivered,
    day: state.day,
    won: state.won,
    stars: [...state.stars],
    dailyDay: state.dailyDay,
    heldTime, held: Math.floor(state.timeElapsed),
    mischiefs: state.mischiefs.map(m => m.id),
    lastLost: state.lastLost,
    nick: playerNickname,
    lost: state.lost,
    date: getDailyDate(state.dailyDay || getDailyDay()),
    picture: null // готовий файл для «Поділитися», з'являється за мить
  };
  lastEndSummary.quote = pickProtocolQuote(lastEndSummary);

  const endScoreSnapshot = state.score;
  if (state.dailyDay) recordLeagueDay(state.dailyDay, { score: state.score, bestLift: bestTierBrand.name, delivered: state.delivered, cleanTrips: state.cleanTrips });
  // Рекорд читаємо до запису цього результату, інакше порівнювали б його із самим собою
  const ownBest = getOwnBest(state.mode, playerNickname);
  const goal = getEndGoal(state.mode, endScoreSnapshot, ownBest);
  // У кар'єрі важить не рахунок, а як далеко вдалося дійти
  lastEndSummary.isRecord = state.mode === 'career' ? goal.isRecord : endScoreSnapshot > (ownBest || 0);
  document.getElementById('endNewRecord').classList.toggle('hidden', !lastEndSummary.isRecord);
  LeaderboardService.submit({
    nickname: playerNickname,
    mode: state.mode,
    seed: state.seed,
    score: endScoreSnapshot,
    bestLift: heldTime || bestTierBrand.name, // у хардкорі на місці ліфта час, інших полів для нього база не має
    delivered: state.delivered,
    cleanTrips: state.cleanTrips,
    day: state.won ? LAST_CAREER_DAY + 1 : state.mode === 'career' ? Math.min(state.day, LAST_CAREER_DAY) : state.day // день після останнього означає, що кар'єру пройдено
  });

  document.getElementById('shopModal').classList.add('hidden');
  document.getElementById('pauseOverlay').classList.add('hidden');
  document.getElementById('gameOverModal').classList.remove('hidden');
  hideToast();
  ignoreTaps('gameOverModal'); // дотик, призначений ліфту, не має натискати кнопку звіту
  renderEndGoal(goal);
  renderEndAlbum();
  renderEndLeague();

  document.getElementById('endScoreAnim').textContent = endScoreSnapshot;
  document.getElementById('endQuote').textContent = `${lastEndSummary.quote.who}: «${lastEndSummary.quote.text}»`;
  // Дуель, рекорд дня, ліга й альбом є не в кожному звіті. Їхнє місце віддає картинка, щоб звіт не доводилося прокручувати
  const extra = ['endSubtitle', 'endDaily', 'endLeague', 'btnEndAlbum'].map(id => document.getElementById(id).getBoundingClientRect().height)
    .reduce((sum, h, i) => sum + (h ? h + [10, 1, 1, 12][i] : 0), 0);
  document.getElementById('endPicture').style.setProperty('--end-extra', `${Math.ceil(extra)}px`);
  if (isFired()) {
    // Звіт уже готовий, але лежить під сценою. Картинка й смужка оживають, коли гравець до них дійде
    const summary = lastEndSummary;
    showFired(() => { ignoreTaps('gameOverModal'); renderEndGoal(goal); showProtocol(summary); });
  } else showProtocol(lastEndSummary);
  refreshMenu();
}

// «Почати спочатку» перекреслює гру, а в кар'єрі ще й стирає прогрес, тому просить другого натискання
const RESTART_LABEL = '↺ Почати спочатку';
let restartAskedAt = 0;

function resetRestartConfirm() {
  const btn = document.getElementById('btnRestartFromPause');
  restartAskedAt = 0;
  btn.textContent = RESTART_LABEL;
  btn.classList.remove('key-danger');
}

function confirmRestart() {
  // Рахуємо від останнього дотику: швидка серія, хоч яка довга, нічого не стирає
  const now = performance.now(), asked = restartAskedAt;
  restartAskedAt = now;
  if (asked) return now - asked > 500;
  const btn = document.getElementById('btnRestartFromPause');
  btn.textContent = state.mode === 'career' ? 'Стерти прогрес і почати з першого тижня?' : 'Почати спочатку? Тисни ще раз';
  btn.classList.add('key-danger');
  return false;
}

function togglePause(withClick = true) {
  if (!document.getElementById('leaderboardModal').classList.contains('hidden')) {
    closeLeaderboard();
    return;
  }
  if (!state || state.isDemo || state.gameOver || state.cardOffer || tutActive) return;
  if (!document.getElementById('shopModal').classList.contains('hidden')) {
    closeShop();
    return;
  }
  const overlay = document.getElementById('pauseOverlay');
  const willPause = overlay.classList.contains('hidden');
  resetRestartConfirm();
  state.paused = willPause;
  // Що сьогодні особливого: на екрані гри цього напису немає, щоб не відволікав
  const today = getDayCardLabel();
  document.getElementById('pauseNote').textContent = today ? `Сьогодні: ${today}` : '';
  const list = document.getElementById('pauseMischiefs');
  list.classList.toggle('is-many', state.mischiefs.length > 4);
  list.innerHTML = state.mischiefs.map(m => `<li>${SVG_ICONS[m.iconKey]}<span><b>${m.name}</b> <i>${m.desc}</i></span></li>`).join('');
  overlay.classList.toggle('hidden', !willPause);
  if (willPause) hideToast();
  if (withClick) sfx.click();
}

// Напис лежить на даху будинку: унизу він закрив би перший поверх або кнопки вікна.
// Якщо там підказка чи заголовок таблиці лідерів, стає вниз (#toastContainer у css/panel.css)
function showToast(msg, ms = 2600) {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  container.innerHTML = `<div class="led toast">${escapeHtml(msg)}</div>`;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, ms);
}
// Вікно, відкрите поверх гри, починається з чистого екрана: напис про гру закривав би його заголовок
function hideToast() { document.getElementById('toastContainer').innerHTML = ''; }

function getSoundLabel() { return sfx.muted ? 'Без звуку' : music.off ? 'Без музики' : 'Звук є'; }

function updateMuteUI() {
  document.getElementById('iconSoundOn').classList.toggle('hidden', sfx.muted);
  document.getElementById('iconSoundOff').classList.toggle('hidden', !sfx.muted);
  const label = getSoundLabel(), btn = document.getElementById('btnMenuSound');
  document.getElementById('muteLabel').textContent = label;
  btn.dataset.sound = sfx.muted ? 'none' : music.off ? 'effects' : 'all';
  btn.setAttribute('aria-label', label);
}

function openLeaderboard(tab = null, scope = 'global') {
  const typedNick = readNickname();
  if (typedNick) setNickname(typedNick);
  currentLbTab = tab || (state && !state.isDemo ? state.mode : getLastPlayedMode());
  currentLbScope = scope;
  document.getElementById('btnInviteFriend').classList.toggle('hidden', !state.isDemo); // у звіті вже є «Поділитися з друзями»
  updateLbTabStyles();
  document.getElementById('leaderboardModal').classList.remove('hidden');
  renderLeaderboardModal();
}

function closeLeaderboard() {
  document.getElementById('leaderboardModal').classList.add('hidden');
}

function updateLbTabStyles() {
  const on = { lbTabShift: currentLbTab === 'shift', lbTabHardcore: currentLbTab === 'hardcore', lbTabCareer: currentLbTab === 'career', lbScopeGlobal: currentLbScope === 'global', lbScopeSeed: currentLbScope === 'seed' };
  for (const [id, isOn] of Object.entries(on)) document.getElementById(id).classList.toggle('is-on', isOn);
  document.getElementById('lbScopes').classList.toggle('hidden', !getLbSeed());
  document.getElementById('lbRule').textContent = LB_RULES[currentLbTab];
}

// Коротке посилання: літера режиму, код зміни, нікнейм, рахунок і час хардкору в системі з основою 36.
// Наприклад, #hLK5D-Alex-872.4s. Рахунок останній, бо розділовий знак у кінці месенджери від посилання відрізають. Довгі посилання старих версій parseUrlHash теж розуміє
const LINK_MODES = { s: 'shift', h: 'hardcore', c: 'career' };
function getShortHash({ mode, seed, score, held }, nick) {
  return `#${mode[0]}${seed}-${packNick(nick)}-${score.toString(36)}${mode === 'hardcore' ? `.${held.toString(36)}` : ''}`;
}
function parseShortHash(raw) {
  const text = raw.split('&')[0]; // далі - те, що дописують до посилань соцмережі
  // Обрізане посилання без рахунку все одно веде в ту саму зміну
  const [, letter, seed, nick = '', score, held] = /^([shc])([A-Z0-9]{1,6})-(.+)-([0-9a-z]{1,6})(?:\.([0-9a-z]{1,4}))?$/i.exec(text) || /^([shc])([A-Z0-9]{1,6})-/i.exec(text) || [];
  return letter ? { mode: LINK_MODES[letter.toLowerCase()], seed, score: parseInt(score, 36), held: parseInt(held, 36), nick: unpackNick(nick) } : null;
}

// Кирилиця в адресі перетворюється на довгі «%D0%9E», тому кожну літеру пишемо одним байтом: спершу латиниця, далі кирилиця.
// «Оля» стає «~nrvP». Чого в цій таблиці немає, наприклад емодзі, лишається по-старому
const NICK_LETTERS = String.fromCharCode(...Array.from({ length: 128 }, (_, i) => i), ...Array.from({ length: 96 }, (_, i) => 0x400 + i)) + 'Ґґ’ʼ№';
function packNick(nick) {
  if (/^[A-Za-z0-9]+$/.test(nick)) return nick;
  const bytes = [...nick].map(ch => NICK_LETTERS.indexOf(ch));
  if (bytes.includes(-1)) return encodeURIComponent(nick).replace(/~/g, '%7E');
  return `~${btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}
function unpackNick(packed) {
  const text = packed.replace(/^%7E(?=[\w-]+$)/i, '~'); // хтось дорогою закодував саму позначку
  if (text[0] !== '~') return safeDecode(text);
  try { return [...atob(text.slice(1).replace(/-/g, '+').replace(/_/g, '/'))].map(ch => NICK_LETTERS[ch.charCodeAt(0)] || '').join(''); } catch { return ''; }
}

// Результат видно на картинці, тож поруч із нею лише заклик. Без картинки результат іде першим рядком
function buildChallengeText(s, withPicture = false) {
  const where = s.dailyDay ? `Зміна дня, ${getDailyDate(s.dailyDay)}` : getProtocolMode(s), result = `${where}: ${formatNum(s.score)} ${getProtocolCaption(s)}`;
  return [...(withPicture ? [] : [result]), 'Можеш краще?', getShareUrl(getShortHash(s, playerNickname))].join('\n');
}

const PICTURE_WAIT_MS = 2500; // довше чекати не можна: телефон забуде про дотик і не відкриє «Поділитися»

async function shareChallenge() {
  const s = lastEndSummary;
  if (!s) return;
  if (!s.picture) await Promise.race([s.ready, new Promise(done => setTimeout(done, PICTURE_WAIT_MS))]);
  const withPicture = canSharePicture(s.picture);
  shareText(buildChallengeText(s), 'Виклик скопійовано! Тепер надішли його другу.', withPicture && { files: [s.picture], text: buildChallengeText(s, true) });
}

// Щойно відкрите вікно мить не приймає дотиків: вони призначені тому, що було на цьому місці раніше.
// Швидка серія дотиків цю мить (WINDOW_TAP_GUARD_MS з album.js) подовжує, але не довше за WINDOW_TAP_GUARD_MAX_MS
const WINDOW_TAP_GUARD_MAX_MS = 1500;
function ignoreTaps(id) {
  const el = document.getElementById(id);
  const openedAt = performance.now();
  let timer = 0;
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      el.style.pointerEvents = '';
      removeEventListener('pointerdown', wait, true);
    }, Math.min(WINDOW_TAP_GUARD_MS, Math.max(0, openedAt + WINDOW_TAP_GUARD_MAX_MS - performance.now())));
  };
  el.style.pointerEvents = 'none';
  addEventListener('pointerdown', wait, true);
  wait();
}

// Меню лежить поверх поля гри, а панель над будинком на цей час ховається
function showMenu(show) {
  document.getElementById('startModal').classList.toggle('hidden', !show);
  if (show) ignoreTaps('startModal'); // другий дотик подвійного по «Меню» запускав би нову гру
  document.body.classList.toggle('in-menu', show);
  resizeCanvas(); // у меню пульта під будинком немає, тож поле стає вищим
}

function returnToMenu() {
  if (scoreAnimRaf) {
    cancelAnimationFrame(scoreAnimRaf);
    scoreAnimRaf = null;
  }
  let unfinishedChallenge = null;
  // Недограний день не зберігаємо: у слоті вже лежить знімок початку цього дня з усіма втратами
  if (state && !state.isDemo && !state.gameOver) {
    const isChallenge = state.mode === 'career' ? state.careerSlot === 'challenge' && state.hearts > 0 : state.isFromLink;
    if (isChallenge) unfinishedChallenge = { mode: state.mode, seed: state.seed, duel: state.duel };
  }
  hideFired();
  document.getElementById('pauseOverlay').classList.add('hidden');
  document.getElementById('gameOverModal').classList.add('hidden');
  document.getElementById('shopModal').classList.add('hidden');
  document.getElementById('tutorialOverlay').classList.add('hidden');
  hideCardPicker();
  document.getElementById('leaderboardModal').classList.add('hidden');
  closeAlbum();
  tutActive = false;
  shopPreviews = [];
  flyingCoins = [];
  cameraShake = 0;
  drags.clear();

  stopCoach();
  state = createState('shift', { isDemo: true });
  placeShafts();
  spawnOpeningPassengers(2);
  updateInfoStrip();
  showMenu(true);
  setIncomingChallenge(unfinishedChallenge);
  askNicknameAgain();
}
