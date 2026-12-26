#!/usr/bin/env node
// Чи можна пройти зміну без жодної втрати: шукає таку гру на кожному коді зміни.
//   node .claude/skills/balance-sim/scripts/passable.mjs                                   спринт, миттєві команди
//   node .claude/skills/balance-sim/scripts/passable.mjs --gap 1                           людський темп: одна команда на секунду
//   node .claude/skills/balance-sim/scripts/passable.mjs --mode hardcore                   хардкор: скільки протримається той, хто знає все наперед
//   node .claude/skills/balance-sim/scripts/passable.mjs --mode career --days 8            кар'єра з нуля, дні 1-8 поспіль
//   node .claude/skills/balance-sim/scripts/passable.mjs --mode career --from 20 --days 1 --park kone,kone,kone --upgrades 3
//   параметри: --games 200  --tries 60  --plans steady,cheap,otis (none - без покупок)  --park a,b,c («-» - зачинена шахта)
// Втратою вважаємо і пасажира, який не дочекався, і того, хто не прийшов, бо на поверсі вже шестеро.
// Хардкор пройти не має ніхто, тому там скрипт шукає найдовшу гру на кожному коді й показує, чи вона десь не стала вічною.
// Знайдена гра доводить, що зміна прохідна. Не знайдена - ще не доказ неможливості: збільште --tries.
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadGame } from './game.mjs';

const self = fileURLToPath(import.meta.url);

if (isMainThread) {
  const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? def : process.argv[i + 1]; };
  const mode = arg('mode', 'shift'), games = Number(arg('games', 200)), park = arg('park'), level = Number(arg('upgrades', 0));
  const job = {
    mode, gap: Number(arg('gap', 0)), tries: Number(arg('tries', 60)), fromDay: Number(arg('from', 1)), days: Number(arg('days', 1)),
    plans: arg('plans', park || mode === 'hardcore' ? 'none' : 'steady,cheap,otis').split(','),
    park: park ? park.split(',').map(id => id === '-' ? null : id) : null,
    upgrades: { doors: level, coffee: level, toolkit: level }
  };
  const threads = Math.max(1, Math.min(4, os.cpus().length)), results = [];
  await Promise.all(Array.from({ length: threads }, (_, first) => new Promise((resolve, reject) => {
    new Worker(self, { workerData: { job, games, first, threads } })
      .on('message', r => results.push(r)).on('error', reject).on('exit', code => code ? reject(new Error(`код ${code}`)) : resolve());
  })));
  const what = mode === 'career' ? `Кар'єра, дні ${job.fromDay}-${job.fromDay + job.days - 1}` : mode === 'hardcore' ? 'Хардкор' : 'Спринт';
  const pace = job.gap ? `пауза між командами ${job.gap} с` : 'миттєві команди';
  if (mode === 'hardcore') {
    const held = results.map(r => r.lost).sort((a, b) => a - b), time = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    console.log(`${what}, ${pace}: найдовша гра на одному коді ${time(held[0])}-${time(held.at(-1))}, медіана ${time(held[held.length >> 1])} (${games} кодів, спроб на код ${job.tries})`);
    process.exit();
  }
  const hard = results.filter(r => r.lost.length).sort((a, b) => b.lost.length - a.lost.length);
  console.log(`${what}, ${pace}: без жодної втрати ${games - hard.length} з ${games}`);
  if (hard.length) console.log(`Втрат у найкращій знайденій грі: у середньому ${(hard.reduce((s, r) => s + r.lost.length, 0) / games).toFixed(2)}, найбільше ${hard[0].lost.length}`);
  for (const r of hard.slice(0, 10)) console.log(`  ${r.seed}: на ${r.lost.join(', ')} с`);
} else {
  const searchBestGame = loadGame()('searchBestGame');
  const { job, games, first, threads } = workerData;
  for (let i = first; i < games; i += threads) {
    parentPort.postMessage({ seed: `SIM${i}`, lost: searchBestGame({ ...job, seed: `SIM${i}` }) });
  }
}
