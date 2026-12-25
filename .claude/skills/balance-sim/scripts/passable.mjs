#!/usr/bin/env node
// Чи можна пройти зміну без жодної втрати: шукає таку гру на кожному коді зміни.
//   node .claude/skills/balance-sim/scripts/passable.mjs                                   спринт, миттєві команди
//   node .claude/skills/balance-sim/scripts/passable.mjs --gap 1                           людський темп: одна команда на секунду
//   node .claude/skills/balance-sim/scripts/passable.mjs --mode hardcore --gap 1           хардкор
//   node .claude/skills/balance-sim/scripts/passable.mjs --mode career --days 8            кар'єра з нуля, дні 1-8 поспіль
//   node .claude/skills/balance-sim/scripts/passable.mjs --mode career --from 20 --days 1 --park kone,kone,kone --upgrades 3
//   параметри: --games 200  --tries 60  --plans steady,cheap,otis (none - без покупок)  --park a,b,c («-» - зачинена шахта)
// Втратою вважаємо і пасажира, який не дочекався, і того, хто не прийшов, бо на поверсі вже шестеро. У хардкорі - лише першого: він забирає серце.
// Знайдена гра доводить, що зміна прохідна. Не знайдена - ще не доказ неможливості: збільште --tries.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const self = fileURLToPath(import.meta.url), here = path.dirname(self), root = path.resolve(here, '../../../..');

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
  const hard = results.filter(r => r.lost.length).sort((a, b) => b.lost.length - a.lost.length);
  const what = mode === 'career' ? `Кар'єра, дні ${job.fromDay}-${job.fromDay + job.days - 1}` : mode === 'hardcore' ? 'Хардкор' : 'Спринт';
  console.log(`${what}, ${job.gap ? `пауза між командами ${job.gap} с` : 'миттєві команди'}: без жодної втрати ${games - hard.length} з ${games}`);
  if (mode === 'hardcore') console.log(`Дійти до кінця, втративши не більше двох сердець: ${results.filter(r => r.lost.length <= 2).length} з ${games}`);
  if (hard.length) console.log(`Втрат у найкращій знайденій грі: у середньому ${(hard.reduce((s, r) => s + r.lost.length, 0) / games).toFixed(2)}, найбільше ${hard[0].lost.length}`);
  for (const r of hard.slice(0, 10)) console.log(`  ${r.seed}: на ${r.lost.join(', ')} с`);
} else {
  const noop = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop, construct: () => noop, set: () => true });
  const context = vm.createContext({
    console, Math, performance, setTimeout: () => 0, clearTimeout: () => 0, requestAnimationFrame: () => 0,
    document: noop, window: noop, navigator: noop, history: noop,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sfx: noop, botHooks: { lost() {}, turnedAway() {} }
  });
  const load = file => vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  for (const f of ['config', 'timeline', 'save', 'state', 'cards', 'engine']) load(path.join(root, 'js', `${f}.js`));
  vm.runInContext(`
    getCabCenter = () => ({ x: 0, y: 0 }); floorToY = () => 0;
    updateHUD = showToast = announceRareGuest = updateInfoStrip = launchFlyingCoins = spawnSparks = spawnSmoke = addPopup = saveCareerProgress = meetResident = countShiftEnd = () => {};
    { const lost = handleLostPassenger; handleLostPassenger = (...args) => { botHooks.lost(); lost(...args); }; }
    { const spawn = spawnPassenger; spawnPassenger = spec => { if (state.waitingByFloor[spec.fromFloor].length >= 6) botHooks.turnedAway(); spawn(spec); }; }
  `, context);
  load(path.join(here, 'bot.js')); load(path.join(here, 'search.js'));
  const { job, games, first, threads } = workerData;
  for (let i = first; i < games; i += threads) {
    context.job = { ...job, seed: `SIM${i}` };
    parentPort.postMessage({ seed: `SIM${i}`, lost: Array.from(vm.runInContext('searchBestGame(job)', context)) });
  }
}
