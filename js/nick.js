// =========================================================================
// 4b. NICKNAMES: ONE NAME, ONE PLAYER
// =========================================================================
// Нікнейм належить тому, хто вписав його першим. Щоб двоє не взяли однаковий водночас, гра займає його записом у гілці
// спринту: id такого запису рахується із самого нікнейма, а змінити наявний запис правила бази не дають. Рахунку в ньому
// немає, тому таблиці його пропускають (isBoardId). У полі bestLift - випадкова мітка телефона: за нею гра впізнає,
// що нікнейм зайняв цей самий гравець. Пробна версія й автоматичні перевірки займають нікнейми окремо, з літерою T.
// Нікнейм без відповіді бази гра приймає, а зайняти пробує потім (docs/firebase.md)
const NICK_MARK = (window.location.href.startsWith(PUBLIC_URL) && !navigator.webdriver ? 'N' : 'T') + SEASON_MARK;
const NICK_WAIT_MS = 4000; // довше перший екран на базу не чекає

// Для порівняння: великі й малі літери, зайві пробіли й невидимі знаки не відрізняють один нікнейм від іншого
function getNickKey(nick) { return nick.normalize('NFC').toLowerCase().replace(/\p{Cf}/gu, '').replace(/\s+/g, ' ').trim(); }

// 17 знаків id із нікнейма. Не міняй: з іншою формулою гра не знайде вже зайнятих
function hashNick(key) {
  const part = salt => {
    let a = 0xdeadbeef ^ salt, b = 0x41c6ce57 ^ salt;
    for (let i = 0; i < key.length; i++) {
      a = Math.imul(a ^ key.charCodeAt(i), 2654435761);
      b = Math.imul(b ^ key.charCodeAt(i), 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, '0');
  };
  return (part(1) + part(2)).slice(0, 17);
}

const NickService = {
  canSave: true, // чи працює пам'ять браузера
  checks: new Map(), // перевірки, що тривають: одну й ту саму двічі не починаємо
  book: null,
  // Що пам'ятає телефон: своя мітка, власні нікнейми (1 - зайнято в базі, 0 - ще ні), останній підтверджений
  // і той, який устиг зайняти хтось інший, доки не було зв'язку
  load() {
    if (this.book) return this.book;
    let saved = null;
    try { saved = JSON.parse(lsGet(LS_NICK_OWN, 'null')); } catch {}
    if (saved && typeof saved === 'object' && typeof saved.tag === 'string' && saved.mine && typeof saved.mine === 'object') {
      this.book = { tag: saved.tag, mine: saved.mine, back: String(saved.back || ''), lost: String(saved.lost || '') };
      this.save();
    } else {
      // Хто грав до 7.52.0, лишається зі своїм нікнеймом і з тими, під якими вже має результати
      this.book = { tag: Array.from({ length: 12 }, () => ID_CHARS[Math.floor(Math.random() * ID_CHARS.length)]).join(''), mine: {}, back: '', lost: '' };
      for (const nick of [playerNickname, ...LeaderboardService.getLocal().map(r => r.nickname)]) if (nick && !isReadyNickname(nick)) this.book.mine[getNickKey(nick)] = 0;
      if (hasNickname()) this.book.back = playerNickname;
      this.save();
    }
    return this.book;
  },
  save() {
    const text = JSON.stringify(this.book);
    lsSet(LS_NICK_OWN, text);
    this.canSave = lsGet(LS_NICK_OWN, '') === text;
  },
  has(key) { return Object.prototype.hasOwnProperty.call(this.load().mine, key); },
  isMine(nick) { return !LeaderboardService.isCloud || this.has(getNickKey(nick)); },
  getUrl(nick) { return `${LeaderboardService.baseUrl()}/scores/shift/${NICK_MARK}${hashNick(getNickKey(nick))}.json`; },
  // Хто зайняв нікнейм: 'mine', 'taken' або '', якщо ніхто
  async readHolder(nick) {
    const res = await fetchWithTimeout(this.getUrl(nick));
    if (!res.ok) throw new Error('nick');
    const rec = await res.json();
    if (!rec) return '';
    return rec.bestLift !== this.load().tag && getNickKey(String(rec.nickname)) === getNickKey(nick) ? 'taken' : 'mine';
  },
  async claim(nick) {
    const wasMine = this.isMine(nick);
    // До 7.52.0 нікнеймів не займали, тому дивимося ще й на гравців у самих таблицях. Свої результати не рахуються
    const [holder, ...boards] = await Promise.all([this.readHolder(nick), ...(wasMine ? [] : ['shift', 'hardcore', 'career']).map(mode => LeaderboardService.fetchCloud(mode, null))]);
    if (holder) return holder;
    if (boards.some(board => board && board.some(r => getNickKey(r.nickname) === getNickKey(nick)))) return 'taken';
    if (boards.includes(null)) return 'offline';
    if (!this.canSave) return 'mine'; // після оновлення сторінки телефон не впізнав би своєї мітки, тому не займаємо
    const res = await fetchWithTimeout(this.getUrl(nick), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: nick.slice(0, 16), mode: 'shift', seed: NICK_MARK[0], score: 0, bestLift: this.load().tag, delivered: 0, cleanTrips: 0, day: 1, ts: { '.sv': 'timestamp' } })
    });
    return res.ok ? 'mine' : (await this.readHolder(nick)) || 'offline'; // відмова означає, що хтось устиг раніше
  },
  // 'mine' - нікнейм твій, 'taken' - його має інший гравець, 'offline' - дізнатися поки не вдалося
  check(nick) {
    const key = getNickKey(nick), book = this.load();
    if (!LeaderboardService.isCloud || book.mine[key] === 1) return Promise.resolve('mine');
    if (!this.checks.has(key)) {
      this.checks.set(key, this.claim(nick).catch(() => 'offline').then(answer => {
        this.checks.delete(key);
        if (this.has(key) && answer === 'taken') answer = 'mine'; // двоє взяли однаковий ще до 7.52.0: не відбираємо
        if (answer === 'mine') { book.mine[key] = 1; this.save(); }
        return answer;
      }));
    }
    return this.checks.get(key);
  },
  // Чи вільний нинішній нікнейм. Доки це невідомо, гравець уже грає під ним. Якщо він чужий, повертаємо попередній,
  // а коли попереднього немає, меню питає інший
  async confirm() {
    const nick = playerNickname, book = this.load();
    if (!LeaderboardService.isCloud || !hasNickname()) return 'mine';
    const answer = await this.check(nick);
    if (playerNickname !== nick) return answer;
    if (answer === 'mine' && book.back !== nick) { book.back = nick; this.save(); }
    if (answer !== 'taken') return answer;
    book.lost = nick;
    this.save();
    if (book.back) {
      const field = document.getElementById('nicknameInput');
      if (document.activeElement !== field) { // поле, у якому саме пишуть, не чіпаємо
        field.value = book.back;
        field.parentElement.classList.add('nick-missing'); // червона рамка, доки поле не торкнуть
      }
      setNickname(book.back);
      showToast(`${getTakenText(nick)}. Лишаємо «${book.back}»`, 5000);
      if (state && state.isDemo) showMenuLed();
    } else if (state && state.isDemo) askNicknameAgain();
    else if (state && state.gameOver) showToast(`${getTakenText(nick)}. Інший впишеш у меню`, 5000);
    return answer;
  }
};
