#!/usr/bin/env node
// Оновлює версію гри в js/config.js та позначки ?v= в index.html. Картинки мають свою позначку - відбиток їхнього вмісту
//   node .claude/skills/release/scripts/bump.mjs 6.2.0
//   node .claude/skills/release/scripts/bump.mjs --look    лише відбиток картинок, версія та сама
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const next = process.argv[2];
const fail = msg => { console.error(msg); process.exit(1); };
const lookOnly = next === '--look';
if (!lookOnly && !/^\d+\.\d+\.\d+$/.test(next || '')) fail('Вкажи версію у форматі 6.2.0');
if (!lookOnly && !fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8').includes(`## ${next}`)) fail(`Спершу додай розділ "## ${next}" у CHANGELOG.md`);

function replaceIn(file, pattern, value) {
  const full = path.join(root, file);
  const text = fs.readFileSync(full, 'utf8');
  const count = (text.match(pattern) || []).length;
  if (!count) fail(`${file}: не знайдено, що оновлювати`);
  fs.writeFileSync(full, text.replace(pattern, value));
  console.log(`${file}: оновлено ${count}`);
}
function getLookHash() {
  const dir = path.join(root, 'img/look'), hash = crypto.createHash('sha1');
  const files = fs.readdirSync(dir, { recursive: true }).map(f => String(f).split(path.sep).join('/')).filter(f => f.endsWith('.webp')).sort();
  for (const f of files) hash.update(f).update(fs.readFileSync(path.join(dir, f)));
  return hash.digest('hex').slice(0, 8);
}
const look = getLookHash();
replaceIn('js/config.js', /LOOK_VERSION = '[^']+'/g, `LOOK_VERSION = '${look}'`);
replaceIn('index.html', /\.webp\?v=[\w.]+/g, `.webp?v=${look}`);
if (lookOnly) { console.log(`Відбиток картинок ${look}`); process.exit(0); }
replaceIn('js/config.js', /GAME_VERSION = '[^']+'/g, `GAME_VERSION = '${next}'`);
replaceIn('index.html', /\?v=\d+\.\d+\.\d+/g, `?v=${next}`);
console.log(`Версія ${next}`);
