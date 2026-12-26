#!/usr/bin/env node
// Бот грає сотні змін на справжньому коді гри й показує, як працює баланс.
//   node .claude/skills/balance-sim/scripts/sim.mjs                      спринт, усі стратегії
//   node .claude/skills/balance-sim/scripts/sim.mjs --mode hardcore      хардкор: купівель немає, тому по рядку на рівень гравця
//   node .claude/skills/balance-sim/scripts/sim.mjs --mode career        кар'єра
//   параметри: --games 200  --skill novice|average|skilled|master  --plan none|cheap|panel|steady|rush|otis  --days 50  --json
//   купівля кнопкою під шахтою, коли гра не стоїть: --live 0.5 (яку частку паузи між командами забирає дотик)
//   темп гравця: --think 2.4 (секунд між командами замість звичайних для рівня)
//   ті самі дні кар'єри без рідкісних сусідів: --guests off
//   картки дня в кар'єрі: --cards mixed|none|risk|calm|paid
import { loadGame } from './game.mjs';

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? def : process.argv[i + 1]; };
const mode = arg('mode', 'shift');
const games = Number(arg('games', mode === 'career' ? 60 : 200));
const maxDays = Number(arg('days', 50));
const weeks = [1, 2, 3, 5, 7, 10].filter(w => w * 5 <= maxDays); // тиждень кар'єри - п'ять днів
const cards = arg('cards', 'mixed');

const at = loadGame();
if (arg('guests') === 'off') at('getCareerGuest = () => null');
const think = Number(arg('think', 0));
if (think) for (const s of Object.values(at('BOT_SKILLS'))) { s.think = think; s.label += `, команда раз на ${think} с`; }

const playGame = at('playGame'), getRank = at('getRank');
const run = (skill, plan) => Array.from({ length: games }, (_, i) =>
  playGame({ mode, seed: `SIM${i}`, skill, plan, maxDays, cards, live: Number(arg('live', 0)) }));
const sorted = (rows, f) => rows.map(f).filter(v => v !== undefined).sort((a, b) => a - b);
const pct = (list, q) => list.length ? list[Math.min(list.length - 1, Math.floor(q * list.length))] : null;
const share = (rows, f) => Math.round(100 * rows.filter(f).length / rows.length);
const labels = at('({ skills: BOT_SKILLS, plans: BOT_PLANS, cards: BOT_CARDS })');
const tiers = at('ELEVATOR_BRANDS').map(b => b.id);
const ranks = at('RANKS')[mode].map(r => r.id);

const skills = arg('skill') ? [arg('skill')] : mode === 'hardcore' ? ['novice', 'average', 'skilled', 'master'] : ['novice', 'average', mode === 'career' ? 'skilled' : 'master'];
const plans = arg('plan') ? [arg('plan')] : mode === 'hardcore' ? ['none'] : ['none', 'cheap', 'panel', 'steady', 'rush', 'otis'];
const report = [];
for (const skill of skills) for (const plan of plans) {
  const rows = run(skill, plan), s = sorted(rows, r => r.score);
  const row = {
    'гравець': labels.skills[skill].label, ...(mode === 'hardcore' ? {} : { 'купівлі': labels.plans[plan].label }),
    'рахунок (медіана)': pct(s, 0.5), 'від-до (10-90%)': `${pct(s, 0.1)}-${pct(s, 0.9)}`,
    'перевезено': pct(sorted(rows, r => r.delivered), 0.5),
    ...(mode === 'hardcore' ? {} : { 'втрачено': pct(sorted(rows, r => r.lost), 0.5), 'зароблено ₴': pct(sorted(rows, r => r.earned), 0.5) })
  };
  const when = id => { const l = sorted(rows, r => r.bought[id]); return `${share(rows, r => id in r.bought)}%${l.length ? ` (${mode === 'career' ? `день ${pct(l, 0.5)}` : `${Math.round(pct(l, 0.5))} с`})` : ''}`; };
  if (mode === 'career') {
    row['останній день (медіана)'] = Math.min(maxDays, pct(sorted(rows, r => r.day), 0.5));
    row[`пройшли тиждень ${weeks.join('/')}, %`] = weeks.map(w => share(rows, r => r.day > w * 5)).join('/');
    row['на картки ₴'] = pct(sorted(rows, r => r.cardSpend), 0.5);
    row['лишилося ₴'] = pct(sorted(rows, r => r.coins), 0.5);
    const total = f => rows.reduce((sum, r) => sum + r[f], 0);
    row['рідкісних довезено'] = total('rareSeen') ? `${Math.round(100 * total('rareMet') / total('rareSeen'))}% із ${total('rareSeen')}` : '-';
    row['фото до кінця дня 1/3/5/10'] = [1, 3, 5, 10].map(d => pct(sorted(rows, r => r.photoDays.filter(at => at <= d).length), 0.5)).join('/');
  }
  if (mode === 'hardcore') {
    const held = sorted(rows, r => r.time), time = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    row['протримався (медіана)'] = time(pct(held, 0.5));
    row['від-до'] = `${time(pct(held, 0.1))}-${time(pct(held, 0.9))}`;
    row['найдовше'] = time(held.at(-1));
    row['перша скарга (медіана)'] = time(pct(sorted(rows, r => r.lostAt[0]), 0.5));
  } else {
    row['шахта 2'] = when('shaft2');
    row['ліфт у ній'] = when('lift2');
    row['шахта 3'] = when('shaft3');
    row['ліфт у третій'] = when('lift3');
    row['Сяйво Люкс'] = when('kone');
  }
  row[`ранги ${ranks.join('/')}, %`] = ranks.map(id => share(rows, r => getRank(mode, r.score).id === id)).join('/');
  report.push(row);
}
if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 1));
else {
  console.log(`${mode === 'career' ? `Кар'єра (до дня ${maxDays}, картки: ${labels.cards[cards].label})` : mode === 'hardcore' ? 'Хардкор' : 'Спринт'}: ${games} ігор на рядок, ліфти: ${tiers.join(', ')}\n`);
  const keys = Object.keys(report[0]);
  console.log(`| ${keys.join(' | ')} |\n| ${keys.map(() => '---').join(' | ')} |`);
  for (const r of report) console.log(`| ${keys.map(k => r[k]).join(' | ')} |`);
}
