#!/usr/bin/env node
// Бот грає сотні змін на справжньому коді гри й показує, як працює баланс.
//   node .claude/skills/balance-sim/scripts/sim.mjs                      спринт, усі стратегії
//   node .claude/skills/balance-sim/scripts/sim.mjs --mode hardcore      хардкор: купівель немає, тому по рядку на рівень гравця
//   node .claude/skills/balance-sim/scripts/sim.mjs --mode career        кар'єра
//   параметри: --games 200  --skill novice|average|master  --plan none|cheap|panel|steady|rush|otis  --days 30  --json
//   купівля кнопкою під шахтою, коли гра не стоїть: --live 0.5 (яку частку паузи між командами забирає дотик)
//   темп гравця: --think 2.4 (секунд між командами замість звичайних для рівня)
//   зміна дня з рідкісними сусідами: --daily (коди від 01.01.2027 замість випадкових), --daily off - ті самі зміни без них
//   картки дня в кар'єрі: --cards mixed|none|risk|calm|paid
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? def : process.argv[i + 1]; };
const mode = arg('mode', 'shift');
const games = Number(arg('games', mode === 'career' ? 60 : 200));
const maxDays = Number(arg('days', 30));
const cards = arg('cards', 'mixed');

// Заглушка для елементів сторінки: приймає будь-які звернення й нічого не робить
const noop = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop, construct: () => noop, set: () => true });
const context = vm.createContext({
  console, Math, performance, setTimeout: () => 0, clearTimeout: () => 0, requestAnimationFrame: () => 0,
  document: noop, window: noop, navigator: noop, history: noop,
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  sfx: noop, botHooks: { lost() {}, met() {} }
});
const load = file => vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
for (const f of ['config', 'timeline', 'save', 'album', 'state', 'cards', 'engine']) load(path.join(root, 'js', `${f}.js`));
// Малювання та інтерфейс боту не потрібні
vm.runInContext(`
  getCabCenter = () => ({ x: 0, y: 0 }); floorToY = () => 0;
  updateHUD = showToast = announceRareGuest = updateInfoStrip = launchFlyingCoins = spawnSparks = spawnSmoke = addPopup = saveCareerProgress = countShiftEnd = showCardPicker = hideCardPicker = () => {};
  endGame = () => { state.gameOver = true; };
  meetResident = p => botHooks.met(p);
  { const lost = handleLostPassenger; handleLostPassenger = (...args) => { botHooks.lost(); lost(...args); }; }
`, context);
load(path.join(here, 'bot.js'));
const daily = process.argv.includes('--daily') && mode === 'shift';
if (daily && arg('daily') === 'off') vm.runInContext('getRareGuest = () => null', context);
const dailyCode = i => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(2, 10).split('-').reverse().join('');
const think = Number(arg('think', 0));
if (think) vm.runInContext(`for (const s of Object.values(BOT_SKILLS)) { s.think = ${think}; s.label += ', команда раз на ${think} с'; }`, context);

const run = (skill, plan) => Array.from({ length: games }, (_, i) => {
  context.job = { mode, seed: daily ? dailyCode(i) : `SIM${i}`, skill, plan, maxDays, cards, live: Number(arg('live', 0)) };
  return vm.runInContext('playGame(job)', context);
});
const sorted = (rows, f) => rows.map(f).filter(v => v !== undefined).sort((a, b) => a - b);
const pct = (list, q) => list.length ? list[Math.min(list.length - 1, Math.floor(q * list.length))] : null;
const share = (rows, f) => Math.round(100 * rows.filter(f).length / rows.length);
const labels = vm.runInContext('({ skills: BOT_SKILLS, plans: BOT_PLANS, cards: BOT_CARDS })', context);
const tiers = vm.runInContext('ELEVATOR_BRANDS.map(b => b.id)', context);
const ranks = vm.runInContext('RANKS', context)[mode].map(r => r.id);

const skills = arg('skill') ? [arg('skill')] : ['novice', 'average', 'master'];
const plans = arg('plan') ? [arg('plan')] : mode === 'hardcore' ? ['none'] : ['none', 'cheap', 'panel', 'steady', 'rush', 'otis'];
const report = [];
for (const skill of skills) for (const plan of plans) {
  const rows = run(skill, plan), s = sorted(rows, r => r.score);
  const row = {
    'гравець': labels.skills[skill].label, ...(mode === 'hardcore' ? {} : { 'купівлі': labels.plans[plan].label }),
    'рахунок (медіана)': pct(s, 0.5), 'від-до (10-90%)': `${pct(s, 0.1)}-${pct(s, 0.9)}`,
    'перевезено': pct(sorted(rows, r => r.delivered), 0.5), 'втрачено': pct(sorted(rows, r => r.lost), 0.5),
    ...(mode === 'hardcore' ? {} : { 'зароблено ₴': pct(sorted(rows, r => r.earned), 0.5) })
  };
  const when = id => { const l = sorted(rows, r => r.bought[id]); return `${share(rows, r => id in r.bought)}%${l.length ? ` (${mode === 'career' ? `день ${pct(l, 0.5)}` : `${Math.round(pct(l, 0.5))} с`})` : ''}`; };
  if (mode === 'career') {
    row['днів (медіана)'] = pct(sorted(rows, r => r.day), 0.5);
    row['пройшли день 2/4/6, %'] = [2, 4, 6].map(d => share(rows, r => r.day > d)).join('/');
    row['на картки ₴'] = pct(sorted(rows, r => r.cardSpend), 0.5);
    row['лишилося ₴'] = pct(sorted(rows, r => r.coins), 0.5);
  }
  if (daily) {
    const rare = rows.filter(r => r.rare !== null);
    row['рідкісного довезено'] = rare.length ? `${share(rare, r => r.rare)}% із ${rare.length}` : '-';
  }
  if (mode !== 'career') row['знайомих за зміну, із 7'] = pct(sorted(rows, r => r.met), 0.5);
  if (mode === 'hardcore') {
    const held = sorted(rows, r => r.time);
    row['протримався, с (10% / медіана)'] = `${pct(held, 0.1)} / ${pct(held, 0.5)}`;
    row['усі 3 хвилини, %'] = share(rows, r => r.hearts > 0);
  } else {
    row['шахта 2'] = when('shaft2');
    row['шахта 3'] = when('shaft3');
    row['Сяйво Люкс'] = when('kone');
  }
  if (mode !== 'career') row[`ранги ${ranks.join('/')}, %`] = ranks.map(id => share(rows, r => vm.runInContext('getRank', context)(mode, r.score).id === id)).join('/');
  report.push(row);
}
if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 1));
else {
  console.log(`${mode === 'career' ? `Кар'єра (до дня ${maxDays}, картки: ${labels.cards[cards].label})` : mode === 'hardcore' ? 'Хардкор' : 'Спринт'}: ${games} ігор на рядок, ліфти: ${tiers.join(', ')}\n`);
  const keys = Object.keys(report[0]);
  console.log(`| ${keys.join(' | ')} |\n| ${keys.map(() => '---').join(' | ')} |`);
  for (const r of report) console.log(`| ${keys.map(k => r[k]).join(' | ')} |`);
}
