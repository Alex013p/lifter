#!/usr/bin/env node
// Крива кар'єри: чи доходять новачок, середній і вправний гравець туди, куди треба, і чи прохідний останній тиждень.
// Запускай після будь-якої зміни, яка зачіпає кар'єру: нові мешканці, терпіння, ціни, ліфти, картки, події.
//   node .claude/skills/balance-sim/scripts/curve.mjs               близько 20 с
//   node .claude/skills/balance-sim/scripts/curve.mjs --games 100   чернетка: швидше, але похибка вдвічі більша
// Якщо хоч одне число поза межами, каже, який рядок CAREER_DAYS у js/config.js підправити, і завершується з кодом 1.
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadGame } from './game.mjs';

// Яка частка кар'єр проходить тиждень, %: [від, до]. Ціль плану кар'єри з запасом на похибку бота
const TARGET = {
  novice:  { 1: [80, 100], 2: [50, 95], 3: [10, 30], 5: [0, 3] },
  average: { 1: [95, 100], 2: [95, 100], 3: [85, 100], 5: [50, 75], 7: [12, 32], 10: [0, 3] },
  skilled: { 1: [98, 100], 2: [98, 100], 3: [98, 100], 5: [95, 100], 7: [85, 100], 10: [30, 50] }
};
const WEEKS = [1, 2, 3, 5, 7, 10], WEEK_DAYS = 5, LAST_WEEK = [46, 47, 48, 49, 50];
const CLEAN_CODES = 12, CLEAN_TRIES = 300, CLEAN_SHARE = 0.9; // кодів на кожен день, спроб на код, яка частка має бути чистою
// Що саме в CAREER_DAYS відповідає за тиждень. Більше число - легше
const KNOB = week => week <= 3 ? `interval у рядку «day: ${week < 2 ? 1 : 11}»` : `patience у рядку «day: ${week <= 5 ? 21 : week <= 7 ? 36 : 50}»`;

if (isMainThread) {
  const i = process.argv.indexOf('--games'), games = i < 0 ? 300 : Number(process.argv[i + 1]);
  const jobs = [
    ...LAST_WEEK.flatMap(day => Array.from({ length: CLEAN_CODES }, (_, n) => ({ day, seed: `SIM${n}` }))),
    ...Object.keys(TARGET).flatMap(skill => Array.from({ length: games }, (_, n) => ({ skill, seed: `SIM${n}` })))
  ];
  const threads = Math.max(1, Math.min(4, os.cpus().length)), results = [];
  await Promise.all(Array.from({ length: threads }, (_, first) => new Promise((resolve, reject) => {
    new Worker(fileURLToPath(import.meta.url), { workerData: jobs.filter((_, n) => n % threads === first) })
      .on('message', r => results.push(r)).on('error', reject).on('exit', code => code ? reject(new Error(`код ${code}`)) : resolve());
  })));

  const median = list => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const problems = [];
  console.log(`Яка частка кар'єр пройшла тиждень, % (${games} ігор на гравця, у дужках - скільки має бути)\n`);
  console.log(`| гравець | ${WEEKS.map(w => `тиждень ${w}`).join(' | ')} | останній день (медіана) | рахунок (медіана) |\n|${' --- |'.repeat(WEEKS.length + 3)}`);
  for (const skill of Object.keys(TARGET)) {
    const rows = results.filter(r => r.skill === skill);
    const cells = WEEKS.map(week => {
      const passed = Math.round(100 * rows.filter(r => r.day > week * WEEK_DAYS).length / rows.length), range = TARGET[skill][week];
      if (!range) return passed;
      const [min, max] = range;
      if (passed < min) problems.push({ week, text: `${rows[0].label}, тиждень ${week}: ${passed}% замість ${min}-${max}%, заважко. Збільш ${KNOB(week)}` });
      if (passed > max) problems.push({ week, text: `${rows[0].label}, тиждень ${week}: ${passed}% замість ${min}-${max}%, залегко. Зменш ${KNOB(week)}` });
      return `${passed} (${min}-${max})`;
    });
    console.log(`| ${[rows[0].label, ...cells, Math.min(median(rows.map(r => r.day)), LAST_WEEK.at(-1)), median(rows.map(r => r.score))].join(' | ')} |`);
  }

  const last = results.filter(r => r.lost), clean = last.filter(r => !r.lost.length).length;
  console.log(`\nДні ${LAST_WEEK[0]}-${LAST_WEEK.at(-1)}, три «Сяйво Люкс» з усіма апгрейдами, одна команда на секунду: гру без жодної втрати знайдено на ${clean} кодах із ${last.length}`);
  if (clean < last.length * CLEAN_SHARE) problems.push({ week: 10, text: `Останній тиждень: чистих ігор ${clean} із ${last.length}, замало. Там є моменти, які не пройде ніхто. Збільш ${KNOB(10)}` });

  problems.sort((a, b) => a.week - b.week); // пізні тижні залежать від ранніх
  console.log(problems.length ? `\n✗ Поза межами:\n${problems.map(p => `  ${p.text}`).join('\n')}\nПочинай згори: пізніші тижні залежать від раніших. Крок для patience: 0.01 у рядку «day: 50», 0.03 в інших. Для interval - 0.1` : '\n✓ Крива в межах');
  process.exitCode = problems.length ? 1 : 0;
} else {
  const at = loadGame(), playGame = at('playGame'), searchBestGame = at('searchBestGame'), skills = at('BOT_SKILLS');
  for (const { skill, day, seed } of workerData) {
    if (day) {
      const lost = searchBestGame({ mode: 'career', seed, fromDay: day, days: 1, gap: 1, tries: CLEAN_TRIES, plans: ['none'], park: ['kone', 'kone', 'kone'], upgrades: { doors: 3, coffee: 3, toolkit: 3 } });
      parentPort.postMessage({ lost });
    } else {
      const r = playGame({ mode: 'career', seed, skill, plan: 'cheap', maxDays: LAST_WEEK.at(-1) });
      parentPort.postMessage({ skill, label: skills[skill].label, day: r.day, score: r.score });
    }
  }
}
