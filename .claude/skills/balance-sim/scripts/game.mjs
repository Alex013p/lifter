// Справжній код гри без сторінки й бот поруч із ним. Спільний для sim.mjs, passable.mjs і curve.mjs.
// Файли складено в одну функцію, а не завантажено окремими скриптами: так бот грає в кілька разів швидше.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../../..');
const FILES = [
  ...['config', 'timeline', 'save', 'album', 'career', 'state', 'cards', 'hardcore', 'engine'].map(f => path.join(root, 'js', `${f}.js`)),
  path.join(here, 'bot.js'), path.join(here, 'search.js')
];

// Заглушка для елементів сторінки: приймає будь-які звернення й нічого не робить
const noop = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop, construct: () => noop, set: () => true });

// Малювання та інтерфейс боту не потрібні
const STUBS = `
  getCabCenter = () => ({ x: 0, y: 0 }); floorToY = () => 0;
  updateHUD = showToast = updateInfoStrip = updateEffects = launchFlyingCoins = spawnSparks = spawnSmoke = addPopup = flashLoss = saveCareerProgress = loadRareLook = countShiftEnd = showCardPicker = showEvening = hideCardPicker = () => {};
  recordCareerDay = recordCareerWeek = () => {}; // трудову книжку бот не веде
  endGame = () => { state.gameOver = true; };
  meetResident = p => botHooks.met(p);
  announceRareGuest = () => botHooks.guest();
  { const lost = handleLostPassenger; handleLostPassenger = (...args) => { botHooks.lost(); lost(...args); }; }
  { const spawn = spawnPassenger; spawnPassenger = spec => { if (state.waitingByFloor[spec.fromFloor].length >= 6) botHooks.turnedAway(); spawn(spec); }; }
`;

// Повертає функцію, яка виконує рядок коду серед змінних гри: at('state.score'), at('playGame')(job).
// Хуки бот переставляє сам: lost - пасажир пішов, turnedAway - на поверсі вже шестеро, met - когось довезено, guest - приїхав рідкісний сусід
export function loadGame() {
  const page = {
    document: noop, window: noop, navigator: noop, history: noop, sfx: noop,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    setTimeout: () => 0, clearTimeout: () => 0, requestAnimationFrame: () => 0,
    botHooks: { lost() {}, turnedAway() {}, met() {}, guest() {} }
  };
  const code = FILES.map(f => fs.readFileSync(f, 'utf8')).join('\n;\n');
  return new Function(...Object.keys(page), `${code}\n;${STUBS}\nreturn code => eval(code);`)(...Object.values(page));
}
