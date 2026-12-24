#!/usr/bin/env node
// Оновлює версію гри в js/config.js та позначки ?v= в index.html
//   node .claude/skills/release/scripts/bump.mjs 6.2.0
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const next = process.argv[2];
const fail = msg => { console.error(msg); process.exit(1); };
if (!/^\d+\.\d+\.\d+$/.test(next || '')) fail('Вкажи версію у форматі 6.2.0');
if (!fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8').includes(`## ${next}`)) fail(`Спершу додай розділ "## ${next}" у CHANGELOG.md`);

function replaceIn(file, pattern, value) {
  const full = path.join(root, file);
  const text = fs.readFileSync(full, 'utf8');
  const count = (text.match(pattern) || []).length;
  if (!count) fail(`${file}: не знайдено, що оновлювати`);
  fs.writeFileSync(full, text.replace(pattern, value));
  console.log(`${file}: оновлено ${count}`);
}
replaceIn('js/config.js', /GAME_VERSION = '[^']+'/g, `GAME_VERSION = '${next}'`);
replaceIn('index.html', /\?v=\d+\.\d+\.\d+/g, `?v=${next}`);
console.log(`Версія ${next}`);
