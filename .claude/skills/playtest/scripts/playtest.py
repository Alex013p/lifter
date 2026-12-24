#!/usr/bin/env python3
"""Автоматична перевірка гри в браузері на розмірі телефона.

Запуск з кореня репозиторію:
    python3 .claude/skills/playtest/scripts/playtest.py [--shots ТЕКА]

Код виходу 0 - усі перевірки пройдено, 1 - є помилки.
Tailwind і шрифти в пісочниці недоступні з мережі, тому скрипт бере їх з npm у .cache/.
"""
import argparse, functools, hashlib, http.server, json, os, re, subprocess, sys, threading
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
CACHE = ROOT / '.cache'
FONTS = {'unbounded': (600, 700, 800), 'manrope': (500, 600, 700, 800), 'jetbrains-mono': (600, 700, 800)}
PHONE = {'width': 390, 'height': 844}
SMALL = {'width': 360, 'height': 640}


def build_styles():
    """Збирає ті самі стилі, що Tailwind робить у браузері. Повертає CSS або ''."""
    files = [ROOT / 'index.html', *sorted((ROOT / 'js').glob('*.js'))]
    key = hashlib.sha1(b''.join(f.read_bytes() for f in files)).hexdigest()[:12]
    out = CACHE / f'tailwind-{key}.css'
    if out.exists():
        return out.read_text()
    CACHE.mkdir(exist_ok=True)
    try:
        if not (CACHE / 'node_modules/.bin/tailwindcss').exists():
            pkgs = ['tailwindcss@3.4.17'] + [f'@fontsource/{f}' for f in FONTS]
            subprocess.run(['npm', 'install', '--no-save', '--silent', '--prefix', str(CACHE), *pkgs],
                           check=True, timeout=180, capture_output=True)
        subprocess.run([str(CACHE / 'node_modules/.bin/tailwindcss'), '--content',
                        ','.join(str(f) for f in files), '-o', str(out), '--minify'],
                       check=True, timeout=120, capture_output=True)
        return out.read_text()
    except Exception as e:  # без стилів логіку все одно можна перевірити
        print(f'! Стилі не зібрано ({type(e).__name__}): знімки екрана будуть без оформлення')
        return ''


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


def serve():
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return f'http://127.0.0.1:{srv.server_address[1]}/index.html'


class Suite:
    def __init__(self): self.rows = []

    def check(self, name, ok, info=''):
        self.rows.append((name, bool(ok)))
        print(('✓ ' if ok else '✗ ') + name + (f'  [{info}]' if info and not ok else ''))


# Керована гра: цикл анімації зупинено, час рухає тест
MANUAL_CLOCK = "window.requestAnimationFrame = cb => { window.__frame = cb; return 1; };"
RUN = """({seconds, fps, active}) => {
  const log = [], events = [], seen = new Set();
  let ev = null, frame = 0;
  for (let t = 0; t < seconds && !state.gameOver; t += 1 / fps, frame++) {
    if (active && frame % Math.round(fps * 1.1) === 0) {
      for (const s of state.shafts) {
        while (s.state === 'broken') repairShaftClick(s.index);
        if (!s.locked && !s.blackoutPaused) dispatchShaftToFloor(s.index, 1 + ((frame * 7 + s.index * 3) % NUM_FLOORS));
      }
    }
    // Черга на поверсі обмежена шістьма: звільняємо її, щоб бачити весь потік
    for (const q of state.waitingByFloor) for (const p of q) {
      if (!seen.has(p.id)) { seen.add(p.id); log.push(`${p.arch}:${p.fromFloor}>${p.toFloor}`); }
    }
    for (const q of state.waitingByFloor) if (q.length > 3) q.splice(0, 2);
    updateGame(1 / fps);
    if (state.activeEvent && state.activeEvent.startsAt !== ev) { ev = state.activeEvent.startsAt; events.push(`${state.activeEvent.id}@${ev.toFixed(1)}`); }
  }
  return { log, events };
}"""

# Показники й кнопки не виходять за екран і не перекривають одне одного навіть із великими числами
COVERED = """(mode) => {
  state.coins = 12400; state.score = 12400; state.combo = 5; state.comboTimer = 6; updateHUD(true);
  startOsbbEvent({ ...OSBB_EVENTS[2], startsAt: state.timeElapsed, endsAt: state.timeElapsed + 15 });
  const ids = ['hudCashPill', 'hudScorePill', 'hudTimePill', 'btnShop', 'btnHelp', 'btnMute', 'btnPause', 'infoStripTitle', 'infoStripRight'];
  if (mode === 'Career') ids.push('hudHeartsPill');
  const box = ids.map(id => [id, document.getElementById(id).getBoundingClientRect()]);
  const bad = [];
  box.forEach(([id, r], i) => {
    if (!r.width || r.left < 0 || r.right > innerWidth + 0.5) bad.push(`${mode}: ${id} поза екраном`);
    for (const [id2, q] of box.slice(i + 1))
      if (r.left < q.right - 0.5 && q.left < r.right - 0.5 && r.top < q.bottom - 0.5 && q.top < r.bottom - 0.5) bad.push(`${mode}: ${id} і ${id2}`);
  });
  return bad;
}"""


def launch(p):
    """У хмарі браузер уже встановлено, але його версія може не збігатися з версією Playwright."""
    try:
        return p.chromium.launch()
    except Exception:
        ready = Path('/opt/pw-browsers/chromium')
        if not ready.exists(): raise
        return p.chromium.launch(executable_path=str(ready))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shots', help='тека для знімків екрана')
    args = ap.parse_args()
    from playwright.sync_api import sync_playwright

    css, url, t = build_styles(), serve(), Suite()
    origin = url.rsplit('/', 1)[0]
    font_css = ''.join(f"@import url('{origin}/.cache/node_modules/@fontsource/{f}/{w}.css');\n" for f, ws in FONTS.items() for w in ws)
    shots = Path(args.shots) if args.shots else None
    if shots: shots.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = launch(p)

        def new_page(viewport=PHONE, manual=True, ctx=None):
            ctx = ctx or browser.new_context(viewport=viewport, device_scale_factor=2, is_mobile=True, has_touch=True, locale='uk-UA')
            page = ctx.new_page()
            page.errors = []
            page.on('pageerror', lambda e: page.errors.append(str(e)))
            page.route('https://cdn.tailwindcss.com/**', lambda r: r.fulfill(
                content_type='text/javascript', body=f"document.head.insertAdjacentHTML('beforeend', '<style>' + {json.dumps(css)} + '</style>')"))
            page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(content_type='text/css', body=font_css if css else ''))
            if manual: page.add_init_script(MANUAL_CLOCK)
            return page

        def open_game(page, hash_=''):
            page.goto('about:blank')
            page.goto(url + hash_, wait_until='load')
            page.evaluate("lsSet(LS_TUT, '1')")

        # --- Запуск
        page = new_page()
        page.goto(url, wait_until='load')
        t.check('Гра відкривається без помилок', not page.errors and page.is_visible('#startModal'), '; '.join(page.errors))
        version = page.evaluate('GAME_VERSION')
        tags = re.findall(r'(?:src|href)="(?:js|css)/[^"]+\?v=([^"]+)"', (ROOT / 'index.html').read_text())
        t.check('Версія файлів збігається з GAME_VERSION', tags and set(tags) == {version}, f'{version} / {set(tags)}')
        page.click('#btnStartShift')
        for _ in range(4): page.click('#btnTutNext')
        t.check('Навчання проходиться і гра стартує', page.evaluate('!tutActive && !state.paused && !state.isDemo'))

        # --- Дотики: шахта 1, поверх 5
        box = page.evaluate("""() => { const r = canvas.getBoundingClientRect(), c = getCabCenter(0, 5); return [r.left + c.x, r.top + c.y]; }""")
        page.evaluate('() => { state.breakdownRngs = state.breakdownRngs.map(() => () => 1); }')  # без випадкових поломок
        page.touchscreen.tap(*box)
        page.evaluate('() => { for (let i = 0; i < 300; i++) updateGame(1 / 60); }')
        t.check('Дотик до шахти відправляє саме цей ліфт', page.evaluate('state.shafts[0].y === 5 && state.shafts[1].y === 1'))

        # --- Збереження кар'єри
        page = new_page(); open_game(page)
        page.click('#btnStartCareer')
        page.evaluate('() => { state.day = 6; state.timeElapsed = 5 * CAREER_DAY_DURATION; state.coins = 2222; state.score = 5000; commitCareerCheckpoint(); saveCareerProgress(); }')
        page.reload(wait_until='load')
        t.check('Після перезавантаження власна кар’єра не вважається викликом', not page.is_visible('#seedChallengeBanner'))
        t.check('Кнопка показує продовження кар’єри', 'ДЕНЬ 6' in page.inner_text('#careerCardTitle'))
        page.click('#btnStartCareer')
        t.check('Кар’єра продовжується з того самого дня', page.evaluate('state.day === 6 && state.coins === 2222 && state.score === 5000'))

        save_before = page.evaluate('localStorage.getItem(LS_CAREER_SAVE)')
        open_game(page, '#shift=ABCD&beat=Олег:900')
        page.click('#btnStartCareer')
        t.check('Код спринту в адресі не чіпає кар’єру', page.evaluate('state.day === 6 && state.careerSlot === "main"'))
        open_game(page, '#career=WXYZ&beat=Олег:900')
        t.check('Картка попереджає, що виклик іде окремо', 'день 6' in page.inner_text('#careerCardDesc'), page.inner_text('#careerCardDesc'))
        page.click('#btnStartCareer')
        page.evaluate('() => { state.day = 3; state.timeElapsed = 2 * CAREER_DAY_DURATION; commitCareerCheckpoint(); saveCareerProgress(); }')
        t.check('Виклик друга не затирає власну кар’єру', page.evaluate('localStorage.getItem(LS_CAREER_SAVE)') == save_before)
        page.reload(wait_until='load')
        t.check('Виклик теж можна продовжити', 'ВИКЛИК (ДЕНЬ 3)' in page.inner_text('#careerCardTitle'), page.inner_text('#careerCardTitle'))
        page.click('#btnStartCareer')
        t.check('У продовженому виклику лишається суперник', page.evaluate('state.day === 3 && state.duel && state.duel.nick === "Олег"'))
        page.evaluate('() => { state.hearts = 1; handleLostPassenger(0, 0); }')
        page.click('#btnPlayNewSeed')
        t.check('«Нова зміна» після виклику повертає до власної кар’єри', page.evaluate('state.day === 6 && state.careerSlot === "main"'))

        # --- Лазівка: вихід у меню посеред дня не зберігає заробіток цього дня
        page = new_page(); open_game(page)
        page.click('#btnStartCareer')
        page.evaluate("""() => { state.day = 4; state.timeElapsed = 3 * CAREER_DAY_DURATION; state.coins = 300; state.score = 1000;
          commitCareerCheckpoint(); saveCareerProgress(); }""")
        page.evaluate("() => { state.coins += 500; state.score += 900; state.delivered += 7; state.hearts -= 1; buyUpgrade('coffee'); }")
        page.evaluate('returnToMenu()')
        page.click('#btnStartCareer')
        t.check('Вихід у меню посеред дня не зберігає гроші й рахунок цього дня',
                page.evaluate('state.day === 4 && state.coins === 300 && state.score === 1000 && state.upgrades.coffee === 0'),
                page.evaluate('JSON.stringify([state.day, state.coins, state.score, state.upgrades.coffee])'))
        page.evaluate("() => { state.coins += 500; state.score += 900; unlockShaft3(); }")
        page.reload(wait_until='load')
        page.click('#btnStartCareer')
        t.check('Покупка й перезавантаження посеред дня теж не зберігають заробіток',
                page.evaluate('state.coins === 300 && state.score === 1000 && state.shafts[2].locked'))
        page.evaluate("() => { state.breakdownRngs = state.breakdownRngs.map(() => () => 1); state.coins = 2000; buyUpgrade('coffee'); window.__coins = state.coins; state.timeElapsed = state.day * CAREER_DAY_DURATION - 0.01; state.timeLeft = 0.01; updateGame(0.02); }")
        t.check('Кінець дня зберігає прогрес: наступний день, гроші, бали й покупки',
                page.evaluate('(() => { const s = loadCareerSave("main"); return s.day === 5 && s.coins === window.__coins && s.score === 1250 && s.upgrades.coffee === 1; })()'),
                page.evaluate('JSON.stringify(loadCareerSave("main"))'))

        # --- Почати спочатку й завершена власна кар'єра
        page = new_page(); open_game(page); page.click('#btnStartCareer')
        page.evaluate('() => { state.day = 6; state.timeElapsed = 5 * CAREER_DAY_DURATION; commitCareerCheckpoint(); saveCareerProgress(); }')
        saved_day = 'JSON.parse(localStorage.getItem(LS_CAREER_SAVE)).day'
        page.click('#btnPause'); page.dblclick('#btnRestartFromPause')
        t.check('«Почати спочатку» в кар’єрі перепитує, подвійний дотик не стирає прогрес', page.evaluate(f'{saved_day} === 6 && state.day === 6'))
        page.click('#btnResume'); page.click('#btnPause')
        t.check('Після повернення в гру запитання скидається', page.inner_text('#btnRestartFromPause') == '↺ Почати спочатку')
        page.click('#btnRestartFromPause'); page.wait_for_timeout(600); page.click('#btnRestartFromPause')
        t.check('Друге натискання починає кар’єру з дня 1', page.evaluate(f'{saved_day} === 1 && state.day === 1 && !state.paused'))
        page.click('#btnPause'); page.click('#btnMenuFromPause')
        page.click('#btnStartShift'); page.click('#btnPause'); page.click('#btnMenuFromPause')  # між іграми був спринт
        page.click('#btnStartCareer'); page.evaluate('() => { state.hearts = 1; handleLostPassenger(0, 0); }')
        page.reload(wait_until='load')
        t.check('Завершена власна кар’єра після перезавантаження не вважається викликом', not page.is_visible('#seedChallengeBanner'))

        # --- Чесність дуелей
        for mode, seconds in (('shift', 179), ('career', 300)):
            runs = []
            for fps, active in ((60, False), (60, True), (30, True), (120, False)):
                page = new_page(); open_game(page, f'#{mode}=DUEL')
                page.click('#btnStartShift' if mode == 'shift' else '#btnStartCareer')
                if mode == 'career': page.evaluate('() => { state.hearts = state.maxHearts = 9999; }')
                runs.append(page.evaluate(RUN, {'seconds': seconds, 'fps': fps, 'active': active}))
                page.context.close()
            same = all(r == runs[0] for r in runs)
            t.check(f'Однаковий код - однакові пасажири й події ({mode}, {len(runs[0]["log"])} пасажирів)', same,
                    str([(len(r['log']), r['events']) for r in runs]))

        # --- Посилання
        page = new_page(); open_game(page, '#shift=ABCD&beat=100%:500')
        t.check('Пошкоджене посилання не ламає запуск', not page.errors and page.is_visible('#seedChallengeBanner'), '; '.join(page.errors))

        # --- Магазин
        page = new_page(); open_game(page); page.click('#btnStartShift')
        page.evaluate('() => { state.coins = 1000; }')
        page.click('#btnShop'); page.click('#btnBannerUnlock3')
        page.click('[data-buy-lift="otis"]')
        page.click('#shopTabUpgrades'); page.click('[data-buy-upg="doors"]')
        t.check('Магазин: шахта, ліфт і апгрейд списують правильну суму',
                page.evaluate('state.coins === 1000 - 200 - 420 - 90 && state.shafts[0].brandId === "otis" && !state.shafts[2].locked && state.upgrades.doors === 1'),
                str(page.evaluate('state.coins')))
        page.click('#btnCloseShop')
        t.check('Після магазину гра йде далі', page.evaluate('!state.paused'))

        # --- Кінець зміни
        page.evaluate('() => { playerNickname = "Тест"; state.score = 1234; state.timeElapsed = SHIFT_DURATION - 0.01; updateGame(0.05); }')
        t.check('Зміна завершується звітом', page.is_visible('#gameOverModal'))
        page.wait_for_function('LeaderboardService.getLocal().some(r => r.nickname === "Тест" && r.score === 1234)', timeout=3000)
        t.check('Результат потрапляє в таблицю лідерів', True)
        t.check('Звіт показує, скільки забракло до наступного рангу',
                page.inner_text('#endRankText') == 'До рангу B забракло 566 очок', page.inner_text('#endRankText'))
        page.evaluate('() => { window.__copied = ""; delete Navigator.prototype.share; copyTextToClipboard = text => { window.__copied = text; }; }')
        page.click('#btnShareChallenge')
        text = page.evaluate('window.__copied')
        t.check('Текст виклику містить код зміни й рахунок', '#shift=' in text and 'beat=' in text and '1234' in text, text)
        t.check('У тексті виклику немає довгого тире', '—' not in text)
        t.check('Жодної помилки в консолі за сесію', not page.errors, '; '.join(page.errors))

        # --- Звіт: ранг, рекорд, втрачені пасажири, вікно «Поділитися»
        page = new_page(); open_game(page)
        wrong = page.evaluate("""() => Object.keys(RANKS).flatMap(mode => RANKS[mode].slice(0, -1).flatMap((r, i) => {
          const below = RANKS[mode][i + 1], next = getNextRank(mode, r.from - 1);
          return getRank(mode, r.from) === r && getRank(mode, r.from - 1) === below && next === r && getNextRank(mode, r.from) === (RANKS[mode][i - 1] || null) ? [] : [`${mode} ${r.id}`];
        }))""")
        t.check('Ранг змінюється рівно на порозі', not wrong, ', '.join(wrong))
        report = """([mode, seed, score, lost]) => {
          startGame(mode, { seed }); playerNickname = 'Ілля'; state.score = score + (mode === 'shift' ? 50 * lost : 0);
          for (let i = 0; i < lost; i++) handleLostPassenger(0, 0);
          if (!state.gameOver) endGame();
          const text = id => { const el = document.getElementById(id); return el.classList.contains('hidden') ? '' : el.textContent; };
          return [text('endRankText'), text('endBestText'), text('endNewRecord') ? 'рекорд' : '', text('endLost')].join(' | ');
        }"""
        # «Ілля» - ще й вигаданий гравець із рахунком 4280: чужий результат не має стати рекордом тезки
        for name, args, want in (
            ('перша гра', ['shift', 'AAAA', 3000, 2], 'До рангу A забракло 500 очок |  | рекорд | 2'),
            ('гірше за рекорд', ['shift', 'BBBB', 1799, 0], 'До рангу B забракло 1 очка | До власного рекорду 3000 забракло 1201 очка |  | 0'),
            ('краще лише в цій зміні', ['shift', 'BBBB', 2000, 0], 'До рангу A забракло 1500 очок | До власного рекорду 3000 забракло 1000 очок |  | 0'),
            ('рекорд повторено', ['shift', 'CCCC', 3000, 0], 'До рангу A забракло 500 очок | Власний рекорд 3000 повторено |  | 0'),
            ('новий рекорд', ['shift', 'CCCC', 5500, 0], 'Найвищий ранг! | Попередній рекорд: 3000 | рекорд | 0'),
            ('кар’єра рахує рекорд окремо', ['career', 'AAAA', 0, 5], 'До рангу B забракло 3500 очок |  |  | 5')):
            page.evaluate('() => { LeaderboardService.isRealistic = () => true; }')
            got = page.evaluate(report, args)
            t.check(f'Звіт: {name}', got == want, got)
        shared = page.evaluate("""async () => {
          const out = [];
          copyTextToClipboard = () => out.push('копія');
          const fail = name => () => { out.push('вікно'); return Promise.reject(new DOMException('', name)); };
          for (const share of [data => { out.push(data.text.includes('beat=') ? 'вікно' : 'без посилання'); return Promise.resolve(); }, fail('AbortError'), fail('NotAllowedError'), () => { throw new Error(); }, undefined]) {
            Object.defineProperty(navigator, 'share', { value: share, configurable: true });
            document.getElementById('btnShareChallenge').click();
            await new Promise(r => setTimeout(r)); out.push('/');
          }
          return out.join(' ');
        }""")
        t.check('Виклик відкриває «Поділитися», а копіює лише без нього', shared == 'вікно / вікно / вікно копія / копія / копія /', shared)

        page.click('#btnEndLb')
        on_top = """id => { const m = document.getElementById(id), r = m.firstElementChild.getBoundingClientRect();
          return m.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }"""
        t.check('Таблиця лідерів зі звіту відкривається поверх нього', page.evaluate(on_top, 'leaderboardModal'))
        page.evaluate('closeLeaderboard()')
        t.check('Після таблиці лідерів знову видно звіт', page.evaluate(on_top, 'gameOverModal'))
        page.evaluate('() => { startGame("shift"); lsSet(LS_LB, "[null]"); LeaderboardService.submit = async () => false; endGame(); }')
        t.check('Пошкоджена таблиця в пам’яті не ховає звіт', page.is_visible('#gameOverModal'))

        page = new_page(); open_game(page); page.click('#btnStartCareer')
        page.evaluate('() => { handleLostPassenger(0, 0); handleLostPassenger(0, 0); commitCareerCheckpoint(); saveCareerProgress(); }')
        page.reload(wait_until='load'); page.click('#btnStartCareer')
        t.check('Кар’єра пам’ятає втрачених після перезавантаження', page.evaluate('state.lost === 2'), str(page.evaluate('state.lost')))
        page.evaluate('() => { const s = JSON.parse(lsGet(LS_CAREER_SAVE)); delete s.lost; lsSet(LS_CAREER_SAVE, JSON.stringify(s)); }')
        page.reload(wait_until='load'); page.click('#btnStartCareer')
        page.evaluate('() => { state.hearts = 1; handleLostPassenger(0, 0); }')
        t.check('Старе збереження відкривається, а невідоме число втрачених - це риска', page.inner_text('#endLost') == '-', page.inner_text('#endLost'))
        for vp in (SMALL, PHONE, {'width': 412, 'height': 915}):
            page = new_page(viewport=vp); open_game(page)
            page.evaluate('document.fonts.ready')
            cut = page.evaluate("""() => {
              playerNickname = 'Тест'; LeaderboardService.isRealistic = () => true;
              LeaderboardService.submit({ nickname: 'Тест', mode: 'career', seed: 'AAAA', score: 11111 });
              startGame('career', { seed: 'BBBB' });
              Object.assign(state, { score: 11888, totalEarned: 123456, delivered: 1234, lost: 118, day: 28, cleanTrips: 118, maxCombo: 5 });
              Object.assign(state.shafts[0], { brandId: 'schindler', totalCarried: 1234 });
              endGame();
              const modal = document.getElementById('gameOverModal'), bad = modal.scrollHeight > innerHeight ? [`висота ${modal.scrollHeight}`] : [];
              for (const el of modal.querySelectorAll('button, [id^=end]:not(#endGradeStamp)')) if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth) bad.push(el.id || el.textContent.trim().slice(0, 20));
              return bad;
            }""")
            t.check(f'Звіт уміщується на екрані ({vp["width"]}×{vp["height"]})', not cut, ', '.join(cut))
            if shots: page.wait_for_timeout(1200); page.screenshot(path=str(shots / f'5-report-{vp["width"]}.png'))
            page.context.close()

        # --- Вигляд і швидкодія зі справжнім циклом анімації
        page = new_page(manual=False); open_game(page, '#shift=ABCD')
        page.evaluate('document.fonts.ready')
        if shots: page.wait_for_timeout(700); page.screenshot(path=str(shots / '1-menu.png'))
        page.click('#btnStartShift')
        page.evaluate("""() => { state.shafts[2].locked = false; ['otis', 'schindler', 'kone'].forEach((b, i) => state.shafts[i].brandId = b);
          for (let i = 0; i < 60 * 24; i++) { if (i % 70 === 0) for (const s of state.shafts) if (s.state === 'idle' && !s.queue.length) {
            const next = s.passengers[0] ? s.passengers[0].toFloor : state.waitingByFloor.findIndex(q => q.length > 0); if (next > 0) dispatchShaftToFloor(s.index, next); }
            updateGame(1 / 60); } }""")
        ms = page.evaluate('() => { const a = performance.now(); for (let i = 0; i < 120; i++) render(); return (performance.now() - a) / 120; }')
        t.check(f'Малювання кадру вкладається у 8 мс ({ms:.1f} мс)', ms < 8)
        if shots:
            page.wait_for_timeout(250); page.screenshot(path=str(shots / '2-game.png'))
            page.evaluate('() => { state.coins = 900; }'); page.click('#btnShop'); page.wait_for_timeout(300)
            page.screenshot(path=str(shots / '3-shop.png')); page.click('#btnCloseShop')
            page.evaluate('() => { state.score = 3260; state.timeElapsed = SHIFT_DURATION; }'); page.wait_for_timeout(1500)
            page.screenshot(path=str(shots / '4-report.png'))
        # Дотик туди, де поверх видно на екрані: canvas може бути розтягнутий, якщо його розмір застарів.
        # Без is_mobile: емуляція телефона сама надсилає resize після завантаження й часом ховає цю помилку
        for vp in (SMALL, PHONE, {'width': 412, 'height': 915}):
            page = new_page(ctx=browser.new_context(viewport=vp, device_scale_factor=2, has_touch=True, locale='uk-UA'))
            open_game(page); page.click('#btnStartShift'); page.wait_for_timeout(200)
            missed = []
            for floor in range(1, 9):
                x, y = page.evaluate("""f => { const s = state.shafts[1]; s.y = f === 8 ? 1 : 8; s.state = 'idle'; s.queue = [];
                  const r = canvas.getBoundingClientRect(), c = getCabCenter(1, f);
                  return [r.left + c.x * r.width / layout.w, r.top + c.y * r.height / layout.h]; }""", floor)
                page.touchscreen.tap(x, y)
                got = page.evaluate('state.shafts[1].queue[0] ?? null')
                if got != floor: missed.append(f'{floor} -> {got}')
            t.check(f'Дотик потрапляє на той поверх, який видно ({vp["width"]}×{vp["height"]})', not missed, ', '.join(missed))
            page.context.close()
        for vp in (SMALL, PHONE, {'width': 412, 'height': 915}, {'width': 1280, 'height': 720}):
            covered = []
            for mode in ('Shift', 'Career'):
                page = new_page(viewport=vp); open_game(page); page.click(f'#btnStart{mode}')
                page.evaluate('document.fonts.ready'); page.wait_for_timeout(200)
                covered += page.evaluate(COVERED, mode)
                page.context.close()
            t.check(f'Гроші, рахунок, час, серця й кнопки видно повністю ({vp["width"]}×{vp["height"]})', not covered, ', '.join(covered))
        browser.close()

    bad = [n for n, ok in t.rows if not ok]
    print(f'\nПройдено {len(t.rows) - len(bad)} з {len(t.rows)}')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
