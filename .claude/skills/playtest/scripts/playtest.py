#!/usr/bin/env python3
"""Автоматична перевірка гри в браузері на розмірі телефона.

Запуск з кореня репозиторію:
    python3 .claude/skills/playtest/scripts/playtest.py [--shots ТЕКА]

Код виходу 0 - усі перевірки пройдено, 1 - є помилки.
Стилі й шрифти гра бере зі свого репозиторію. З npm у .cache/ ставиться лише Tailwind, щоб звірити css/tailwind.css.
"""
import argparse, functools, hashlib, http.server, json, os, re, subprocess, sys, threading
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parents[4]
PHONE = {'width': 390, 'height': 844}
SMALL = {'width': 360, 'height': 640}


def stale_styles():
    """Чого бракує в css/tailwind.css: '' - файл свіжий, None - звірити не вдалося."""
    sys.path.insert(0, str(ROOT / 'tools/styles'))
    import build
    try:
        fresh = build.build()
    except Exception as e:  # гру можна перевірити й без npm
        print(f'! Свіжість css/tailwind.css не перевірено ({type(e).__name__}): немає доступу до npm')
        return None
    return '' if build.OUT.read_text() == fresh else 'запусти python3 tools/styles/build.py'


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
RUN = """({seconds, fps, active, card = 0}) => {
  const log = [], events = [], complain = fileComplaint;
  let ev = null, frame = 0, mischiefs = 0;
  fileComplaint = (...who) => complain(...who) || true; // хардкор: ліфти гіршають, але гра триває
  // Записуємо кожного в мить появи: кабіна на тому самому поверсі може забрати людину в тому ж кадрі
  const note = p => log.push(`${p.arch}:${p.fromFloor}>${p.toFloor}`);
  for (const q of state.waitingByFloor) q.forEach(note);
  const spawn = spawnPassenger;
  spawnPassenger = spec => { note(spec); spawn(spec); };
  for (let t = 0; t < seconds && !state.gameOver; t += 1 / fps, frame++) {
    if (state.cardOffer) { state.coins += 99999; pickDayCard(state.cardOffer[card]); }
    if (active && frame % Math.round(fps * 1.1) === 0) {
      const offer = getNextShaftOffer();
      if (offer && buyShaft(offer.shaftIdx)) state.shafts[offer.shaftIdx].brandId = 'sovlift'; // купівлі не мають міняти пасажирів
      for (const s of state.shafts) {
        while (s.state === 'broken') repairShaftClick(s.index);
        if (!s.locked && !s.blackoutPaused) dispatchShaftToFloor(s.index, 1 + ((frame * 7 + s.index * 3) % NUM_FLOORS));
      }
    }
    updateGame(1 / fps);
    if (state.activeEvent && state.activeEvent.startsAt !== ev) { ev = state.activeEvent.startsAt; events.push(`${state.activeEvent.id}@${ev.toFixed(1)}`); }
    if (state.mischiefs.length > mischiefs) { mischiefs = state.mischiefs.length; events.push(`${state.mischiefs.at(-1).id}@${Math.round(state.timeElapsed)}`); }
  }
  spawnPassenger = spawn; fileComplaint = complain;
  return { log, events };
}"""

# Показники й кнопки не виходять за екран і не перекривають одне одного навіть із великими числами
COVERED = """(mode) => {
  state.coins = 12400; state.score = 12400; state.combo = 5; state.comboTimer = 6; updateHUD(true);
  const ids = ['hudScorePill', 'hudTimePill', 'btnPause', 'infoStripTitle'];
  if (mode === 'Hardcore') { Object.assign(state, { duel: { nick: 'Оля', score: 99999 }, mischiefs: MISCHIEFS, timeElapsed: 599 }); updateHUD(true); } // «9:59», ціль друга й усі вісім капостей
  else { startOsbbEvent({ ...OSBB_EVENTS[2], startsAt: state.timeElapsed, endsAt: state.timeElapsed + 15 }); ids.push('infoStripRight', 'hudCashPill'); }
  if (mode !== 'Shift') ids.push('hudHeartsPill');
  const box = ids.map(id => [id, document.getElementById(id).getBoundingClientRect()]);
  const bad = [];
  box.forEach(([id, r], i) => {
    if (!r.width || r.left < 0 || r.right > innerWidth + 0.5) bad.push(`${mode}: ${id} поза екраном`);
    for (const [id2, q] of box.slice(i + 1))
      if (r.left < q.right - 0.5 && q.left < r.right - 0.5 && r.top < q.bottom - 0.5 && q.top < r.bottom - 0.5) bad.push(`${mode}: ${id} і ${id2}`);
  });
  return bad;
}"""


def with_daily(config):
    on = config.replace('const DAILY_ON = false;', 'const DAILY_ON = true;')
    assert on != config or 'const DAILY_ON = true;' in config, 'у js/config.js немає DAILY_ON'
    return on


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

    url, t = serve(), Suite()
    origin = url.rsplit('/', 1)[0]
    shots = Path(args.shots) if args.shots else None
    if shots: shots.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = launch(p)

        def new_page(viewport=PHONE, manual=True, ctx=None, newcomer=False, daily=False, nick='Гравець'):
            ctx = ctx or browser.new_context(viewport=viewport, device_scale_factor=2, is_mobile=True, has_touch=True, locale='uk-UA')
            page = ctx.new_page()
            page.set_default_timeout(8000)  # зламана кнопка має впасти швидко, а не за пів хвилини
            page.errors = []
            page.on('pageerror', lambda e: page.errors.append(str(e)))
            if manual: page.add_init_script(MANUAL_CLOCK)
            # Зміну дня й лігу вимкнено (DAILY_ON), але вони мають лишатися справними: їх перевіряємо з daily=True
            if daily: page.route('**/js/config.js*', lambda q: q.fulfill(content_type='text/javascript', body=with_daily((ROOT / 'js/config.js').read_text())))
            # Перевіркам потрібне повне меню і вписаний нікнейм. Меню новачка перевіряємо окремо, з newcomer=True,
            # а перший екран, де гра питає нікнейм, з nick=None
            # «Спринт» і «Кар'єра» спершу пояснюють режим. Тут click погоджується одразу, саме вікно перевіряє page.tap
            tap_button = page.click
            def click(selector, **kw):
                tap_button(selector, **kw)
                if selector in ('#btnStartShift', '#btnStartCareer') and page.is_visible('#modeModal'):
                    page.evaluate('() => { windowTapAt = -Infinity; }'); tap_button('#btnModeGo')
                    page.wait_for_timeout(50)  # нова адреса сторінки доходить до гри трохи згодом
            page.click = click
            known = ('hasPlayed = true; ' if not newcomer else '') + (f"if (!hasNickname()) {{ nicknameInput.value = playerNickname = '{nick}'; Object.assign(NickService.load(), {{ back: playerNickname, mine: {{ [getNickKey(playerNickname)]: 1 }} }}); NickService.save(); }} " if nick else '')
            if known: page.add_init_script("addEventListener('DOMContentLoaded', () => { if (window.refreshMenu) { " + known + "refreshMenu(); } })")
            return page

        def open_game(page, hash_=''):
            page.goto('about:blank')
            page.goto(url + hash_, wait_until='load')
            page.evaluate("lsSet(LS_TUT, '1')")

        def tell_nick(page, nick='Гравець'):
            """Вписати нікнейм на панелі ліфта й відчинити двері до меню."""
            page.fill('#nickAskInput', nick); page.click('#btnNickGo'); page.wait_for_timeout(450)  # до того меню не чує дотиків

        def old_nick(page, on=True):
            """До 7.45.0 новачок грав під готовим «Диспетчер 4721», тепер гра такого не пускає. on=True - дозволити, як колись."""
            page.evaluate('on => { window.realReady ||= isReadyNickname; window.isReadyNickname = on ? () => false : realReady; }', on)

        def start(page, mode):
            """Почати гру: Shift, Career чи Hardcore. Хардкор вибирають вкладкою у вікні спринту."""
            if mode != 'Hardcore': return page.click(f'#btnStart{mode}')
            page.tap('#btnStartShift'); page.evaluate('() => { windowTapAt = -Infinity; }')
            page.click('#modeKinds [data-kind=hardcore]'); page.click('#btnModeGo')

        # --- Запуск
        stale = stale_styles()
        if stale is not None: t.check('Файл стилів css/tailwind.css відповідає розмітці', not stale, stale)
        every = re.search(r'\n\* \{(.*?)\}', (ROOT / 'css/style.css').read_text(), re.S)
        t.check('Довгий дотик на iPhone не виділяє текст', every and '-webkit-user-select: none' in every[1])
        page = new_page()
        foreign = []
        page.on('request', lambda r: None if r.url.startswith((origin, 'data:', 'blob:', 'about:')) else foreign.append(r.url))
        page.goto(url, wait_until='load')
        t.check('Запуск не чекає на чужі сервери', not foreign, ', '.join(foreign))
        fonts = page.evaluate("""async () => { const bad = [];
          for (const f of ['Manrope', 'Golos Text']) for (const text of ['Її', 'A1', '₴']) {
            const got = await document.fonts.load(`800 12px '${f}'`, text).catch(() => []);
            if (!got.length || got.some(x => x.status !== 'loaded')) bad.push(`${f} ${text}`); }
          return bad; }""")
        t.check('Шрифти гри завантажуються: кирилиця, латиниця й знак ₴', not fonts, ', '.join(fonts))
        t.check('Гра відкривається без помилок', not page.errors and page.is_visible('#startModal'), '; '.join(page.errors))
        version = page.evaluate('GAME_VERSION')
        tags = re.findall(r'(?:src|href)="(?:js|css)/[^"]+\?v=([^"]+)"', (ROOT / 'index.html').read_text())
        t.check('Версія файлів збігається з GAME_VERSION', tags and set(tags) == {version}, f'{version} / {set(tags)}')
        look = hashlib.sha1()
        for f in sorted(p.relative_to(ROOT / 'img/look').as_posix() for p in (ROOT / 'img/look').rglob('*.webp')): look.update(f.encode()); look.update((ROOT / 'img/look' / f).read_bytes())
        tags = [page.evaluate('LOOK_VERSION')] + re.findall(r'\.webp\?v=([^"]+)"', (ROOT / 'index.html').read_text())
        t.check('Позначка картинок відповідає самим картинкам (інакше запусти bump.mjs --look)', set(tags) == {look.hexdigest()[:8]}, f'{look.hexdigest()[:8]} / {set(tags)}')
        page.click('#btnStartShift')
        t.check('Урок починається без вікон, гра не на паузі', page.evaluate('Boolean(coach.lesson) && !tutActive && !state.paused && !state.isDemo'))
        page.click('#btnCoachClose')  # «Пропустити»

        # --- Поганий зв'язок: повільно, файл не дійшов, картинка не дійшла
        first_game = page
        page = new_page(newcomer=True); held = []
        page.route('**/js/main.js*', lambda r: held.append(r))
        page.goto(url, wait_until='commit'); page.wait_for_selector('#menuLed', state='attached')
        page.wait_for_function("typeof openModeInfo === 'function' && getComputedStyle(document.getElementById('startModal')).display === 'flex'", polling=100)
        early = page.evaluate("""() => [document.getElementById('menuLed').textContent, document.getElementById('btnStartDaily').offsetParent === null,
          ...['btnStartShift', 'btnStartCareer'].map(id => getComputedStyle(document.getElementById(id)).pointerEvents)]""")
        for _ in range(50):
            if held: break
            page.wait_for_timeout(100)
        page.set_viewport_size({'width': 375, 'height': 553}); small = page.is_visible('#menuLed')
        held[0].continue_(); page.wait_for_function("!document.body.classList.contains('is-loading')", polling=100)
        ready = page.evaluate("getComputedStyle(document.getElementById('btnStartShift')).pointerEvents")
        t.check('Доки гра вантажиться, меню каже про це й не показує кнопок, які не діють', early == ['Завантаження...', True, 'none', 'none'] and small and ready == 'auto', f'{early} {ready}')
        page.evaluate("() => new Promise(done => { const s = document.createElement('script'); s.src = '/extension.js'; s.onerror = () => setTimeout(done, 50); document.head.append(s); })")
        t.check("Коли все дійшло, напису про зв'язок немає, навіть якщо розширення браузера загубило свій файл", not page.is_visible('#loadError') and not page.errors, '; '.join(page.errors))
        page.context.close()
        for lost in ('js/protocol.js', 'js/config.js', 'css/panel.css'):
            page = new_page(newcomer=True); page.route(f'**/{lost}*', lambda r: r.abort()); page.goto(url, wait_until='load')
            seen = page.is_visible('#loadError'); page.unroute(f'**/{lost}*'); page.click('#loadError button'); page.wait_for_function("!document.body.classList.contains('is-loading')", polling=100)
            t.check(f'Файл {lost} не дійшов: гра каже про це, кнопка відкриває її знову', seen and not page.is_visible('#loadError') and page.is_visible('#btnStartShift'))
            page.context.close()
        page = new_page(); tries = []
        page.route('**/img/look/shaft.webp*', lambda r: (tries.append(1), r.abort() if len(tries) < 2 else r.continue_()))
        page.route('**/floor3-amb.webp*', lambda r: r.abort())
        open_game(page); page.wait_for_function("lookWaiting === 0", timeout=12000, polling=200)
        t.check('Картинка, що не дійшла, просить себе ще раз, а без неї гра йде далі', page.evaluate("[lookPics.has('shaft'), lookPics.has('floor3-amb')]") == [True, False] and len(tries) == 2 and not page.errors, str(len(tries)))
        page.context.close(); page = first_game

        # --- Дотики: шахта 1, поверх 5
        box = page.evaluate("""() => { const r = canvas.getBoundingClientRect(), c = getCabCenter(0, 5); return [r.left + c.x, r.top + c.y]; }""")
        page.evaluate('() => { state.breakdownRngs = state.breakdownRngs.map(() => () => 1); }')  # без випадкових поломок
        page.touchscreen.tap(*box)
        page.evaluate('() => { for (let i = 0; i < 300; i++) updateGame(1 / 60); }')
        t.check('Дотик до шахти відправляє саме цей ліфт', page.evaluate('state.shafts[0].y === 5 && state.shafts[1].locked && state.shafts[1].y === 1'))

        # --- Дві руки, клавіатура, спокійна картинка на паузі й у звіті
        page = new_page(); open_game(page); start(page, 'Hardcore'); page.evaluate('() => { state.mischiefPlan = []; state.mischiefs = []; }')  # три ліфти одразу, капості тут зайві
        moved = page.evaluate("""() => {
          state.waitingByFloor.forEach(q => q.splice(0)); state.shafts.forEach(s => { s.y = 4; });
          const r = canvas.getBoundingClientRect(), touch = (type, id, x, y) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: r.left + x, clientY: r.top + y, bubbles: true, cancelable: true }));
          const [a, b, c] = [0, 1, 2].map(i => getCabCenter(i, 4)), up = floorToY(7);
          touch('pointerdown', 1, a.x, a.y); touch('pointerdown', 2, b.x, b.y); touch('pointermove', 2, b.x, up); touch('pointerup', 1, a.x, a.y); touch('pointerup', 2, b.x, up);
          touch('pointerdown', 3, c.x, c.y); touch('pointercancel', 3, c.x, c.y);
          return state.shafts.map(s => `${s.state} ${s.targetFloor}`).join(); }""")
        t.check('Двома пальцями одразу: обидва ліфти чують свою команду', moved == 'doors_open null,moving 7,idle null', moved)
        both = page.evaluate("""() => { state.shafts.forEach(s => { s.state = 'idle'; s.y = 4; s.queue = []; s.targetFloor = null; });
          const r = canvas.getBoundingClientRect(), touch = (type, id, i, f) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: r.left + (i < 0 ? 20 : getCabCenter(i, 4).x), clientY: r.top + floorToY(f), bubbles: true, cancelable: true }));
          touch('pointerdown', 1, 0, 4); touch('pointermove', 1, 0, 5); touch('pointerdown', 2, 1, 4); touch('pointerdown', 3, -1, 6); touch('pointerup', 3, -1, 6);
          touch('pointermove', 1, 0, 7); touch('pointermove', 2, 1, 2); render(); touch('pointerup', 1, 0, 7); touch('pointerup', 2, 1, 2);
          return state.shafts.map(s => `${s.state} ${s.targetFloor}`).join() + ' ' + drags.size; }""")
        t.check('Дві кабіни тягнуться одночасно, навіть коли долоня зачепила коридор', both == 'moving 7,moving 2,idle null 0' and not page.errors, both)
        left = page.evaluate("""() => { const r = canvas.getBoundingClientRect(), touch = (type, f) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: r.left + getCabCenter(0, 4).x, clientY: r.top + floorToY(f), bubbles: true, cancelable: true }));
          state.shafts[0].state = 'idle'; state.shafts[0].y = 4; touch('pointerdown', 4); touch('pointermove', 7); startGame('hardcore'); state.mischiefPlan = []; state.mischiefs = []; touch('pointerup', 7); return state.shafts[0].state; }""")
        t.check('Палець, що лишився від минулої гри, не керує новою', left == 'idle', left)
        run = page.evaluate("""() => { const s = state.shafts[0]; s.cleanRunDelivered = 2; s.cleanRunDir = 1; s.state = 'doors_open'; s.doorTimer = 1; s.y = 4;
          dispatchShaftToFloor(0, 4, true); updateGame(1 / 60); updateGame(1 / 60); return [s.state, s.cleanRunDelivered]; }""")
        t.check('Палець ковзнув по відчиненій кабіні: чистий рейс не згорає', run == ['doors_open', 2], str(run))
        lit = page.evaluate("""() => { const s = state.shafts[0]; state.breakdownRngs[0] = () => 1; s.passengers = []; s.queue = []; s.state = 'idle'; dispatchShaftToFloor(0, 8); updateGame(1 / 60);
          const seen = () => { let n = 0; const text = ctx.fillText; ctx.fillText = function (w, x, ...rest) { if (w === '8' && Math.abs(x - getCabCenter(0, 8).x) < 1) n++; text.call(ctx, w, x, ...rest); }; render(); delete ctx.fillText; return n; };
          const before = seen(); triggerBreakdown(s); while (s.state === 'broken') repairShaftClick(0); const after = seen(), going = `${s.state} ${s.targetFloor}`;
          for (let i = 0; i < 60 * 15 && s.targetFloor; i++) updateGame(1 / 60); return [before, after, going, s.y, s.targetFloor]; }""")
        t.check('Полагоджений ліфт їде далі, куди прямував, і цей поверх у шахті світиться', lit == [1, 1, 'moving 8', 8, None], str(lit))
        kept = page.evaluate("""() => { const s = state.shafts[0], fix = () => { while (s.state === 'broken') repairShaftClick(0); }; s.passengers = []; s.y = 2; s.state = 'moving'; s.targetFloor = 6; s.queue = [3];
          triggerBreakdown(s); fix(); const queue = [s.state, s.targetFloor, s.queue.join()];
          s.brandId = 'sovlift'; triggerBreakdown(s); state.mode = 'shift'; state.coins = 9999; installLift(0, 'otis'); state.mode = 'hardcore';
          return [...queue, s.state, s.targetFloor]; }""")
        t.check('Після ремонту черга зупинок ціла, а новий ліфт замість зламаного теж їде далі', kept == ['moving', 6, '3', 'moving', 6], str(kept))
        extra = page.evaluate("""() => { const s = state.shafts[0], r = canvas.getBoundingClientRect(), tap = f => ['pointerdown', 'pointerup'].forEach(k => canvas.dispatchEvent(new PointerEvent(k, { pointerId: 1, clientX: r.left + getCabCenter(0, f).x, clientY: r.top + floorToY(f), bubbles: true, cancelable: true })));
          s.y = 2; s.state = 'moving'; s.targetFloor = 8; s.queue = []; triggerBreakdown(s); s.brokenClicks = s.brokenClicksNeeded - 1; tap(2); s.y = 4; tap(2); tap(2); const quick = s.queue.join(); tap(7); const far = s.queue.join(); s.queue = [2]; s.y = 2; tap(2); const stop = s.queue.join(); lastRepairTapAt = -Infinity; tap(2); return [quick, far, stop, s.queue.join()]; }""")
        t.check('Зайві дотики після ремонту не додають і не знімають зупинок, а далекий поверх приймається одразу', extra == ['', '7', '2', ''], str(extra))
        coffee = page.evaluate("""() => { const near = (a, b) => Math.abs(a - b) < 1e-6; state.waitingByFloor.forEach(q => q.splice(0)); state.mode = 'shift'; state.coins = 99999; state.upgrades.coffee = 0;
          const make = () => { spawnPassenger({ arch: 'manager', fromFloor: 5, toFloor: 1, bobPhase: 0 }); return state.waitingByFloor[5].at(-1); }, waits = make(), rides = make(); state.waitingByFloor[5].pop(); state.shafts[1].passengers = [rides];
          const full = waits.maxPatience; waits.patience -= 7; rides.patience -= 7; const out = [];
          for (let i = 0; i < 3; i++) { buyUpgrade('coffee'); const fresh = make(); out.push([waits, rides].every(p => near(p.maxPatience, fresh.maxPatience) && near(p.patience, fresh.maxPatience - 7))); }
          state.mode = 'hardcore'; state.shafts[1].passengers = []; state.waitingByFloor.forEach(q => q.splice(0)); return [...out, near(waits.maxPatience, full * 1.45)]; }""")
        t.check('«Кавомат» додає терпіння й тим, хто вже чекає або їде: стільки ж, скільки новим', coffee == [True] * 4, str(coffee))
        clean = page.evaluate("""() => { const s = state.shafts[2], ride = (n, had) => { state.popups = []; state.waitingByFloor.forEach(q => q.splice(0)); const trips = state.cleanTrips;
            Object.assign(s, { y: 5, state: 'idle', queue: [], cleanRunDelivered: had, passengers: Array.from({ length: n }, (_, i) => ({ id: 9300 + i, arch: 'manager', fromFloor: 1, toFloor: 5, patience: 5, maxPatience: 30, bobPhase: 0 })) });
            const before = state.score; state.combo = 1; arriveAtFloor(s, 5); return [state.score - before - n * 15, state.cleanTrips - trips, s.cleanRunDelivered, state.popups.map(p => p.text).filter(w => w.includes('ЧИСТИЙ')).join()]; };
          const got = [ride(2, 0), ride(3, 0), ride(5, 0), ride(4, 2), ride(8, 0)]; s.passengers = []; return got; }""")
        t.check('«Чистий рейс» дає бонус за кожних трьох, решта йде в наступну трійку',
                clean == [[0, 0, 2, ''], [60, 1, 0, 'ЧИСТИЙ РЕЙС +60!'], [60, 1, 2, 'ЧИСТИЙ РЕЙС +60!'], [120, 2, 0, 'ЧИСТИЙ РЕЙС ×2 +120!'], [120, 2, 2, 'ЧИСТИЙ РЕЙС ×2 +120!']], str(clean))
        still = page.evaluate("""() => { const s = state.shafts[0], draw = drawElevatorCab, look = () => { const xs = new Set(); drawElevatorCab = (...a) => { xs.add(`${a[2]} ${ctx.getTransform().e}`); draw(...a); }; for (let i = 0; i < 5; i++) render(); drawElevatorCab = draw; return xs.size; };
          const shake = () => { s.shakeTimer = 0.3; cameraShake = 0.25; };
          shake(); const live = look(); togglePause(); shake(); const paused = look(); togglePause(); shake(); state.lastLost = { arch: 'builder', fromFloor: 8 }; endGame(); return [live > 3, paused, look()]; }""")
        t.check('На паузі й за звітом будинок не тремтить', still == [True, 3, 3], str(still))
        page = new_page(); open_game(page); page.click('#btnStartShift')
        keys = page.evaluate("""() => { const press = (key, code, repeat = false) => { window.dispatchEvent(new KeyboardEvent('keydown', { key, code, repeat })); return state.paused; };
          return [press('з', 'KeyP'), press('з', 'KeyP', true), press('Escape', 'Escape'), press('и', 'KeyB') && !document.getElementById('shopModal').classList.contains('hidden'), press('и', 'KeyB')]; }""")
        t.check('Клавіші паузи й магазину працюють в українській розкладці', keys == [True, True, False, True, False], str(keys))
        t.check('Звук повертається після дзвінка на iPhone', page.evaluate("""() => { const { ctx } = sfx; let n = 0; sfx.ctx = { state: 'interrupted', resume: () => { n++; return Promise.resolve(); } }; sfx.init(); sfx.ctx = ctx; return n; }""") == 1)
        page = new_page(); open_game(page, '#shift=ABCD&beat=' + 'x' * 15 + '%F0%9F%98%80:500'); page.click('#btnStartShift')
        t.check('Виклик із розрізаним емодзі в нікнеймі починає гру', page.evaluate('!state.isDemo && state.duel.score === 500') and not page.errors, '; '.join(page.errors))

        # --- Швидкодія: зайвої роботи немає там, де на екрані нічого не міняється
        page = new_page(); open_game(page)
        built = page.evaluate("""() => { const real = performance.now.bind(performance); let shift = 0; performance.now = () => real() + shift; sfx.init();
          for (let i = 0; i < 20; i++) { shift += 400; updateMotorSounds(); } performance.now = real; return Object.keys(sfx.motorBuffers).length === ELEVATOR_BRANDS.length; }""")
        t.check('Звуки всіх ліфтів складено ще в меню, а не посеред гри', built)
        page.click('#btnStartShift')
        calm = page.evaluate("""() => { const draw = render; let n = 0, ts = performance.now(); render = () => { n++; draw(); };
          const run = secs => { n = 0; for (let i = 0; i < secs * 60; i++) loop(ts += 1000 / 60); return n; };
          const live = run(1); togglePause(); const paused = run(10); togglePause(); const again = run(1); render = draw; return [live, paused < 150 && paused > 90, again]; }""")
        t.check('На паузі будинок перемальовується лише зрідка, у грі - щокадру', calm == [60, True, 60], str(calm))
        rates = page.evaluate("""() => { const draw = render, album = document.getElementById('albumModal'); let n = 0, ts = performance.now() + 1e6; render = () => { n++; };
          const run = hz => { n = 0; for (let i = 0; i < hz; i++) loop(ts += 1000 / hz); return n; };
          const out = [60, 90, 100.05, 120].map(run); album.classList.remove('hidden'); out.push(run(60)); album.classList.add('hidden'); render = draw; return out; }""")
        t.check('Екран на 120 Гц не гріє телефон зайвими кадрами, а під альбомом будинок не малюється', rates == [60, 90, 101, 60, 0], str(rates))
        sprites = page.evaluate("""() => { let hot = 0; for (let i = 0; i < 900; i++) { getSprite('hot', 1, 1, 1, () => { hot++; }); getSprite(`cold${i}`, 1, 1, 1, () => {}); } return [hot, spriteCache.size <= 401]; }""")
        t.check('Заготовлені картинки, які потрібні щокадру, не малюються вдруге', sprites == [1, True], str(sprites))
        strip = page.evaluate("""() => { const see = new MutationObserver(() => {}); see.observe(document.getElementById('infoStripNews').parentElement, { subtree: true, childList: true, characterData: true, attributes: true });
          state.activeEvent = { ...OSBB_EVENTS[0], timeLeft: 9.9 }; updateInfoStrip(); see.takeRecords();
          for (const s of [9.8, 9.5, 9.1]) { state.activeEvent.timeLeft = s; updateInfoStrip(); } const idle = see.takeRecords().length;
          state.activeEvent.timeLeft = 8.9; updateInfoStrip(); const text = document.getElementById('infoStripRight').textContent; state.activeEvent = null; updateInfoStrip(); return [idle, text]; }""")
        t.check('Рядок події оновлюється раз на секунду, а не щокадру', strip == [0, '9 с'], str(strip))
        same = page.evaluate("""() => { render(); const pic = [...backdrop.pics.values()][0], seen = () => ctx.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3]; resizeCanvas(); const kept = seen(); render(); return [kept, [...backdrop.pics.values()][0] === pic]; }""")
        zoom = page.evaluate("""() => { const w = innerWidth, h = innerHeight, d = devicePixelRatio, set = (k, v) => Object.defineProperty(window, k, { value: v, configurable: true, writable: true });
          set('innerWidth', w * 2); set('innerHeight', h * 2); set('devicePixelRatio', d / 2); resizeCanvas(); const small = fxCtx.getTransform().a; // масштаб 50%: пікселів стільки ж, а міра інша
          set('innerWidth', w); set('innerHeight', h); set('devicePixelRatio', d); resizeCanvas(); return [small, fxCtx.getTransform().a]; }""")
        t.check('Після зміни масштабу браузера монети летять куди треба', zoom == [1, 2], str(zoom))
        t.check('Екран того самого розміру не стирається й не малюється заново', same == [255, True], str(same))
        page.context.close()

        # --- Звук руху: свій для кожного ліфта, лунає лише тоді, коли кабіна їде
        page = new_page(); open_game(page); page.click('#btnStartShift')
        page.wait_for_function("sfx.ctx && sfx.ctx.state === 'running'")
        bad = page.evaluate("""() => {
          const bad = [], sh = state.shafts[0], hum = () => { updateMotorSounds(); return sfx.motors[0] ? sfx.motors[0].brandId : null; };
          const go = () => { sh.state = 'moving'; sh.targetFloor = 8; };
          const loops = ELEVATOR_BRANDS.map(b => MOTOR_SOUNDS[b.id] ? buildMotorLoop(b.id) : bad.push(`${b.id}: немає звуку`));
          if (bad.length) return bad;
          loops.forEach((l, i) => {
            const steps = l.map((v, k) => Math.abs(v - l[(k + 1) % l.length])), seam = steps[l.length - 1];
            if (!l.every(Number.isFinite) || seam > Math.max(...steps.subarray(0, l.length - 1))) bad.push(`${ELEVATOR_BRANDS[i].id}: клацає на стику`);
            loops.slice(0, i).forEach((q, j) => { if (Math.abs(l.reduce((sum, v, k) => sum + v * q[k], 0) / l.length) > 0.6) bad.push(`${ELEVATOR_BRANDS[i].id} схожий на ${ELEVATOR_BRANDS[j].id}`); });
          });
          if (hum()) bad.push('гуде на місці');
          for (const b of ELEVATOR_BRANDS) { sh.brandId = b.id; go(); if (hum() !== b.id) bad.push(`${b.id} мовчить`); }
          state.paused = true; if (hum()) bad.push('гуде на паузі'); state.paused = false;
          sh.blackoutPaused = true; if (hum()) bad.push('гуде в блекаут'); sh.blackoutPaused = false;
          sfx.muted = true; if (hum()) bad.push('гуде без звуку'); sfx.muted = false;
          if (!hum()) bad.push('мовчить після паузи');
          triggerBreakdown(sh); if (hum()) bad.push('гуде зламаний');
          go(); hum(); returnToMenu(); if (hum()) bad.push('гуде в меню');
          return bad;
        }""")
        t.check('Кожен ліфт гуде по-своєму і лише в русі', not bad and not page.errors, ', '.join(bad + page.errors))
        page.context.close()

        # --- Музика: грає лише під час зміни, рівно прискорюється, у фіналі збігається з пульсом
        page = new_page(); open_game(page); page.click('#btnStartShift')
        page.wait_for_function("sfx.ctx && sfx.ctx.state === 'running'")
        bad = page.evaluate("""() => {
          const bad = [], plays = () => { music.update(); return music.playing; };
          if (!plays()) bad.push('мовчить у грі');
          state.paused = true; if (plays()) bad.push('грає на паузі'); state.paused = false;
          sfx.muted = true; if (plays()) bad.push('грає без звуку'); sfx.muted = false;
          music.off = true; if (plays()) bad.push('грає вимкнена'); music.off = false;
          if (!plays()) bad.push('мовчить після паузи');
          let notes, step = music.playStep, final = music.playFinal, nervy = music.playNerves, last = music.playLast, alien = 0;
          music.playStep = (n, at) => notes.push(at); music.playFinal = (k, at) => notes.push([k, at]);
          music.playNerves = (n, at) => { notes.push(at); if (state.mode !== 'hardcore') alien++; }; music.playLast = (k, at) => notes.push([k, at]);
          const run = (fps, mode = 'shift', total = SHIFT_DURATION) => {
            notes = []; music.nextAt = 0; state.mode = mode;
            for (let now = 0; now < total; now += 1 / fps) { state.timeElapsed = now; state.timeLeft = mode === 'hardcore' ? Infinity : total - now; music.schedule(now); }
            state.mode = 'shift'; return notes;
          };
          for (const fps of [30, 60, 120]) {
            const all = run(fps), main = all.filter(Number.isFinite), end = all.filter(Array.isArray), gap = i => main[i + 1] - main[i];
            for (let i = 1; i < main.length - 1; i++) if (gap(i) > gap(i - 1) + 0.001) { bad.push(`${fps}: сповільнюється на ${main[i].toFixed(1)} с`); break; }
            if (gap(main.length - 2) > gap(1) * 0.7) bad.push(`${fps}: майже не прискорюється`);
            if (end.map(e => e[0]).join() !== Array.from({ length: 80 }, (_, k) => k).join()) bad.push(`${fps}: у фіналі ${end.length} нот`);
            if (end.some(([k, at]) => Math.abs(at - 170 - k / 8) > 0.03)) bad.push(`${fps}: фінал не збігається з пульсом`);
          }
          notes = []; music.nextAt = 0; // 12 кадрів на секунду: час гри відстає від справжнього
          for (let now = 0, left = 14; left > 0; now += 1 / 12, left -= 0.05) { state.timeLeft = left; music.schedule(now); }
          const slowEnd = notes.filter(Array.isArray).map(e => e[0]);
          if (slowEnd.length < 70 || slowEnd.some((k, i) => i && k <= slowEnd[i - 1])) bad.push(`слабкий телефон: ноти фіналу повторюються або губляться, ${slowEnd.length}`);
          if (run(60, 'career', CAREER_DAY_DURATION).some(Array.isArray)) bad.push("фінал у кар'єрі");
          const usual = run(60).filter(Number.isFinite).length, hard = run(60, 'hardcore', 300), quick = hard.filter(at => at < 170).length, pause = i => hard[i + 1] - hard[i];
          if (hard.some(Array.isArray) || quick <= usual || hard.some((_, i) => i > 1 && i < hard.length - 1 && pause(i) > pause(i - 1) + 0.001)) bad.push(`хардкор: ${quick} нот проти ${usual} у спринті`);
          // Остання мить хардкору: рівно вісім нот на секунду, кожна восьма разом з пульсом, хоч скільки вона триває
          const brands = state.shafts.map(s => s.brandId), own = music.playStep; state.shafts.forEach(s => { s.brandId = 'sovlift'; });
          music.playStep = () => { alien++; };
          for (const fps of [30, 60, 120]) {
            music.finalNote = -1; const all = run(fps, 'hardcore', 40);
            if (all.length < 315 || all.some((e, i) => !Array.isArray(e) || e[0] !== i || Math.abs(e[1] - i / 8) > 0.03)) bad.push(`${fps}: остання мить не збігається з пульсом, ${all.length} нот`);
          }
          music.playStep = own; state.shafts.forEach((s, i) => { s.brandId = brands[i]; });
          run(60); run(60, 'career', CAREER_DAY_DURATION);
          if (alien) bad.push('музика хардкору й інших режимів переплутані');
          music.playStep = step; music.playFinal = final; music.playNerves = nervy; music.playLast = last;
          state.gameOver = true; if (plays()) bad.push('грає у звіті');
          return bad;
        }""")
        t.check('Музика зміни мовчить на паузі й у звіті та прискорюється до фіналу', not bad and not page.errors, ', '.join(bad + page.errors))
        page.context.close()

        # --- Мелодія меню: вмикається від першого дотику вже на екрані з нікнеймом, мовчить під трейлер, без звуку й поступається музиці зміни
        page = new_page(newcomer=True, nick=None); open_game(page); bad = []
        scene = lambda: page.evaluate('() => { music.update(); return music.scene; }')
        if page.evaluate('Boolean(sfx.ctx)'): bad.append('звук увімкнувся до дотику')
        page.touchscreen.tap(200, 200) # повз кнопки
        page.wait_for_function("sfx.ctx && sfx.ctx.state === 'running'")
        if scene() != 'menu': bad.append('мовчить на екрані з нікнеймом')
        page.evaluate('openTrailer()')
        if scene(): bad.append('грає разом із трейлером')
        page.evaluate('closeTrailer()')
        if scene() != 'menu': bad.append('не повернулася після трейлера')
        page.wait_for_timeout(1600); label = lambda: page.get_attribute('#btnMenuSound', 'aria-label'); seen = [label()]
        for want in [None, None, 'menu']:
            page.tap('#btnMenuSound'); page.wait_for_timeout(120); seen.append(label())
            if scene() != want: bad.append(f'{seen[-1]}: {scene()}')
        if seen != ['Звук є', 'Без музики', 'Без звуку', 'Звук є']: bad.append(str(seen))
        tell_nick(page, 'Оля')
        if scene() != 'menu': bad.append('мовчить у меню')
        for size in (SMALL, PHONE):
            page.set_viewport_size(size)
            r = page.evaluate("() => { const b = btnMenuSound.getBoundingClientRect(), h = document.querySelector('.menu-title h1').getBoundingClientRect(); return [b.width, b.height, innerWidth - b.right, b.left - h.right, b.top]; }")
            if min(r[:2]) < 44 or min(r[2:]) < 0: bad.append(f'кнопка звуку не на місці: {r}')
        page.evaluate("showToast('Звук є')")
        bad += page.evaluate("""() => {
          const bad = [], heard = [], step = music.playStep;
          // Рівний ритм без пропусків, навіть коли кадр триває майже пів секунди
          music.playStep = (n, at) => heard.push([n, at]); music.nextAt = 0;
          for (let now = 100; now < 200; now += 0.4) music.scheduleMenu(now);
          if (heard.some(([n, at], i) => i && (n !== heard[i - 1][0] + 1 || Math.abs(at - heard[i - 1][1] - 30 / MENU_BPM) > 0.001))) bad.push('ритм збивається');
          music.playStep = step; music.setScene(null); music.update();
          const old = music.bus, brush = music.brushTone; startGame('shift', { seed: 'ABCD' }); music.update();
          if (document.querySelector('.toast')) bad.push('напис із меню висить у грі');
          if (music.scene !== 'game' || music.bus === old || music.brushTone === brush) bad.push('музика зміни грає через регулятор меню');
          window.oldBus = old; return bad;
        }""")
        page.wait_for_timeout(500)
        if page.evaluate('oldBus.gain.value') > 0.001: bad.append('мелодію меню ще чути у грі')
        page.evaluate('returnToMenu()')
        if scene() != 'menu' or page.evaluate('music.step') > 8: bad.append('після гри мелодія меню не почалася спочатку')
        page.evaluate('cycleSound()'); page.reload(wait_until='load'); page.touchscreen.tap(200, 60); page.wait_for_timeout(150)
        if scene() or page.evaluate('Boolean(sfx.ctx)') or label() != 'Без музики': bad.append('вимкнена музика повернулася після перезавантаження')
        t.check('Мелодія меню: від першого дотику, не поверх трейлера й гри, вимикається кнопкою', not bad and not page.errors, ', '.join(bad + page.errors))
        page.context.close()

        # --- Музика хардкору: густішає з кожною капостю, нервує разом із чергою, чужі ноти лише там, де все завмирає
        page = new_page(); open_game(page); start(page, 'Hardcore')
        page.wait_for_function("sfx.ctx && sfx.ctx.state === 'running'")
        bad = page.evaluate("""() => {
          const bad = [], white = hz => [0, 2, 4, 5, 7, 9, 11].includes(((Math.round(12 * Math.log2(hz / 440)) + 9) % 12 + 12) % 12);
          music.update();
          if (NERVE_CHORDS.length !== 16 || NERVE_CLIMBS.some(c => c.length !== 16) || NERVE_NAGS.length !== MISCHIEFS.length || LAST_CHORDS.some(c => c.length !== 5)) bad.push('мелодія неповна');
          let heard = []; const note = music.note, brush = music.brush, knock = music.knock;
          music.note = (at, hz, dur, vol) => heard.push([hz, vol]); music.brush = music.knock = (at, vol) => heard.push([0, vol]);
          const amount = [0, 1, 2, 3, 4, 5].map(w => { heard = []; state.timeElapsed = w * HARDCORE.wave; for (let i = 0; i < 48; i++) music.playNerves(i, 1, 0.2, 0.5); return heard.length; });
          if (amount.some((n, i) => i && n <= amount[i - 1])) bad.push(`не густішає: ${amount}`);
          for (let i = 0; i < 128; i++) { heard = []; music.playNerves(i, 1, 0.2, 0.5); if (heard.some(([hz, vol]) => !Number.isFinite(hz + vol) || vol <= 0 || vol > 0.2 || hz > 1500)) bad.push(`крок ${i}: негодяща нота`); if (i % 64 < 48 && heard.some(([hz]) => hz && !white(hz))) bad.push(`крок ${i}: фальшива нота`); }
          Object.assign(music, { note, brush, knock });
          state.timeElapsed = 1; state.waitingByFloor.forEach(q => q.splice(0)); state.shafts.forEach(s => { s.passengers = []; });
          const feel = sec => { for (let i = 0; i < sec * 60; i++) music.feelNerves(music.nervesAt + 1 / 60); return music.nerves; };
          const calm = feel(10), who = patience => [1, 2, 3, 4].map(id => ({ id, patience, maxPatience: 30 }));
          state.waitingByFloor[3] = who(29); const fresh = feel(3); state.waitingByFloor[3] = who(2); const tense = feel(2); state.waitingByFloor[3] = []; const relief = feel(8);
          if (calm > 0.01 || fresh > 0.01 || tense < 0.9 || relief > 0.05) bad.push(`нерви: ${[calm, fresh, tense, relief]}`);
          return bad;
        }""")
        page.evaluate("() => { state.waitingByFloor[3] = []; music.update(); }"); page.wait_for_timeout(700); hard_tone = page.evaluate('music.soft.frequency.value')
        page.evaluate("() => { returnToMenu(); music.update(); }"); page.wait_for_timeout(900); menu_tone = page.evaluate('music.scene === "menu" && music.soft.frequency.value')
        if not hard_tone < 2700 or not abs(menu_tone - 3400) < 60: bad.append(f'після хардкору меню звучить глухіше: {hard_tone}, {menu_tone}')
        t.check('Музика хардкору густішає з кожною капостю й нервує разом із чергою', not bad and not page.errors, ', '.join(bad + page.errors))
        page.context.close()

        # --- Лад і міра: монети дзенькають раз на жменю, наспів не фальшивить з акордом, кожна подія й радість мають свій звук
        page = new_page(); open_game(page); page.click('#btnStartShift')
        page.wait_for_function("sfx.ctx && sfx.ctx.state === 'running'")
        bad = page.evaluate("""async () => {
          const bad = [], heard = []; let notes = [];
          const note = sfx.note, puff = sfx.puff;
          sfx.note = function (...a) { notes.push(a); return note.apply(this, a); };
          sfx.puff = function (...a) { notes.push(a); return puff.apply(this, a); };
          const listen = f => { notes = []; f(); return JSON.stringify(notes.map(a => a.slice(0, 2))); };
          const once = JSON.parse(listen(() => sfx.coinClink())).length, pile = JSON.parse(listen(() => { for (let i = 0; i < 12; i++) sfx.coinClink(); })).length;
          if (!once || pile) bad.push(`монети: ${once} і ще ${pile}`);
          const tell = (name, f) => { const s = listen(f); if (s === '[]') bad.push(`${name}: тиша`); if (heard.includes(s)) bad.push(`${name}: як інший`); heard.push(s); };
          for (const e of [...OSBB_EVENTS.map(e => e.id), 'rare']) tell(e, () => sfx.eventChime(e));
          for (const k of Object.keys(FANFARES)) tell(k, () => sfx.fanfare(k));
          for (const b of ELEVATOR_BRANDS) {
            const at = [1, 2, 3, 4, 5, 6, 7, 8].map(f => listen(() => sfx.brandChime(b.id, 1, f)));
            if (new Set(at).size < 8) bad.push(`${b.id}: поверхи звучать однаково`);
            tell(b.id, () => sfx.brandChime(b.id, 1, 1));
          }
          [...MUSIC_SONGS, MENU_SONG].forEach((s, n) => {
            if (s.chords.length !== 16 || s.tune.length !== 128 || s.chords.some(c => c.length !== 5)) bad.push(`мелодія ${n + 1}: неповна`);
            s.tune.forEach((hz, i) => { if (hz && s.chords[i >> 3].some(c => Math.round(12 * Math.log2(hz / c)) % 12 === 1)) bad.push(`мелодія ${n + 1}, такт ${(i >> 3) + 1}: фальшива нота`); });
          });
          const song = () => Math.floor(music.step / SONG_STEPS) % MUSIC_SONGS.length, seen = [];
          for (let d = 1; d <= 3; d++) { state.day = d; music.update(); seen.push(song()); }
          let starts = 0; const go = MOTOR_SOUNDS.sovlift.go, sh = state.shafts[0];
          MOTOR_SOUNDS.sovlift.go = () => { starts++; };
          updateMotorSounds(); sh.state = 'moving'; sh.targetFloor = 8; updateMotorSounds();
          state.paused = true; updateMotorSounds(); state.paused = false; updateMotorSounds();
          if (starts !== 1 || !sfx.motors[0]) bad.push(`після паузи ліфт рушає вдруге: ${starts}`);
          MOTOR_SOUNDS.sovlift.go = go;
          music.off = true; cycleSound(); await new Promise(r => setTimeout(r, 400));
          if (!sfx.muted || sfx.master.gain.value > 0.01) bad.push('без звуку ще чути відлуння');
          cycleSound(); await new Promise(r => setTimeout(r, 400));
          if (sfx.muted || sfx.master.gain.value < SOUND_LEVEL * 0.95) bad.push('звук не повернувся');
          if (new Set(seen).size < 3) bad.push(`дні кар'єри починаються з мелодій ${seen}`);
          return bad;
        }""")
        t.check('Звук у міру: монети жменею, без фальшивих нот, у кожної події свій', not bad and not page.errors, ', '.join(bad + page.errors))
        page.context.close()

        # --- Фінал: десять ударів, червоний час, один сигнал кінця. У кар'єрі й на паузі тихо
        FINALE = """(mode) => {
          const beats = [], ends = []; sfx.heartbeat = s => beats.push(s); sfx.timeUp = () => ends.push(1);
          const red = () => document.getElementById('hudTimePill').classList.contains('is-final');
          const play = sec => { for (let i = 0; i < sec * 60 && !state.gameOver; i++) { updateGame(1 / 60); updateFinale(); } updateFinale(); };
          const length = mode === 'career' ? CAREER_DAY_DURATION : SHIFT_DURATION;
          state.timeElapsed = length - 11; state.passengerTimeline.takeUntil(length); state.waitingByFloor.forEach(q => q.splice(0));
          play(0.5); const early = red() || beats.length > 0; play(3); const during = red();
          state.paused = true; const had = beats.length; play(2); const held = beats.length === had; state.paused = false;
          play(8); return { beats: beats.join(), ends: ends.length, early, during, held, after: red() };
        }"""
        for mode, want in (('Shift', '10,9,8,7,6,5,4,3,2,1'), ('Career', '')):
            page = new_page(); open_game(page); start(page, mode)
            got = page.evaluate(FINALE, mode.lower())
            t.check(f'Останні 10 секунд: пульс, червоний час і сигнал кінця ({mode})' if want else "Кінець дня кар'єри без пульсу",
                    got == {'beats': want, 'ends': 1 if want else 0, 'early': False, 'during': bool(want), 'held': True, 'after': False} and not page.errors, str(got))
            page.context.close()

        # --- Повна кабіна: один «дзень», коли всі зайшли. Є вільне місце - тихо
        page = new_page(); open_game(page); page.click('#btnStartShift')
        got = page.evaluate("""() => {
          const sh = state.shafts[0], cap = BRAND_MAP[sh.brandId].weightCap, light = Object.keys(ARCHETYPES).find(a => ARCHETYPES[a].weight === 1), out = [];
          state.breakdownRngs = state.breakdownRngs.map(() => () => 1); state.passengerTimeline.takeUntil(SHIFT_DURATION);
          let dings = 0, inside = 0; sfx.cabFull = () => { dings++; inside = state.walkers.filter(w => w.isBoarding).length; };
          for (const people of [cap - 1, cap, cap + 1]) {
            state.waitingByFloor.forEach(q => q.splice(0)); state.walkers = []; state.walkingIds.clear();
            Object.assign(sh, { y: 1, state: 'idle', queue: [], passengers: [], doorProgress: 0 }); dings = 0;
            for (let i = 0; i < people; i++) state.waitingByFloor[1].push({ id: 9000 + i, arch: light, fromFloor: 1, toFloor: 8, patience: 30, maxPatience: 30, bobPhase: 0 });
            arriveAtFloor(sh, 1); const early = dings; let low = 0;
            for (let i = 0; i < 120; i++) { updateGame(1 / 60); low = Math.max(low, sh.springOffset); }
            out.push([early, dings, inside, low > 0.3]);
          }
          Object.assign(sh, { y: 1, state: 'idle', queue: [], passengers: [] }); dings = 0; // повну кабіну одразу перетягнули
          for (let i = 0; i < cap; i++) state.waitingByFloor[1].push({ id: 9100 + i, arch: light, fromFloor: 1, toFloor: 8, patience: 30, maxPatience: 30, bobPhase: 0 });
          arriveAtFloor(sh, 1); dispatchShaftToFloor(0, 6, true); for (let i = 0; i < 90; i++) updateGame(1 / 60);
          out.push(dings);
          return out; }""")
        t.check('Повна кабіна дзенькає один раз і осідає, напівпорожня - ні', got == [[0, 0, 0, False], [0, 1, 0, True], [0, 1, 0, True], 0] and not page.errors, str(got + page.errors))

        # --- Угорі лише час і рахунок. Множники спливають у будинку й зникають самі
        got = page.evaluate("""() => {
          const top = () => document.getElementById('hudPanel').innerText, out = [], sh = state.shafts[0];
          const ride = (fast, combo) => {
            state.popups = []; state.combo = combo; sh.cleanRunDelivered = 0; state.waitingByFloor.forEach(q => q.splice(0));
            Object.assign(sh, { y: 5, state: 'idle', queue: [], passengers: [{ id: 9200, arch: 'manager', fromFloor: 1, toFloor: 5, patience: fast ? 30 : 5, maxPatience: 30, bobPhase: 0 }] });
            arriveAtFloor(sh, 5); updateHUD(true); render();
            out.push([state.popups.filter(p => p.bonus).map(p => p.text).join(), top().includes('×')]);
          };
          ride(true, 1); ride(true, 5); ride(false, 1);
          state.popups = []; startOsbbEvent({ ...OSBB_EVENTS[2], startsAt: state.timeElapsed, endsAt: state.timeElapsed + 15 });
          out.push([state.popups.map(p => p.text).join(), top().includes('×')]); clearActiveEvent();
          for (let i = 0; i < 120; i++) updateGame(1 / 60);
          out.push(state.popups.filter(p => p.bonus).length);
          // Найбільший стос написів під самим дахом: доки живе, за край не вилітає, рядки не злипаються
          state.popups = []; state.combo = 5; state.waitingByFloor.forEach(q => q.splice(0));
          Object.assign(sh, { y: 8, state: 'idle', queue: [], cleanRunDelivered: 2, passengers: [{ id: 9201, arch: 'vip', isVip: true, fromFloor: 1, toFloor: 8, patience: 30, maxPatience: 30, bobPhase: 0 }] });
          arriveAtFloor(sh, 8); const ys = state.popups.map(p => p.y).sort((a, b) => a - b);
          out.push([ys.length, ys.every((y, i) => !i || y - ys[i - 1] >= 20), state.popups.every(p => p.y - POPUP_RISE * p.maxLife >= 10)]);
          return out; }""")
        t.check('Угорі лише час і рахунок, а множники спливають біля ліфта й зникають',
                got == [['Комбо ×1,25', False], ['Комбо ×2', False], ['', False], ['Чайові ×1,5', False], 0, [4, True, True]] and not page.errors, str(got + page.errors))

        # --- Кнопка звуку: три стани, вибір переживає перезавантаження, старе «без звуку» діє
        page.click('#btnPause'); label = lambda: page.inner_text('#muteLabel').strip(); seen = [label()]
        for _ in range(3): page.click('#btnMute'); seen.append(label())
        page.click('#btnMute'); page.reload(wait_until='load')
        kept = page.evaluate('[sfx.muted, music.off]')
        page.evaluate("() => { localStorage.removeItem(LS_MUSIC); lsSet(LS_MUTE, '1'); }"); page.reload(wait_until='load')
        old = page.evaluate('[sfx.muted, music.off]')
        t.check('Музику можна вимкнути окремо від звуків', seen == ['Звук є', 'Без музики', 'Без звуку', 'Звук є'] and kept == [False, True] and old == [True, False], f'{seen} {kept} {old}')
        page.context.close()

        # --- Шахти відкриваються по одній
        tap_shaft = lambda s, f: page.touchscreen.tap(*page.evaluate("([s, f]) => { const r = canvas.getBoundingClientRect(), c = getCabCenter(s, f); return [r.left + c.x, r.top + c.y]; }", [s, f]))
        settle = "() => { for (let i = 0; i < 90; i++) updateGame(1 / 60); }"
        opened = 'state.shafts.filter(s => !s.locked).length'
        for vp in (SMALL, PHONE, {'width': 412, 'height': 915}, {'width': 1280, 'height': 720}):
            for mode, prices in (('Shift', [80, 200]), ('Career', [100, 450])):
                page = new_page(viewport=vp); open_game(page); page.click(f'#btnStart{mode}')
                label = f'{mode}, {vp["width"]}×{vp["height"]}'
                bad = []
                if page.evaluate(f'{opened} !== 1 || getShaftW(2) !== 0 || getShaftW(1) < 28'): bad.append('старт не з однієї шахти')
                page.evaluate('() => { state.coins = getNextShaftOffer().cost - 1; }'); tap_shaft(1, 4)
                if page.evaluate(f'{opened} !== 1'): bad.append('відкрилася без грошей')
                for i, price in enumerate(prices):
                    page.evaluate('p => { state.coins = p; }', price); tap_shaft(i + 1, 4); tap_shaft(i + 1, 4)
                    if page.evaluate(f'{opened} !== {i + 2} || state.coins !== 0'): bad.append(f'шахта {i + 2} не відкрилася за {price}')
                    if page.evaluate(f'state.shafts[{i + 1}].brandId !== null'): bad.append(f'шахта {i + 2} не порожня')
                    page.evaluate("s => { shaftUnlockedAt = -Infinity; state.shafts[s].brandId = 'sovlift'; }", i + 1); page.evaluate(settle)
                    if page.evaluate(f'Math.abs(getShaftX(2) + getShaftW(2) + 7 - layout.w) > 0.5 || Math.abs(getShaftW(0) - getShaftW({i + 1})) > 0.5'): bad.append(f'шахти стали нерівно після {i + 2}-ї')
                    for s in range(i + 2):
                        page.evaluate("s => { const sh = state.shafts[s]; sh.y = 1; sh.state = 'idle'; sh.queue = []; sh.blackoutPaused = false; }", s); tap_shaft(s, 6)
                        if page.evaluate(f'state.shafts[{s}].queue[0] !== 6'): bad.append(f'дотик не керує шахтою {s + 1} з {i + 2}')
                if page.evaluate('getNextShaftOffer() !== null'): bad.append('пропонує зайву шахту')
                t.check(f'Шахти відкриваються по одній, екран зсувається ({label})', not bad and not page.errors, ', '.join(bad + page.errors))
                page.context.close()
        for vp in (SMALL, PHONE, {'width': 412, 'height': 915}, {'width': 1280, 'height': 720}):
            page = new_page(viewport=vp, manual=False); open_game(page); page.click('#btnStartShift'); page.wait_for_timeout(200)
            page.evaluate("() => { const r = render; window.__widths = []; render = () => { r(); window.__widths.push(Math.round(getShaftW(0))); }; state.coins = 1000; }")
            tap_shaft(1, 4); page.wait_for_timeout(150); tap_shaft(2, 4); page.wait_for_timeout(850)
            seen = page.evaluate('new Set(window.__widths).size')
            t.check(f'Екран зсувається плавно, подвійний дотик купує одну шахту ({vp["width"]}×{vp["height"]})', seen > 6 and page.evaluate('state.coins >= 920 && state.shafts[2].locked && !shaftSlide && state.shafts[1].state === "idle"'), f'різних положень: {seen}')
            page.context.close()
        # --- Нова шахта порожня: ліфт у неї купують окремо, дотиком до неї, кнопкою під нею або в магазині
        for mode, price in (('Shift', 40), ('Career', 80)):
            page = new_page(viewport=SMALL); open_game(page); page.click(f'#btnStart{mode}'); bad = []
            empty = 'state.shafts[1].brandId === null && !state.shafts[1].locked'
            page.evaluate("() => { stopCoach(); state.breakdownRngs = state.breakdownRngs.map(() => () => 1); state.coins = getNextShaftOffer().cost + 500; }"); tap_shaft(1, 4); page.evaluate(settle)
            tap_shaft(1, 4)
            if not page.evaluate(f'{empty} && state.coins === 500'): bad.append('швидкий дотик слідом купив і ліфт')
            page.evaluate("() => { shaftUnlockedAt = -Infinity; state.coins = getNextLiftOffer(1).cost - 1; updateHUD(); dispatchShaftToFloor(1, 5); }"); tap_shaft(1, 4)
            if not page.evaluate(f"{empty} && state.shafts[1].state === 'idle' && !state.shafts[1].queue.length && toastContainer.textContent === 'На СовЛіфт бракує 1 ₴'"): bad.append('без грошей: ' + page.inner_text('#toastContainer'))
            if page.inner_text('[data-buy-next="1"]').split('\n')[-2:] != ['СовЛіфт', f'{price} ₴']: bad.append('кнопка: ' + page.inner_text('[data-buy-next="1"]'))
            page.evaluate("() => { state.waitingByFloor[1] = [{ id: 9001, arch: 'manager', fromFloor: 1, toFloor: 5, patience: 27, maxPatience: 27, bobPhase: 0 }]; for (let i = 0; i < 120; i++) { updateGame(1 / 60); render(); } }")
            if not page.evaluate("state.waitingByFloor[1].some(p => p.id === 9001) && !state.shafts[1].passengers.length"): bad.append('у порожню шахту хтось сів')
            page.evaluate('p => { state.coins = p; }', price); tap_shaft(1, 6)
            if not page.evaluate(f"{empty} && state.coins > 0 && toastContainer.textContent.includes('+ Ліфт')"): bad.append('дотик угорі шахти купив ліфт')
            page.evaluate("() => { triggerBreakdown(state.shafts[0]); }"); tap_shaft(0, 1); tap_shaft(1, 1)
            if not page.evaluate(empty): bad.append('серія ударів під час ремонту купила ліфт')
            page.wait_for_timeout(650); tap_shaft(1, 1); tap_shaft(1, 1)
            if not page.evaluate("state.shafts[1].brandId === 'sovlift' && state.coins === 0 && state.shafts[1].state === 'idle' && !state.shafts[1].queue.length"): bad.append('дотик до порожньої шахти не поставив ліфт або відразу його відправив')
            page.wait_for_timeout(550); tap_shaft(1, 6); page.evaluate('updateGame(1 / 60)')
            if not page.evaluate("state.shafts[1].targetFloor === 6"): bad.append('новий ліфт не слухається')
            t.check(f'Нова шахта порожня, ліфт у неї купують окремо ({mode})', not bad and not page.errors, '; '.join(bad + page.errors))
            page.context.close()
        page = new_page(); open_game(page); page.click('#btnStartShift'); page.evaluate('() => { stopCoach(); state.coins = 80; }'); page.evaluate('unlockShaft(1)'); page.evaluate(settle)
        page.evaluate("() => { shaftUnlockedAt = -Infinity; state.coins = 110; updateHUD(); }"); page.click('#btnShop'); page.click('#shopTabLifts')
        shown = page.evaluate("[shopSelectedShaft, document.querySelector('[data-shop-shaft=\"1\"] span').textContent, document.querySelectorAll('[data-buy-lift]').length, document.querySelectorAll('#shopBody .is-here').length]")
        page.click('[data-buy-lift="huinyan"]'); page.click('#btnCloseShop')
        t.check('У порожню шахту можна одразу купити кращий ліфт, магазин відкриває саме її', shown == [1, 'Порожня', 5, 0] and page.evaluate("state.shafts[1].brandId === 'huinyan' && state.coins === 0") and not page.errors, str(shown + page.errors))
        dark = page.evaluate("""() => { const out = [], ev = { ...OSBB_EVENTS.find(e => e.id === 'blackout'), startsAt: state.timeElapsed, endsAt: state.timeElapsed + 9 };
          state.shafts[1].brandId = null; startOsbbEvent(ev); out.push(state.activeEvent.genShaftIdx, state.shafts[0].blackoutPaused); render();
          state.coins = 40; out.push(installLift(1, 'sovlift'), state.shafts[1].blackoutPaused); clearActiveEvent(); out.push(state.shafts[1].blackoutPaused); return out; }""")
        t.check('Блекаут: порожня шахта генератора не дістає, а ліфт у ній чекає на світло', dark == [0, False, True, True, False] and not page.errors, str(dark + page.errors))
        page.context.close()
        page = new_page(); open_game(page); page.click('#btnStartCareer')
        page.evaluate('() => { state.coins = 110; unlockShaft(1); state.hearts = 5; state.timeElapsed = CAREER_DAY_DURATION - 0.01; updateGame(0.05); }')
        page.reload(wait_until='load'); page.click('#btnStartCareer'); page.evaluate('() => { state.cardOffer = null; hideCardPicker(); state.paused = false; for (let i = 0; i < 60; i++) { updateGame(1 / 60); render(); } updateCoach(1); }')
        kept = page.evaluate('[state.day, state.shafts.map(s => [s.locked, s.brandId])]')
        page.evaluate("() => { state.shafts[0].totalCarried = 3; endGame(); }")
        t.check('Порожня шахта переживає перерву в кар’єрі й не заважає звіту', kept == [2, [[False, 'sovlift'], [False, None], [True, None]]] and page.is_visible('#gameOverModal') and not page.errors, str([kept, page.errors]))
        page.context.close()

        # --- Шахти в збереженні кар'єри
        page = new_page(); open_game(page); page.click('#btnStartCareer')
        page.evaluate('() => { state.coins = 100; }'); page.click('#btnShop'); page.click('#shopTabLifts'); page.click('#btnBannerUnlock'); page.click('#btnCloseShop'); page.evaluate(settle)
        page.reload(wait_until='load'); page.click('#btnStartCareer')
        t.check('Шахта, куплена в недограний день, скасовується разом із цим днем', page.evaluate(f'{opened} === 1 && state.coins === 0'))
        page.evaluate('() => { state.coins = 100; unlockShaft(1); state.hearts = 5; state.timeElapsed = CAREER_DAY_DURATION - 0.01; updateGame(0.05); }')
        page.reload(wait_until='load'); page.click('#btnStartCareer')
        t.check('Куплена шахта лишається з наступного дня', page.evaluate(f'state.day === 2 && {opened} === 2 && Math.abs(getShaftW(0) - getShaftW(1)) < 0.5'))
        page.evaluate("""() => { const old = JSON.parse(localStorage.getItem(LS_CAREER_SAVE)); old.day = 4;
          old.shafts = [{ brandId: 'otis', locked: false }, { brandId: 'huinyan', locked: false }, { brandId: null, locked: true }];
          localStorage.setItem(LS_CAREER_SAVE, JSON.stringify(old)); }""")
        page.reload(wait_until='load'); page.click('#btnStartCareer')
        t.check('Старе збереження зберігає свої дві шахти', page.evaluate(f'{opened} === 2 && state.shafts[1].brandId === "huinyan" && getNextShaftOffer().shaftIdx === 2 && getNextShaftOffer().cost === 450'))

        crashed = page.evaluate("""() => {
          const bad = [];
          for (const b of [...ELEVATOR_BRANDS, { id: null }]) for (let w = 0; w < 60; w++) {
            state.shafts[1].brandId = b.id; layout.shaftWidths = [100, w, 36];
            try { render(); } catch (e) { bad.push(`${b.id} ${w}: ${e.message}`); }
          }
          state.shafts[1].brandId = 'huinyan'; placeShafts(); return bad; }""")
        t.check('Шахта малюється за будь-якої ширини під час зсуву', not crashed, ', '.join(crashed[:3]))

        # --- Під шахтами фундамент: усе, що вміли нижні блоки, робиться дотиком до самої шахти
        tap_shaft = """([s, f]) => { const r = canvas.getBoundingClientRect(), c = getCabCenter(s, f); return [r.left + c.x, r.top + c.y]; }"""
        def tap(s, f): page.touchscreen.tap(*page.evaluate(tap_shaft, [s, f]))
        page.evaluate('() => { pickDayCard(state.cardOffer[1]); state.breakdownRngs = state.breakdownRngs.map(() => () => 1); }')
        gap = page.evaluate('() => { const bar = document.getElementById("liftBar").getBoundingClientRect(); return [bar.top - canvas.getBoundingClientRect().bottom, innerHeight - bar.bottom - parseFloat(getComputedStyle(document.body).paddingBottom), layout.baseH]; }')
        t.check('Між першим поверхом і пультом лишається фундамент, пульт сягає відступу від панелі браузера', abs(gap[0]) < 1 and abs(gap[1]) < 1 and gap[2] >= 20, str(gap))
        page.evaluate("() => { const s = state.shafts[1]; s.y = 1; s.state = 'moving'; s.targetFloor = 8; s.queue = []; }")
        tap(1, 4); tap(1, 6); queued = page.evaluate('state.shafts[1].queue.join()'); tap(1, 4)
        t.check('Повторний дотик до поверху прибирає зупинку з черги', queued == '4,6' and page.evaluate('state.shafts[1].queue.join()') == '6', queued)
        page.evaluate("() => { const s = state.shafts[1]; s.y = 8; s.state = 'idle'; s.targetFloor = null; s.queue = []; }")
        base = page.evaluate('() => { const r = canvas.getBoundingClientRect(); return [r.left + getCabCenter(1, 1).x, r.bottom - 8]; }')
        page.touchscreen.tap(*base)
        t.check('Дотик до фундаменту не відправляє ліфт', page.evaluate("state.shafts[1].state === 'idle' && !state.shafts[1].queue.length"))
        page.evaluate('() => triggerBreakdown(state.shafts[1])')
        for _ in range(4): tap(1, 8)
        t.check('Зламаний ліфт лагодиться дотиками до кабіни', page.evaluate("state.shafts[1].state === 'idle'"))
        page.evaluate('() => { triggerBreakdown(state.shafts[1]); state.shafts[1].blackoutPaused = true; }')
        for _ in range(4): tap(1, 8)
        t.check('Ремонт працює і під час блекауту', page.evaluate("state.shafts[1].state === 'idle'"))
        page.evaluate("() => { const s = state.shafts[1]; s.blackoutPaused = false; s.y = 4.1; s.state = 'moving'; s.targetFloor = 8; s.queue = [4, 2]; }")
        tap(1, 4)
        t.check('Зупинку прибирає дотик, навіть коли кабіна поруч', page.evaluate('state.shafts[1].queue.join()') == '2')
        page.wait_for_timeout(550)  # одразу після вибору картки дотик шахту не купує
        page.evaluate('() => { state.coins = getNextShaftOffer().cost; }'); tap(2, 4)
        t.check('Третя шахта відкривається дотиком до неї', page.evaluate('!state.shafts[2].locked && state.coins === 0'))

        # --- Нікнейм: доки його немає, видно лише панель ліфта із запитанням. Збережений удруге не питає
        controls = '''() => [...document.querySelectorAll('#startModal button, #startModal input')].filter(el => el.offsetParent && el.id !== 'btnMenuSound').map(el => el.id)'''  # кнопка звуку є завжди, її перевіряє розділ про мелодію меню
        asks, let_in = ['nickAskInput', 'btnNickGo'], []
        for hash_ in ('', '#shift=ABCD&beat=Олег:900', '#hardcore=ABCD', '#career=ABCD'):
            page = new_page(newcomer=True, nick=None); page.goto(url + hash_, wait_until='load')
            if [x for x in page.evaluate(controls) if x not in ('btnTrailer', 'btnClearSeed')] != asks: let_in.append(f'{hash_}: {page.evaluate(controls)}')
            for nick in ('', '   ', '\u200b\u2060', '\u3164\u2800', 'Диспетчер 4721'):
                page.fill('#nickAskInput', nick); page.click('#btnNickGo')
                page.evaluate("() => { for (const go of [() => openModeInfo('shift'), () => openModeInfo('career'), () => startGame('shift')]) go(); }")
                if not (page.evaluate("state.isDemo && !shownMode && !playerNickname && startModal.classList.contains('no-nick') && document.activeElement === nickAskInput") and page.is_visible('#nicknameError')): let_in.append(f'{hash_ or "меню"} {nick!r}'); break
        t.check('Без нікнейма гра не починається, навіть за посиланням друга', not let_in, ', '.join(let_in))
        t.check('Готове ім’я гра відхиляє з поясненням', page.inner_text('#nicknameError') == "Це ім'я роздавала гра, впиши своє", page.inner_text('#nicknameError'))
        t.check('Невдала спроба не губить виклик друга', page.is_visible('#seedChallengeBanner'))
        page.fill('#nickAskInput', 'Оля'); t.check('Щойно нікнейм вписано, підказка зникає', not page.is_visible('#nicknameError'))
        page.evaluate("() => { btnNickGo.click(); }"); opening = page.evaluate("[startModal.className, btnStartCareer.offsetParent !== null, getComputedStyle(startModal).pointerEvents]")
        page.wait_for_timeout(800); shut = page.evaluate("startModal.classList.contains('is-opening') || getComputedStyle(startModal, '::before').content !== 'none'")
        t.check('Двері відчиняються в меню, а другий дотик подвійного нічого там не чіпає', 'is-opening' in opening[0] and 'no-nick' not in opening[0] and opening[1] and opening[2] == 'none' and not shut, str([opening, shut]))
        page.click('#btnStartCareer')
        t.check('З нікнеймом гра починається за кодом друга', page.evaluate('!state.isDemo && state.seed === "ABCD" && playerNickname === "Оля"'))
        page.goto('about:blank'); page.goto(url, wait_until='load'); page.click('#btnStartShift')
        t.check('Збережений нікнейм удруге не питають', page.evaluate('!state.isDemo && playerNickname === "Оля"'))
        page = new_page(newcomer=True, nick=None); page.goto(url, wait_until='load'); page.tap('#nickAsk .paper-title'); focused = page.evaluate('document.activeElement === nickAskInput')
        page.keyboard.type('Оля'); page.keyboard.press('Enter')
        t.check('Дотик до запитання ставить курсор на табло, а «Готово» на клавіатурі теж відчиняє двері', focused and page.evaluate("playerNickname === 'Оля' && document.activeElement !== nickAskInput") and page.evaluate(controls) == ['btnStartShift', 'btnStartCareer'], str(page.evaluate(controls)))
        # Поле на пульті лише міняє нікнейм: стерте повертає попередній
        page = new_page(nick='Оля'); page.goto(url, wait_until='load'); page.fill('#nicknameInput', ''); page.locator('#nicknameInput').blur(); back = page.input_value('#nicknameInput')
        page.fill('#nicknameInput', 'Оленка'); page.keyboard.press('Enter')
        t.check('Стерте поле нікнейма повертає попередній, а «Готово» зберігає новий', back == 'Оля' and page.evaluate("playerNickname === 'Оленка' && lsGet(LS_NICK, '') === 'Оленка' && document.activeElement !== nicknameInput"), back)
        # Хто грав під готовим «Диспетчер 4721», вписує свій нікнейм і нічого не губить
        page = new_page(newcomer=True, nick=None); page.goto(url, wait_until='load')
        page.evaluate("""() => { lsSet(LS_NICK, 'Диспетчер 4721'); lsSet(LS_PLAYED, '1');
          lsSet(LS_LB, JSON.stringify([{ nickname: 'Диспетчер 4721', mode: 'shift', seed: 'AB23', score: 3000, bestLift: '', delivered: 40, cleanTrips: 1, day: 1, ts: 1 }]));
          lsSet(LS_CAREER_SAVE, JSON.stringify({ seed: 'AAAA', day: 6, hearts: 3, coins: 1, score: 1, shafts: [] })); }""")
        page.reload(wait_until='load'); asked = page.evaluate(controls); tell_nick(page, 'Оля'); page.click('#btnStartCareer')
        t.check('Хто грав як «Диспетчер 4721», вписує свій нікнейм, а рекорд і кар’єра лишаються', asked == [*asks, 'btnTrailer'] and page.evaluate("state.mode === 'career' && state.day === 6 && getOwnBest('shift', 'Оля') === 3000"), str(asked))
        bad = []
        for w, h in ((320, 461), (320, 568), (360, 520), (360, 640), (390, 664), (412, 915), (390, 330), (740, 360), (1280, 800)):
            for hash_ in ('', '#career=WXYZ&beat=' + 'Щ' * 16 + ':12900'):
                page = new_page(viewport={'width': w, 'height': h}, newcomer=True, nick=None); page.goto(url + hash_, wait_until='load'); page.evaluate('document.fonts.ready')
                for step in ('', 'підказка'):
                    if step: page.click('#btnNickGo'); page.evaluate('() => { startModal.scrollTop = 0; }')
                    wrong = page.evaluate("""([low, step]) => { const out = [], shown = [...document.querySelectorAll('.menu-title h1, #menuNotice, #nickAsk, #btnTrailer')].filter(el => el.offsetParent).map(el => [el.id || 'назва', el.getBoundingClientRect()]).sort((a, b) => a[1].top - b[1].top);
                      shown.forEach(([id, r], i) => { if (i && r.top < shown[i - 1][1].bottom - 1) out.push(`${id} на ${shown[i - 1][0]}`); if (r.left < 0 || r.right > innerWidth || (!low && r.bottom > innerHeight + 1)) out.push(`${id} за краєм`); });
                      const go = nickAsk.getBoundingClientRect(); if (!low && !step && Math.abs((go.top + go.bottom) / 2 - innerHeight / 2) > innerHeight * 0.13) out.push(`панель не посередині: ${Math.round((go.top + go.bottom) / 2)}`);
                      startModal.scrollTop = 9999; const end = btnNickGo.getBoundingClientRect(); if (end.bottom > innerHeight) out.push('до кнопки не докрутити'); startModal.scrollTop = 0;
                      return out; }""", [h < 600 and bool(hash_) or h < 400, step])
                    if wrong: bad.append(f'{w}×{h} {hash_[:6]} {step}: {wrong}')
                    if shots: page.screenshot(path=str(shots / f'9-nick-{w}x{h}-{hash_[1:5] or "menu"}{"-error" if step else ""}.png'))
                page.context.close()
        t.check('Панель із нікнеймом стоїть посередині й нічого не закриває на всіх екранах', not bad, '; '.join(bad))

        # --- Перша гра: у меню лише «Спринт» і «Кар'єра», решта з'являється, коли гру дограно
        lit = "[...document.querySelectorAll('.menu-dial .is-lit')].filter(el => el.offsetParent).map(el => el.id)"
        two = ['btnStartShift', 'btnStartCareer']; simple = two  # трейлер лишився на екрані з нікнеймом
        page = new_page(newcomer=True, daily=True); page.goto(url, wait_until='load')
        t.check('Зі зміною дня новачок бачив би лише «Їдемо»', page.evaluate(controls) == ['btnStartDaily'] and page.inner_text('#mainStartLabel') == 'Перша зміна'); page.context.close()
        page = new_page(newcomer=True); page.goto(url, wait_until='load')
        seen, notice = page.evaluate(controls), page.is_visible('#menuNotice')
        if shots: page.wait_for_timeout(400); page.screenshot(path=str(shots / '1-menu-first.png'))
        t.check('Новачок бачить у меню лише «Спринт» і «Кар’єру», світиться спринт', seen == simple and not notice and page.evaluate(lit) == ['btnStartShift'], str(seen))
        page.click('#btnStartShift')
        t.check('Новачок одразу починає спринт з уроком', page.evaluate('state.mode === "shift" && !state.dailyDay && Boolean(coach.lesson)'))
        page.evaluate('returnToMenu()'); left = page.evaluate(controls)
        page.reload(wait_until='load'); left += page.evaluate(controls)
        t.check('Недограна перша гра лишає просте меню', left == simple * 2, str(left))
        page.click('#btnStartShift'); page.evaluate('() => { endGame(); returnToMenu(); }'); full = page.evaluate(controls)
        page.reload(wait_until='load')
        t.check('Після першої дограної гри меню відкривається повністю й лишається таким', {*two, 'btnStartLb', 'nicknameInput'} <= set(full) and not {'btnStartDaily', 'btnTrailer'} & set(full) and page.evaluate(controls) == full and not page.is_visible('#menuNotice'), str(full))
        bad = []
        for hash_, btn, run in (('#shift=ABCD&beat=Олег:900', 'btnStartShift', "state.mode === 'shift' && state.duel.score === 900"),
                                ('#career=ABCD&beat=Олег:900', 'btnStartCareer', "state.mode === 'career' && state.careerSlot === 'challenge'")):
            page = new_page(newcomer=True); page.goto(url + hash_, wait_until='load'); seen = page.evaluate(controls)
            if sorted(seen) != sorted(['btnClearSeed', *two]) or page.evaluate(lit) != [btn] or not page.is_visible('#menuNotice'): bad.append(f'{hash_}: {seen}')
            page.click(f'#{btn}')
            if not page.evaluate('!state.isDemo && ' + run): bad.append(f'{hash_}: не та гра')
            page.goto('about:blank'); page = new_page(newcomer=True); page.goto(url + hash_, wait_until='load'); page.click('#btnClearSeed')
            if page.evaluate(controls) != simple or page.is_visible('#menuNotice'): bad.append(f'{hash_}: після відмови {page.evaluate(controls)}')
        t.check('Новачок за посиланням друга бачить запрошення, а кнопка потрібного режиму світиться', not bad, '; '.join(bad))
        bad = []
        for key, value in (('LS_CAREER_SAVE', {'seed': 'AAAA', 'day': 6, 'hearts': 3, 'coins': 1, 'score': 1, 'shafts': []}), ('LS_DAILY', {'day': 20000, 'best': 5, 'streak': 1}),
                           ('LS_LB', [{'nickname': 'Оля', 'mode': 'blitz', 'seed': 'AB23', 'score': 9, 'ts': 1}])):
            page = new_page(newcomer=True); page.goto(url, wait_until='load')
            page.evaluate(f'v => lsSet({key}, JSON.stringify(v))', value); page.reload(wait_until='load')
            if len(page.evaluate(controls)) < 4: bad.append(key)
            page.evaluate(f'() => {{ localStorage.removeItem({key}); }}'); page.reload(wait_until='load')
            if len(page.evaluate(controls)) < 4: bad.append(f'{key}: стерто')
        t.check('Хто вже грав до оновлення, бачить повне меню, навіть якщо зітре кар’єру', not bad, ', '.join(bad))
        page = new_page(newcomer=True); page.add_init_script("Object.defineProperty(window, 'localStorage', { get() { throw new Error('заблоковано'); } })")
        page.goto(url + '#career=ABCD', wait_until='load'); page.click('#btnStartCareer'); locked = page.evaluate(controls)
        page.evaluate('() => { finishLesson(true); state.timeElapsed = CAREER_DAY_DURATION - 0.01; updateGame(0.05); returnToMenu(); }')
        t.check('Меню відкриває й завершений день кар’єри з виклику, навіть без пам’яті браузера', 'btnStartCareer' in page.evaluate(controls) and not page.errors, str([locked, page.errors]))
        bad = []
        for w, h in ((360, 640), (390, 844), (412, 915), (360, 520), (360, 380), (568, 320), (844, 390), (1280, 800)):
            for hash_ in ('', '#career=WXYZ&beat=' + 'Щ' * 16 + ':12900'):
                page = new_page(viewport={'width': w, 'height': h}, newcomer=True); page.goto(url + hash_, wait_until='load'); page.evaluate('document.fonts.ready')
                wrong = page.evaluate('''() => {
                  const box = el => el.getBoundingClientRect(), a = box(menuNotice), b = box(document.querySelector('.menu-console')), out = [];
                  if (a.height && a.bottom > b.top + 1 && a.right > b.left + 1) out.push('оголошення на пульті');
                  const [s, c] = [btnStartShift, btnStartCareer].map(el => { const r = box(el);
                    if (r.width < 96 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || !el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) out.push(el.id);
                    return r; });
                  if (Math.abs((s.left + c.right) / 2 - b.left - b.width / 2) > 2 || Math.abs(s.width - c.width) > 0.5 || s.top !== c.top) out.push('кнопки не рівні або не посередині');
                  return out; }''')
                if wrong: bad.append(f'{w}×{h} {hash_[:6]}: {wrong}')
                if shots and w != 412: page.wait_for_timeout(300); page.screenshot(path=str(shots / f'9-first-{w}x{h}-{hash_[1:5] or "menu"}.png'))
                page.context.close()
        t.check('Меню новачка вміщується на всіх екранах', not bad, '; '.join(bad))

        # --- Меню: дві рівні кнопки, спринт і кар'єра. Виклик друга чекає під кнопкою свого режиму
        bad = []
        for hash_, glow in (('', []), ('#shift=ABCD&beat=Олег:900', ['btnStartShift']), ('#career=ABCD&beat=Олег:900', ['btnStartCareer'])):
            for btn, mode in (('btnStartShift', 'shift'), ('btnStartCareer', 'career')):
                page = new_page(); open_game(page, hash_); shown = page.evaluate("[...document.querySelectorAll('.menu-dial .ride')].filter(el => el.offsetParent).map(el => el.id)")
                glowing = page.evaluate(lit); page.click(f'#{btn}'); got = page.evaluate('[state.mode, state.dailyDay, state.duel ? state.duel.score : 0, state.seed === "ABCD"]')
                duel = glow == [btn]
                if shown != two or glowing != glow or got != [mode, None, 900 if duel else 0, duel]: bad.append(f'{hash_} {btn}: {shown} {glowing} {got}')
                page.context.close()
        t.check('У меню дві кнопки, спринт і кар’єра, і виклик друга грають тією, що світиться', not bad, '; '.join(bad))
        page = new_page(); open_game(page, '#shift=ABCD'); page.click('#btnClearSeed'); clean = page.evaluate(lit) == [] and not page.is_visible('#menuNotice'); page.click('#btnStartShift')
        t.check('Від виклику можна відмовитися й грати свій спринт', clean and page.evaluate('state.seed !== "ABCD" && !state.duel'))
        heads = []
        for btn in two:
            page = new_page(); open_game(page); r = page.locator(f'#{btn}').bounding_box(); page.touchscreen.tap(r['x'] + r['width'] / 2, r['y'] - 10); heads.append(page.is_visible('#modeModal'))
            page.context.close()
        t.check('Дотик до голови мешканця над кнопкою теж відкриває режим', all(heads), str(heads))

        # --- Зі зміною дня велика кнопка запускає виклик друга, а без нього - зміну дня
        started = {}
        for hash_ in ('', '#shift=ABCD&beat=Олег:900', '#career=ABCD&beat=Олег:900'):
            page = new_page(daily=True); open_game(page, hash_); label = page.inner_text('#mainStartLabel'); page.click('#btnStartDaily')
            started[hash_] = [label, *page.evaluate('[state.mode, state.dailyDay > 0, state.duel ? state.duel.score : 0]')]
        t.check('Велика кнопка запускає те, що під нею написано', list(started.values()) == [['Зміна дня', 'shift', True, 0], ['Виклик друга', 'shift', False, 900], ['Виклик друга', 'career', False, 900]], str(started))
        page = new_page(daily=True); open_game(page, '#shift=ABCD'); page.click('#btnClearSeed'); page.click('#btnStartDaily')
        t.check('Від виклику можна відмовитися й грати зміну дня', page.evaluate('state.dailyDay > 0'))
        page = new_page(); open_game(page); page.click('#btnStartCareer')
        page.evaluate('() => { state.day = 6; state.timeElapsed = 5 * CAREER_DAY_DURATION; commitCareerCheckpoint(); saveCareerProgress(); returnToMenu(); }')
        page.tap('#btnStartCareer')
        t.check('Хто продовжує кар’єру, бачить свій день і «Продовжити», а не правила', page.inner_text('#btnModeGo') == 'Продовжити' and not page.is_visible('#modeLines') and 'иждень 2' in page.inner_text('#modeLed'), page.inner_text('#modeModal'))
        gaps = page.evaluate("() => { lsSet(LS_BOOK, JSON.stringify({ day: 9, stars: [2] })); renderModeInfo(); return [modeBook.getClientRects().length, modeBook.getBoundingClientRect().top - modeLed.getBoundingClientRect().bottom]; }")
        t.check('Трудова книжка не торкається рядка з днем', gaps[0] and gaps[1] >= 8, str(gaps))
        page.dblclick('#btnResetCareerSave')
        t.check('«Почати кар’єру заново» перепитує, подвійний дотик не стирає прогрес', page.evaluate('loadCareerSave().day === 6'))
        box = page.locator('#btnResetCareerSave').bounding_box(); x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        for _ in range(8): page.touchscreen.tap(x, y); page.wait_for_timeout(250)
        t.check('Швидка серія дотиків по «Почати кар’єру заново» не стирає кар’єру й не починає гру', page.evaluate('state.isDemo && loadCareerSave().day === 6'))
        page.wait_for_timeout(600); page.click('#btnResetCareerSave'); page.touchscreen.tap(x, y)
        t.check('Друге натискання стирає кар’єру й повертає в меню', page.evaluate('loadCareerSave() === null && state.isDemo') and not page.is_visible('#modeModal'))
        page.wait_for_timeout(450); page.tap('#btnStartCareer')
        t.check('Стерта кар’єра починається з дня 1, і правила знову видно', page.inner_text('#btnModeGo') == 'Їдемо' and page.is_visible('#modeLines') and 'першого тижня' in page.inner_text('#modeLed') and not page.is_visible('#btnResetCareerSave'))

        bad = []
        for hash_, label, gone, kept in (('#shift=WXYZ&beat=Олег:900', "Почати кар'єру заново", 'main', 'challenge'), ('#career=WXYZ&beat=Олег:900', 'Почати виклик заново', 'challenge', 'main')):
            page = new_page(); open_game(page, hash_)
            page.evaluate('''() => { for (const k of [LS_CAREER_SAVE, LS_CAREER_CHALLENGE_SAVE]) lsSet(k, JSON.stringify({ seed: 'WXYZ', day: 6, hearts: 3, coins: 1, score: 1, shafts: [] })); refreshMenu(); }''')
            page.tap('#btnStartCareer'); text = page.inner_text('#btnResetCareerSave')
            page.click('#btnResetCareerSave'); page.wait_for_timeout(600); page.click('#btnResetCareerSave')
            if text != label or page.evaluate('s => loadCareerSave(s)', gone) or not page.evaluate('s => loadCareerSave(s)', kept): bad.append(f'{hash_[:7]}: {text}')
        t.check('Напис на кнопці каже, що саме зітреться: власна кар’єра чи виклик', not bad, ', '.join(bad))

        # --- «Спринт» і «Кар'єра» спершу пояснюють режим, гру починає лише «Їдемо»
        bad = []
        for button, mode, word in (('#btnStartShift', 'shift', '3 хвилини'), ('#btnStartCareer', 'career', 'Прогрес зберігається')):
            page = new_page(); open_game(page); page.tap(button); page.evaluate("document.getElementById('btnModeGo').click()")
            if not page.evaluate('state.isDemo') or not page.is_visible('#modeModal'): bad.append(f'{mode}: гра почалася без згоди')
            if word not in page.inner_text('#modeModal'): bad.append(f'{mode}: немає пояснення')
            page.wait_for_timeout(450); page.tap('#btnModeClose')
            if page.is_visible('#modeModal') or not page.is_visible('#startModal') or not page.evaluate('state.isDemo'): bad.append(f'{mode}: ✕ не повертає до меню')
            page.wait_for_timeout(450); page.tap(button); page.wait_for_timeout(450); page.tap('#btnModeGo')
            if page.is_visible('#modeModal') or page.evaluate('state.isDemo ? null : state.mode') != mode: bad.append(f'{mode}: «Їдемо» не починає гру')
            bad += page.errors
        t.check('Дотик до режиму спершу пояснює його, гра починається після «Їдемо»', not bad, '; '.join(bad))
        page = new_page(); open_game(page, '#shift=ABCD&beat=Олег:900'); page.tap('#btnStartShift'); led = page.inner_text('#modeLed')
        page.evaluate("() => { location.hash = '#career=WXYZ'; }"); page.wait_for_timeout(100); closed = not page.is_visible('#modeModal')
        page.tap('#btnStartCareer')
        t.check('Пояснення режиму показує виклик друга, а нове посилання його закриває', '900' in led and closed and 'друга' in page.inner_text('#modeLed').lower(), led)
        page = new_page(); open_game(page); page.click('#btnStartShift')
        page.evaluate('returnToMenu()'); spot = page.locator('#btnStartShift').bounding_box()
        page.touchscreen.tap(spot['x'] + 60, spot['y'] + 60)
        t.check('Другий дотик подвійного по «Меню» не запускає нову гру', page.evaluate('state.isDemo'))
        page = new_page(daily=True); open_game(page); page.evaluate("() => { playerNickname = 'Гравець'; }")
        top = page.evaluate('''async () => { const out = [], service = LeaderboardService, el = document.getElementById('dailyTop');
          service.isCloud = true;
          for (const records of [[{ score: 900, nickname: '<b>Оля</b>' }, { score: 700, nickname: 'Ілля' }], [{ score: 950, nickname: 'гравець' }], [], null]) {
            service.fetchCloud = async () => records; dailyTop = null; await refreshDailyTop(); out.push(el.classList.contains('hidden') ? '' : el.textContent);
          }
          return out; }''')
        t.check('Оголошення показує рекорд дня зі спільного рейтингу', top == ['Рекорд дня: 900, <b>Оля</b>', 'Рекорд дня: 950, і він твій', '', ''], str(top))

        # --- Кнопки не менші за 44 пікселі, літери не дрібніші за 12, ніщо не виходить за екран
        small = '''(where) => {
          const bad = [], seen = el => el.offsetParent !== null || getComputedStyle(el).position === 'fixed';
          const root = document.getElementById(where), name = el => `${where} ${el.id || el.className || el.tagName}`;
          for (const el of root.querySelectorAll('*')) {
            if (!seen(el) || el.closest('.sr-only')) continue; // текст для читачів екрана на екрані не видно
            const r = el.getBoundingClientRect(), font = parseFloat(getComputedStyle(el).fontSize);
            if (!r.width) continue;
            if ([...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && font < 12) bad.push(`${name(el)}: літери ${font}`);
            if (el.tagName === 'BUTTON' && (el.offsetHeight < 44 || el.offsetWidth < 44)) bad.push(`${name(el)}: ${el.offsetWidth}×${el.offsetHeight}`);
            if (r.left < -1 || r.right > innerWidth + 1) bad.push(`${name(el)}: поза екраном`);
            if (el.tagName === 'BUTTON' && el.scrollWidth > el.clientWidth + 1) bad.push(`${name(el)}: напис не вміщується`);
          }
          return bad; }'''
        for daily, vp in ((d, v) for d in (False, True) for v in (SMALL, PHONE, {'width': 412, 'height': 915})):
            page = new_page(viewport=vp, daily=daily); open_game(page, '#career=WXYZ&beat=Олександр Перший:12900'); page.evaluate('document.fonts.ready')
            page.evaluate('''() => { lsSet(LS_CAREER_SAVE, JSON.stringify({ seed: 'AAAA', day: 128, hearts: 3, coins: 123456, score: 1, shafts: [] })); refreshMenu(); }''')
            bad = page.evaluate(small, 'startModal')
            apart = '''() => document.querySelector('.menu-notice').getBoundingClientRect().bottom <= Math.min(...[...document.querySelectorAll('.menu-console, .menu-console > .led')].filter(el => el.offsetParent).map(el => el.getBoundingClientRect().top)) + 1''' # разом із табло, що стирчить над пультом
            if not page.evaluate(apart): bad.append('оголошення лежить на пульті')
            page.evaluate("() => { const day = getDailyDay() - 2; lsSet(LS_DAILY, JSON.stringify({ day, best: 1, streak: 128 })); refreshMenu(); }")
            page.click('#btnClearSeed'); bad += page.evaluate(small, 'startModal')
            if daily: page.evaluate("() => { const el = document.getElementById('dailyTop'); el.textContent = 'Рекорд дня: 12900, Олександр Перший'; el.classList.remove('hidden'); }")
            if daily and 'Лікарняний береже' not in page.inner_text('#dailyCardDesc'): bad.append('немає напису про лікарняний')
            if daily and not page.evaluate(apart): bad.append('оголошення з лікарняним лежить на пульті')
            if daily and page.evaluate("btnStartLeague.getBoundingClientRect().bottom > document.querySelector('.menu-console').getBoundingClientRect().top + 1"): bad.append('табличка ліги лежить на пульті')
            bad += page.evaluate('''() => ['Є лікарняний на один день', 'Новий лікарняний у понеділок', 'Зіграй зміну дня сьогодні'].filter(s => { menuLed.textContent = s; return menuLed.scrollWidth > menuLed.clientWidth; }).map(s => `табло обрізає «${s}»`)''')
            if page.evaluate('menuLed.scrollWidth > menuLed.clientWidth'): bad.append('табло обрізає напис')
            for mode in ('hardcore', 'shift', 'career'):
                page.evaluate("m => { openModeInfo(m === 'career' ? m : 'shift'); windowTapAt = -Infinity; if (m !== 'career') pickSprintKind(m); }", mode); bad += page.evaluate(small, 'modeModal')
                if page.evaluate('shownMode') != mode: bad.append(f'вікно {mode} не відкрилося')
                if page.evaluate('modeLed.scrollWidth > modeLed.clientWidth'): bad.append(f'табло обрізає напис у вікні {mode}')
                if shots: page.wait_for_timeout(300); page.screenshot(path=str(shots / f'1-mode-{mode}-{vp["width"]}.png'))
            page.evaluate('closeModeInfo()')
            page.evaluate('openTrailer()'); bad += page.evaluate(small, 'trailerModal'); page.evaluate('closeTrailer()')
            page.evaluate('openLeaderboard()'); bad += page.evaluate(small, 'leaderboardModal'); page.evaluate('() => { closeLeaderboard(); lsSet(LS_CAREER_SAVE, ""); }')
            if daily: page.evaluate('openLeague()'); bad += page.evaluate(small, 'leagueModal')
            if daily: page.evaluate("() => { joinLeague('ABCDEF', 'Програмісти третього під'); openLeague(); }"); bad += page.evaluate(small, 'leagueModal'); page.evaluate('() => { lsSet(LS_LEAGUE, ''); closeLeague(); }')
            page.click('#btnStartShift'); page.evaluate('() => { state.coins = 99999; }'); bad += page.evaluate(small, 'hudPanel')
            page.evaluate('() => { startLesson(); updateCoach(0); }'); bad += page.evaluate(small, 'coachCard')
            bad += page.evaluate(small, 'liftBar'); page.click('#btnShop'); bad += page.evaluate(small, 'shopModal'); page.click('#shopTabLifts'); bad += page.evaluate(small, 'shopModal'); page.click('#btnCloseShop')
            page.click('#btnPause'); bad += page.evaluate(small, 'pauseOverlay'); page.click('#btnHelp'); bad += page.evaluate(small, 'tutorialOverlay'); page.click('#btnHelpClose')
            page.evaluate("() => { startGame('career'); state.day = 11; offerDayCards({ today: { day: 10, delivered: 41, earned: 12345, lost: 2 }, healed: true, week: { week: 2, lost: 2, stars: 2, post: null } }); }"); bad += page.evaluate(small, 'eveningModal')
            page.evaluate('() => { eveningModal.classList.add("hidden"); showCardPicker(true); }'); bad += page.evaluate(small, 'cardsModal')
            page.evaluate('() => { state.cardOffer = null; hideCardPicker(); endGame(); }'); page.wait_for_timeout(500); bad += page.evaluate(small, 'gameOverModal')
            page.evaluate("() => { startGame('hardcore', { seed: 'ABCD' }); state.mischiefPlan = MISCHIEFS; state.timeElapsed = 235; updateGame(1 / 60); updateHUD(true); }"); bad += page.evaluate(small, 'hudPanel'); page.click('#btnPause'); bad += page.evaluate(small, 'pauseOverlay')
            page.evaluate("() => { togglePause(); state.lastLost = { arch: 'builder', fromFloor: 8 }; endGame(); }"); page.wait_for_timeout(500); bad += page.evaluate(small, 'gameOverModal')
            t.check(f'Кнопки великі, текст не дрібний, усе на екрані ({vp["width"]}×{vp["height"]}{", зі зміною дня" if daily else ""})', not bad and not page.errors, ', '.join(bad[:8] + page.errors))
            page.context.close()

        # Низький екран (панель браузера, клавіатура) і телефон боком: пульт увесь на екрані, оголошення його не накриває
        for w, h in ((360, 560), (360, 520), (360, 380), (568, 320), (667, 375), (844, 390)):
            page = new_page(viewport={'width': w, 'height': h}); open_game(page, '#career=WXYZ&beat=' + 'Щ' * 16 + ':12900'); page.evaluate('document.fonts.ready')
            page.evaluate('''() => { for (const k of [LS_CAREER_SAVE, LS_CAREER_CHALLENGE_SAVE]) lsSet(k, JSON.stringify({ seed: 'WXYZ', day: 12, hearts: 3, coins: 1, score: 1, shafts: [] })); setIncomingChallenge(incomingChallenge); }''')
            bad = page.evaluate('''() => {
              const bad = [], box = s => document.querySelector(s).getBoundingClientRect(), a = box('.menu-notice'), b = box('.menu-console');
              if (a.height && a.bottom > b.top + 1 && a.right > b.left + 1) bad.push(`оголошення на пульті ${Math.round(a.bottom - b.top)}`);
              for (const id of ['btnStartShift', 'btnStartCareer', 'btnStartLb', 'nicknameInput']) {
                const el = document.getElementById(id), r = el.getBoundingClientRect();
                if (!el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) || r.right > innerWidth || r.bottom > innerHeight) bad.push(id);
              }
              return bad; }''')
            if h != 380: # 380 - це відкрита клавіатура, вікно режиму тоді не відкрити
                for mode, last in (('career', 'btnResetCareerSave'), ('shift', 'modeKinds'), ('hardcore', 'modeKinds')):
                    page.evaluate('m => { if (m !== "career") setIncomingChallenge(null); openModeInfo(m === "career" ? m : "shift"); windowTapAt = -Infinity; if (m === "hardcore") pickSprintKind(m); }', mode)
                    if not page.evaluate("last => [btnModeClose, btnModeGo, document.getElementById(last), ...(shownMode === 'career' ? [btnStartAlbum] : [])].every(el => { const r = el.getBoundingClientRect(); return r.height && r.top >= 0 && r.bottom <= innerHeight && el.contains(document.elementFromPoint(r.left + r.width / 3, r.top + r.height / 2)); })", last): bad.append(f'вікно режиму {mode}')
            t.check(f'Меню вміщується на низькому екрані ({w}×{h})', not bad, ', '.join(bad))
            if shots: page.screenshot(path=str(shots / f'8-menu-{w}x{h}.png'))
            page.context.close()

        # Після програшу у вікні кар'єри разом правила, книжка й альбом з «Нове!»: «Їдемо» має бути на екрані за будь-якої висоти
        bad = []
        for w, heights in ((320, range(480, 700, 8)), (360, range(480, 700, 4)), (412, range(480, 700, 8)), (568, range(320, 470, 4)), (844, range(320, 470, 4))):
            page = new_page(viewport={'width': w, 'height': 700}); open_game(page); page.evaluate('document.fonts.ready')
            page.evaluate('''() => { lsSet(LS_BOOK, JSON.stringify({ day: 34, stars: [3, 3, 3, 3, 3, 3, 0, 0, 0, 0], wins: 0 })); lsSet(LS_ALBUM, JSON.stringify({ rides: {}, photos: ['grandma'], seen: [] })); openModeInfo('career'); }''')
            for h in heights:
                page.set_viewport_size({'width': w, 'height': h})
                if page.evaluate("btnModeGo.getBoundingClientRect().bottom > innerHeight - 6 || btnModeClose.getBoundingClientRect().top < 4 || !btnStartAlbum.offsetHeight"): bad.append(f'{w}×{h}')
            page.context.close()
        t.check('Після програшу вікно кар’єри вміщує правила, альбом і «Їдемо» за будь-якої висоти екрана', not bad, ', '.join(bad[:8]))

        # --- Трейлер: картка висить під панеллю нікнейма, у меню її немає, відео вантажиться лише після дотику, вікно вміщується й закривається саме
        for w, h in ((360, 520), (360, 560), (360, 640), (390, 664), (390, 844), (568, 320), (844, 390), (1280, 800)):
            tall = {'width': w, 'height': h} if h > 540 else {'width': 390, 'height': 664}  # на нижчому екрані картки немає: відкриваємо й повертаємо телефон
            page = new_page(viewport=tall, newcomer=True, nick=None); asked = []
            page.on('request', lambda r, asked=asked: asked.append(r.url) if '.mp4' in r.url else None)
            page.add_init_script("HTMLMediaElement.prototype.play = async function () { window.__plays = (window.__plays || 0) + 1; }")  # у Chromium для тестів немає кодека H.264
            page.goto(url, wait_until='load'); page.evaluate('document.fonts.ready')
            bad = page.evaluate('''() => {
              const bad = [], box = s => document.querySelector(s).getBoundingClientRect(), t = box('#btnTrailer'), wall = box('.menu-wall'), hit = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2);
              if (!btnTrailer.contains(hit)) bad.push('картку закрито');
              if (Math.abs(t.left + t.right - wall.left - wall.right) > 2) bad.push('картка не посередині');
              if (t.bottom > innerHeight) bad.push('картка за краєм');
              for (const s of ['#nickAsk', '.menu-title h1']) { const b = box(s); if (b.height && t.left < b.right && b.left < t.right && t.top < b.bottom && b.top < t.bottom) bad.push(`картка на ${s}`); }
              return bad; }''')
            if asked: bad.append('відео просять ще до дотику')
            page.evaluate("() => { trailerVideo.addEventListener('error', e => { if (!window.__fail) e.stopImmediatePropagation(); }, true); }"); page.tap('#btnTrailer'); page.set_viewport_size({'width': w, 'height': h})
            if not page.evaluate("isTrailerOpen() && __plays === 1 && !trailerVideo.muted && trailerVideo.src.includes('trailer.mp4?v=' + TRAILER.version)"): bad.append('дотик не вмикає відео')
            page.keyboard.press('Enter')
            if page.evaluate('__plays') != 1 or page.evaluate('document.activeElement.id') != 'trailerVideo': bad.append('клавіша починає трейлер спочатку')
            bad += page.evaluate('''() => [document.querySelector('.trailer-box'), btnCloseTrailer, trailerVideo].filter(el => { const r = el.getBoundingClientRect(); return !r.width || r.top < 0 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight; }).map(el => `${el.id || el.className} поза екраном`)''')
            if shots: page.screenshot(path=str(shots / f'8-trailer-{w}x{h}.png'))
            page.evaluate("trailerVideo.dispatchEvent(new Event('ended'))")
            if page.evaluate("isTrailerOpen() || trailerVideo.hasAttribute('src')") or not page.is_visible('#startModal'): bad.append('після кінця не повертає в меню')
            page.wait_for_timeout(450); page.evaluate('sfx.setMuted(true)'); page.set_viewport_size(tall); page.tap('#btnTrailer'); page.set_viewport_size({'width': w, 'height': h})
            if not page.evaluate('trailerVideo.muted'): bad.append('без звуку в грі, а трейлер звучить')
            page.evaluate("() => { window.__fail = true; trailerVideo.dispatchEvent(new Event('error')); }")
            if not page.is_visible('#trailerError') or page.evaluate("() => { const r = document.querySelector('.trailer-box').getBoundingClientRect(); return r.top < 0 || r.bottom > innerHeight; }"): bad.append('про невдале завантаження не сказано або напис обрізано')
            page.wait_for_timeout(450); page.click('#btnCloseTrailer')
            if page.evaluate('isTrailerOpen()'): bad.append('✕ не закриває')
            page.set_viewport_size(tall); tell_nick(page, 'Оля')
            if page.is_visible('#btnTrailer'): bad.append('трейлер лишився в меню')
            t.check(f'Трейлер на екрані з нікнеймом ({w}×{h})', not bad and not page.errors, ', '.join(bad + page.errors)); page.context.close()
        size, top = (ROOT / 'video/trailer.mp4').stat().st_size, (ROOT / 'video/trailer.mp4').read_bytes()[:4096]
        t.check('Відео трейлера до 8 МБ і починає грати, не чекаючи кінця файла', size < 8 * 1024 * 1024 and b'moov' in top, f'{size // 1024} КБ')

        # --- Відступ від панелі браузера: на кожному екрані кнопки вищі за неї, а верх не забирає зайвого
        # На iPhone панель лежить поверх низу сторінки. Chromium цього не вміє, тому відступ iPhone (28) підставляємо самі
        for w, h, edge, least in ((393, 650, 28, 28), (360, 640, 28, 27), (360, 640, 16, 16), (375, 547, 28, 19), (412, 780, 16, 16), (844, 340, 28, 10)):
            page = new_page(viewport={'width': w, 'height': h}); open_game(page)
            page.add_style_tag(content=f':root {{ --edge: {edge}px !important; }}')
            low = """([where, least]) => [...document.getElementById(where).querySelectorAll('button, input')].filter(el => {
              const r = el.getBoundingClientRect(), x = r.left + r.width / 2;
              return r.width && r.top < innerHeight && r.bottom > innerHeight - least && !el.closest('.scroll-area, .album-grid') && el.contains(document.elementFromPoint(x, r.top + 5));
            }).map(el => `${where}: ${el.id || el.className} за ${Math.round(innerHeight - el.getBoundingClientRect().bottom)} від низу`)"""
            bad = page.evaluate(low, ['startModal', least])
            for js, where in (("openModeInfo('shift')", 'modeModal'), ('closeModeInfo(); openLeaderboard()', 'leaderboardModal'), ('closeLeaderboard(); openAlbum()', 'albumModal')):
                page.evaluate(js); bad += page.evaluate(low, [where, least])
            page.evaluate("() => { closeAlbum(); startGame('shift'); }"); page.wait_for_timeout(200)
            bad += page.evaluate(low, ['liftBar', least + 3])
            field = page.evaluate('() => ({ top: gameCanvas.getBoundingClientRect().top, below: innerHeight - liftBar.getBoundingClientRect().bottom })')
            if field['below'] < least: bad.append(f'під кнопками лише {field["below"]}')
            if field['top'] > 72: bad.append(f'над будинком {field["top"]}')
            page.click('#btnShop'); bad += page.evaluate(low, ['shopModal', least]); page.click('#btnCloseShop')
            page.click('#btnPause'); bad += page.evaluate(low, ['pauseOverlay', least])
            if page.evaluate('() => innerHeight - pauseOverlay.getBoundingClientRect().bottom') > 0.5: bad.append('під паузою видно щілину')
            page.click('#btnHelp'); bad += page.evaluate(low, ['tutorialOverlay', least]) if h > 400 else []; page.evaluate('btnHelpClose.click()')
            if h > 400: page.evaluate('endGame()'); page.wait_for_timeout(300); bad += page.evaluate(low, ['gameOverModal', least])
            page.evaluate("startGame('hardcore')"); page.wait_for_timeout(200)
            if page.evaluate('() => innerHeight - gameCanvas.getBoundingClientRect().bottom') < least: bad.append('у хардкорі перший поверх біля самого низу')
            t.check(f'Низ екрана вільний від кнопок ({w}×{h}, відступ {edge})', not bad and not page.errors, ', '.join(bad[:8] + page.errors))
            page.context.close()

        # --- Технічні підписи: коди режимів, позначки розробника, зайва англійська
        page = new_page(); open_game(page, '#shift=ABCD')
        seen = [page.inner_text('body')]
        for mode in ('Shift', 'Hardcore', 'Career'):
            page.tap(f'#btnStart{mode.replace("Hardcore", "Shift")}'); seen.append(page.inner_text('#modeModal')); page.evaluate('closeModeInfo()')
            start(page, mode); seen.append(page.inner_text('body'))
            page.click('#btnPause'); seen.append(page.inner_text('#pauseOverlay')); page.click('#btnHelp'); seen.append(page.inner_text('#tutorialOverlay')); page.click('#btnHelpClose'); page.click('#btnResume')
            if mode != 'Hardcore':
                page.evaluate('() => { state.coins = 99999; installLift(0, "otis"); }')
                page.click('#btnShop'); seen.append(page.inner_text('#shopModal'))
                page.click('#shopTabUpgrades'); seen.append(page.inner_text('#shopModal')); page.click('#btnCloseShop')
            page.evaluate("() => { state.score = 900; state.lastLost = { arch: 'courier', fromFloor: 5 }; endGame(); }"); seen.append(page.inner_text('#gameOverModal')); seen.append(re.sub(r'https?://\S+', '', page.evaluate('buildChallengeText(lastEndSummary)')))
            page.evaluate('openAlbum()'); seen.append(page.inner_text('#albumModal')); page.evaluate('closeAlbum()')
            page.click('#btnEndLb'); page.wait_for_selector('#leaderboardList .truncate'); seen.append(page.inner_text('#leaderboardModal'))
            page.evaluate('() => { closeLeaderboard(); returnToMenu(); }')
        tech = sorted(set(re.findall(r'#(?:shift|blitz|hardcore|career|[A-Z0-9]{4})\S*|2\.5D|Trade\S*|\bLED\b|\bMVP\b|\bMAX\b|eView|Локально|Хмара|Демо\S*|undefined|NaN|\bnull\b', '\n'.join(seen))))
        t.check('На екранах немає технічних підписів', not tech, ', '.join(tech))
        # Справжніх торгових марок гравець не бачить ніде, зокрема в тексті виклику й у старих записах рейтингу
        page.evaluate("() => { state.shafts[0].brandId = 'kone'; lsSet('liftrush_safe_v6', '1'); endGame(); }"); seen.append(page.evaluate('buildChallengeText(lastEndSummary)'))
        page.evaluate('''() => { lsSet(LS_LB, JSON.stringify(['Otis Gen3', 'OT1S Gen3', 'Schindler 5500', 'Schindl3r 5500', 'KONE DX', 'K0NE DX', '<b>x</b>']
          .map((bestLift, i) => ({ nickname: 'Гравець' + i, mode: 'shift', seed: 'AB23', score: 900 - i, bestLift, delivered: 40, cleanTrips: 10, day: 1, ts: i + 1 })))); openLeaderboard('shift'); }''')
        page.wait_for_selector('text=Гравець0'); rows = page.inner_text('#leaderboardList'); seen.append(rows)
        brands = sorted(set(re.findall(r'(?i)\b(?:otis|ot1s|schindl[e3]r|k[o0]ne)\b|цензура', '\n'.join(seen))))
        t.check('На екранах немає справжніх марок ліфтів і перемикача назв', not brands and page.locator('#chkSafeNames').count() == 0, ', '.join(brands))
        t.check('Старі записи рейтингу показують нинішні назви ліфтів', all(rows.count(n) == 2 for n in ('Вжух Про', 'Шеф-700', 'Сяйво Люкс')) and '<b>x</b>' in rows, rows)

        # --- Звертання: лише на «ти». Дивимося самі файли, бо частину текстів видно тільки в рідкісну мить
        formal = []
        for f in [ROOT / 'index.html', *sorted((ROOT / 'js').glob('*.js'))]:
            text = re.sub(r'<!--.*?-->|/\*.*?\*/|(?<!:)//[^\n]*', '', f.read_text(encoding='utf-8'), flags=re.S)
            formal += [f'{f.name}: {w}' for w in re.findall(r"(?i)\b(?:ви|вас|вам|вами|ваш\w*|[\w']+(?:іть|йте|ьте)(?:ся)?)\b", text) if w.lower() != 'навіть']
        t.check('Гра звертається до гравця лише на «ти»', not formal, ', '.join(formal))

        # --- Урок і підказки: __frame - один кадр справжнього циклу, час рухає тест
        page = new_page(); page.goto(url + '#shift=ABCD', wait_until='load')
        page.click('#btnStartShift')
        page.evaluate("""() => {
          window.play = sec => { for (let i = 0; i < sec * 60; i++) window.__frame((window.__ts = (window.__ts || performance.now()) + 1000 / 60)); };
          window.spot = () => { const g = coach.target, r = canvas.getBoundingClientRect(), c = getCabCenter(g.shaftIdx, g.floor); return [r.left + c.x, r.top + c.y]; };
          state.breakdownRngs = state.breakdownRngs.map(() => () => 1); play(5); }""")
        t.check('Урок: час стоїть, доки гравець не зробив хід', page.evaluate('state.timeElapsed < 0.1 && Boolean(coach.target)'), str(page.evaluate('state.timeElapsed')))
        for _ in range(8):  # перший пасажир: забрати й відвезти, завжди торкаючись підсвіченого місця
            if page.evaluate('!coach.lesson'): break
            if page.evaluate('Boolean(coach.target)'): page.touchscreen.tap(*page.evaluate('spot()'))
            page.evaluate('play(3)')
        t.check('Урок: дотики до підсвіченого привозять першого пасажира', page.evaluate('!coach.lesson && state.delivered > 0 && lsGet(LS_TUT, "") === "1"'))
        page.evaluate('() => { state.coins = 0; coach.gap = 0; coach.note = null; coach.hint = null; state.waitingByFloor.forEach(q => q.splice(0)); state.coins = 5000; play(0.1); }')
        t.check('Підказка: вистачає на нову шахту', page.inner_text('#coachTitle') == 'Вистачає на нову шахту', page.inner_text('#coachTitle'))
        opened = page.evaluate('state.shafts.filter(s => !s.locked).length')
        page.click('#btnCoachAction')
        t.check('Кнопка підказки відкриває шахту', page.evaluate('state.shafts.filter(s => !s.locked).length') == opened + 1)
        page.evaluate('() => { state.shafts.forEach(s => { if (!hasLift(s)) { s.locked = false; s.brandId = "sovlift"; } }); placeShafts(); state.waitingByFloor.forEach(q => q.splice(0)); coach.gap = 0; play(0.1); }')
        t.check('Підказка: вистачає на кращий ліфт', page.inner_text('#coachTitle') == 'Вистачає на кращий ліфт', page.inner_text('#coachTitle'))
        weakest = page.evaluate('coach.hint.shaftIdx'); lit = page.evaluate('[...document.querySelectorAll(".buy.is-hinted")].map(b => +b.dataset.buyNext)')
        t.check('Підказка про ліфт показує на кнопку під цією шахтою, магазину не відкриває', lit == [weakest] and not page.is_visible('#btnCoachAction') and not page.evaluate('state.paused'), str(lit))
        page.click(f'[data-buy-next="{weakest}"]')
        page.evaluate('() => { coach.gap = 0; state.waitingByFloor.forEach(q => q.splice(0)); play(0.1); }')
        t.check('Після покупки підказка про ліфт більше не з’являється', page.evaluate('coach.hints.lift === HINT_MAX_SHOWS && !(coach.hint && coach.hint.id === "lift")'))
        page.evaluate('() => { coach.hints = {}; coach.shownNow.clear(); coach.hint = null; coach.gap = 0; state.shafts[0].y = 4.5; triggerBreakdown(state.shafts[0]); play(0.1); }')
        t.check('Підказка: ліфт зламався', page.inner_text('#coachTitle') == 'Ліфт зламався', page.inner_text('#coachTitle'))
        cab = page.evaluate('() => { const r = canvas.getBoundingClientRect(), c = getCabCenter(0, 4.4); return [r.left + c.x, r.top + c.y]; }')
        for _ in range(page.evaluate('state.shafts[0].brokenClicksNeeded') + 2): page.touchscreen.tap(*cab)
        t.check('Зайві дотики одразу після ремонту не відправляють ліфт', page.evaluate('state.shafts[0].state === "idle" && !state.shafts[0].queue.length'))
        page.wait_for_timeout(700); page.touchscreen.tap(*cab)
        t.check('Дотик до кабіни, що застрягла між поверхами, рушає її', page.evaluate('state.shafts[0].queue[0] === 4'), str(page.evaluate('[state.shafts[0].state, state.shafts[0].queue]')))
        page.click('#btnPause'); page.click('#btnRestartFromPause'); page.wait_for_timeout(600); page.click('#btnRestartFromPause')
        t.check('Нова зміна починається без старої підказки', not page.is_visible('#coachCard'))
        # Порядок і час підказок: __hint ставить потрібну мить і дає грі секунду
        page = new_page(); open_game(page); page.click('#btnStartCareer')
        page.evaluate("""() => { window.__tick = sec => { for (let i = 0; i < sec * 30; i++) updateCoach(1 / 30); };
          window.__hint = ({ coins, lifts, hints = {}, idle = 0, gap = 0, mode = 'career' }) => {
            state.mode = mode; state.coins = coins; state.waitingByFloor.forEach(q => q.splice(0));
            state.shafts.forEach((s, i) => { s.locked = !lifts[i]; s.brandId = lifts[i] || 'sovlift'; s.state = 'idle'; s.queue = []; });
            Object.assign(coach, { lesson: null, note: null, hint: null, gap, idleMoney: idle, hints }); coach.shownNow.clear();
            __tick(1); updateLiftBar(); return coach.hint && coach.hint.id; };
          window.__hintAgain = coins => { state.coins = coins; Object.assign(coach, { hint: null, gap: 0, hints: {} }); coach.shownNow.clear(); __tick(1); updateLiftBar(); return coach.hint && coach.hint.id; };
          window.__lit = () => [...document.querySelectorAll('#liftBar .is-hinted')].map(b => b.id || b.dataset.buyNext).join(); }""")
        order = page.evaluate("""() => { const old = 'sovlift', eco = 'huinyan', done = { lift: 2 };
          return [__hint({ coins: 5000, lifts: [old] }), __hint({ coins: 5000, lifts: [old, old] }), __hint({ coins: 5000, lifts: [old, old], mode: 'shift' }), __hint({ coins: 5000, lifts: [eco, old], hints: done })]; }""")
        t.check('Підказки радять купувати по черзі: друга шахта, кращий ліфт, третя шахта', order == ['shaft1', 'lift', 'lift', 'shaft2'], str(order))
        money = page.evaluate("""() => { const eco = ['huinyan', 'huinyan', 'huinyan'], done = { lift: 2 };
          return [__hint({ coins: 950, lifts: eco, hints: { ...done, upgrade: 2 } }), __hint({ coins: 950, lifts: eco, hints: { ...done, upgrade: 2 }, idle: 12 }), __lit(),
            __hint({ coins: 200, lifts: eco, hints: done }), __lit(), __hint({ coins: 200, lifts: eco, hints: done, mode: 'shift' }), __lit()]; }""")
        t.check('Гроші лежать без діла: блимає кнопка ліфта, а в кар’єрі ще й кнопка апгрейдів', money == [None, 'spend', '0', 'upgrade', 'btnShop', None, ''], str(money))
        early = page.evaluate("() => { const seen = [__hint({ coins: 300, lifts: ['sovlift', 'sovlift'], hints: { lift: 2 }, idle: 20 })]; state.shafts[1].blackoutPaused = true; triggerBreakdown(state.shafts[1]); __tick(0.1); seen.push(coach.hint && coach.hint.id); state.shafts[1].blackoutPaused = false; return seen; }")
        t.check('Хто ще не купував кращого ліфта, не чує про «іще кращий», а про поломку гра каже й у блекаут', early == [None, 'broken'], str(early))
        empty = page.evaluate("""() => { const seen = [__hint({ coins: 5000, lifts: ['sovlift', 'sovlift'] })];
          state.shafts[1].brandId = null; seen.push(__hintAgain(5000), __lit(), __hintAgain(0)); state.shafts[1].brandId = 'sovlift'; __tick(0.1); seen.push(coach.hint && coach.hint.id, coach.hints.empty); return seen; }""")
        t.check('Поки шахта порожня, гра радить лише ліфт у неї, вистачає грошей чи ні', empty == ['lift', 'empty', '1', 'empty', None, 2], str(empty))
        again = page.evaluate("""() => { const seen = [__hint({ coins: 100, lifts: ['sovlift'] })]; coach.hint = null; coach.gap = 0; __tick(20); seen.push(coach.hint && coach.hint.id); __tick(12); seen.push(coach.hint && coach.hint.id, coach.hints.shaft1); return seen; }""")
        t.check('Про шахту гра нагадує вдруге тієї самої зміни, але не одразу', again == ['shaft1', None, 'shaft1', 2], str(again))
        broken = page.evaluate("""() => { const seen = [__hint({ coins: 100, lifts: ['sovlift'] })]; triggerBreakdown(state.shafts[0]); __tick(0.1); seen.push(coach.hint.id, coach.hints.shaft1);
          state.shafts[0].state = 'idle'; __tick(3); seen.push(coach.hint.id);
          coach.hints = {}; coach.shownNow.clear(); coach.hint = null; coach.note = { ...LESSON_TEXTS.done(true), ttl: 5 }; triggerBreakdown(state.shafts[0]); __tick(0.1); seen.push(coach.hint.id); return seen; }""")
        t.check('Поломка не чекає черги, а перервана підказка повертається', broken == ['shaft1', 'broken', 0, 'shaft1', 'broken'], str(broken))
        alone = page.evaluate("""() => { const who = (id, fromFloor, toFloor) => ({ id, arch: 'manager', fromFloor, toFloor, patience: 20, maxPatience: 27, bobPhase: 0 });
          state.shafts[0].state = 'idle'; state.shafts[0].passengers = []; state.shafts[0].queue = []; state.waitingByFloor.forEach(q => q.splice(0));
          state.waitingByFloor[3].push(who(1, 3, 8), who(2, 3, 1)); state.waitingByFloor[6].push(who(3, 6, 1)); startLesson(); return getLessonStep().target.floor; }""")
        t.check('Урок починає з пасажира, який чекає сам', alone == 6, str(alone))
        bad = []
        for w in (360, 375, 390, 412):
            page.set_viewport_size({'width': w, 'height': 700})
            bad += page.evaluate("""() => { const cards = [], bad = [];
              for (const make of Object.values(LESSON_TEXTS)) for (const arg of [true, false, 8]) { const text = make(arg); if (!/true|false/.test(text.title)) cards.push([text, null, make === LESSON_TEXTS.done ? '✕' : 'Пропустити']); }
              for (const h of Object.values(HINT_TEXTS)) for (const mode of ['shift', 'hardcore', 'career']) cards.push([{ ...h, ...h[mode] }, h.btn, '✕']);
              for (const [text, btn, close] of cards) { coach.cardKey = null; renderCoachCard(text, btn, close);
                if ([coachTitle, coachDesc].some(el => el.getBoundingClientRect().height > parseFloat(getComputedStyle(el).lineHeight) * 1.5)) bad.push(`${innerWidth}: ${text.desc}`); }
              return [...new Set(bad)]; }""")
        t.check('Картки уроку й підказок займають два рядки й не накривають восьмий поверх більше, ніж треба', not bad and not page.errors, '; '.join(bad + page.errors))
        page = new_page(); open_game(page); page.click('#btnStartShift')
        page.evaluate('() => { for (let i = 0; i < 1200; i++) window.__frame((window.__ts = (window.__ts || performance.now()) + 1000 / 60)); }')
        t.check('Хто вже вчився раніше, не бачить ні уроку, ні підказок', page.evaluate('state.timeElapsed > 10') and not page.is_visible('#coachCard'))
        page.evaluate("""() => { const s = state.shafts[0]; s.state = 'idle'; s.queue = []; s.y = 3; state.waitingByFloor[3] = [{ id: 9999, arch: 'manager', fromFloor: 3, toFloor: 5, patience: 20, maxPatience: 27, bobPhase: 0 }]; }""")
        page.touchscreen.tap(*page.evaluate('() => { const r = canvas.getBoundingClientRect(), c = getCabCenter(0, 3); return [r.left + c.x, r.top + c.y]; }'))
        t.check('Дотик до кабіни, що стоїть, відчиняє двері', page.evaluate('state.shafts[0].passengers.some(p => p.id === 9999)'))
        page.click('#btnPause'); page.click('#btnHelp'); page.click('#btnHelpLesson')
        t.check('Урок можна пройти ще раз зі шпаргалки', page.evaluate('Boolean(coach.lesson) && !state.paused') and not page.is_visible('#pauseOverlay'))
        page.evaluate("() => { state.shafts[0].state = 'idle'; state.shafts[0].queue = []; state.shafts[0].passengers = []; state.coins = 1000; for (let i = 0; i < 60; i++) window.__frame(window.__ts += 1000 / 60); }")
        held = page.evaluate('lessonHoldsTime()'); tap(1, 4)
        page.evaluate('() => { for (let i = 0; i < 60; i++) window.__frame(window.__ts += 1000 / 60); }')
        t.check('Шахта, куплена під час уроку, розсувається одразу разом із кнопками', held and page.evaluate('lessonHoldsTime() && !shaftSlide && !state.shafts[1].locked && getShaftW(1) === getShaftW(0) && !liftBtns[1].classList.contains("hidden")'), str(page.evaluate('[lessonHoldsTime(), layout.shaftWidths]')))

        # --- Збереження кар'єри
        page = new_page(); open_game(page)
        page.click('#btnStartCareer')
        page.evaluate('() => { state.day = 6; state.timeElapsed = 5 * CAREER_DAY_DURATION; state.coins = 2222; state.score = 5000; commitCareerCheckpoint(); saveCareerProgress(); }')
        page.reload(wait_until='load')
        t.check('Після перезавантаження власна кар’єра не вважається викликом', not page.is_visible('#seedChallengeBanner'))
        t.check('Кнопка «Кар’єра» готова продовжити, а числа на пульт не виносить', page.evaluate('getCareerStartPlan().save.day === 6 && getMenuLedLines().includes("Кар\'єра чекає на тебе")') and not re.search(r'\d', page.inner_text('.menu-dial')), page.inner_text('.menu-dial'))
        page.click('#btnStartCareer')
        t.check('Кар’єра продовжується з того самого дня', page.evaluate('state.day === 6 && state.coins === 2222 && state.score === 5000'))

        save_before = page.evaluate('localStorage.getItem(LS_CAREER_SAVE)')
        open_game(page, '#shift=ABCD&beat=Олег:900')
        page.click('#btnStartCareer')
        t.check('Код спринту в адресі не чіпає кар’єру', page.evaluate('state.day === 6 && state.careerSlot === "main"'))
        open_game(page, '#career=WXYZ&beat=Олег:900')
        t.check('Оголошення попереджає, що виклик іде окремо', 'тиждень 2, понеділок' in page.inner_text('#challengeNote'), page.inner_text('#challengeNote'))
        page.click('#btnStartCareer')
        page.evaluate('() => { state.day = 3; state.timeElapsed = 2 * CAREER_DAY_DURATION; commitCareerCheckpoint(); saveCareerProgress(); }')
        t.check('Виклик друга не затирає власну кар’єру', page.evaluate('localStorage.getItem(LS_CAREER_SAVE)') == save_before)
        page.reload(wait_until='load')
        t.check('Виклик теж можна продовжити', page.evaluate('getCareerStartPlan().save.day === 3'))
        page.click('#btnStartCareer')
        t.check('У продовженому виклику лишається суперник', page.evaluate('state.day === 3 && state.duel && state.duel.nick === "Олег"'))
        page.evaluate('() => { state.hearts = 1; handleLostPassenger(0, 0, { arch: "courier", fromFloor: 5 }); }')
        page.click('#btnFiredNext'); page.click('#btnPlayNewSeed')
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
        page.evaluate("() => { state.coins += 500; state.score += 900; unlockShaft(1); }")
        page.reload(wait_until='load')
        page.click('#btnStartCareer')
        t.check('Покупка й перезавантаження посеред дня теж не зберігають заробіток',
                page.evaluate('state.coins === 300 && state.score === 1000 && state.shafts[1].locked'))
        page.evaluate("() => { pickDayCard(state.cardOffer[1]); state.breakdownRngs = state.breakdownRngs.map(() => () => 1); state.coins = 2000; buyUpgrade('coffee'); window.__coins = state.coins; state.timeElapsed = state.day * CAREER_DAY_DURATION - 0.01; state.timeLeft = 0.01; updateGame(0.02); }")
        t.check('Кінець дня зберігає прогрес: наступний день, гроші, бали й покупки',
                page.evaluate('(() => { const s = loadCareerSave("main"); return s.day === 5 && s.coins === window.__coins && s.score === 1250 && s.upgrades.coffee === 1; })()'),
                page.evaluate('JSON.stringify(loadCareerSave("main"))'))

        # --- Одне життя: день після перерви починається з ранку, але втрачені серця не повертаються
        page = new_page(); open_game(page); page.click('#btnStartCareer')
        page.evaluate('''() => { state.day = 4; state.timeElapsed = 3 * CAREER_DAY_DURATION; state.coins = 300; state.lost = 2; commitCareerCheckpoint(); saveCareerProgress(); state.coins = 900;
          spawnPassenger({ ...state.passengerTimeline.takeUntil(state.timeElapsed + 20)[0] }); state.waitingByFloor.flat().forEach(p => { p.patience = 100; }); state.waitingByFloor.flat()[0].patience = 0.001; updateGame(1 / 60); }''')
        now = 'JSON.stringify([state.day, state.hearts, state.lost, state.coins])'; seen = [page.evaluate(now)]
        page.reload(wait_until='load'); page.click('#btnStartCareer'); seen.append(page.evaluate(now))
        page.evaluate("() => { pickDayCard(state.cardOffer[1]); state.card = 'inspection'; state.shield = 0; handleLostPassenger(0, 0, { arch: 'courier', fromFloor: 5 }); }")
        page.click('#btnPause'); page.click('#btnMenuFromPause'); page.click('#btnStartCareer'); seen.append(page.evaluate(now))
        page.evaluate("() => { state.cardOffer = null; hideCardPicker(); state.paused = false; state.card = 'insurance'; state.shield = 1; handleLostPassenger(0, 0, { arch: 'courier', fromFloor: 5 }); returnToMenu(); }")
        page.click('#btnStartCareer'); seen.append(page.evaluate(now))
        t.check('Перезавантаження й вихід у меню не повертають серця, а день починається з ранку', seen == ['[4,4,3,900]', '[4,4,3,300]', '[4,2,4,300]', '[4,2,5,300]'], str(seen))
        page.evaluate("() => { returnToMenu(); const { lost, track, ...old } = JSON.parse(localStorage.getItem(LS_CAREER_SAVE)); lsSet(LS_CAREER_SAVE, JSON.stringify(old)); }")
        page.click('#btnStartCareer'); page.evaluate("() => { pickDayCard(state.cardOffer[1]); state.card = null; state.shield = 0; handleLostPassenger(0, 0, { arch: 'courier', fromFloor: 5 }); returnToMenu(); }")
        page.click('#btnStartCareer')
        t.check('Старе збереження без лічильника втрат теж пам’ятає серця', page.evaluate(now) == '[4,1,null,300]', page.evaluate(now))
        page.evaluate("() => { pickDayCard(state.cardOffer[1]); state.card = null; state.shield = 0; endGame = () => { throw new Error('гру закрили'); }; try { handleLostPassenger(0, 0, { arch: 'courier', fromFloor: 5 }); } catch {} }")
        page.reload(wait_until='load')
        t.check('Останнє серце завершує кар’єру, навіть якщо гру закрили ще до звіту', page.evaluate('getCareerStartPlan().save === null'))
        page.click('#btnStartCareer')
        t.check('Після цього кар’єра починається з дня 1', page.evaluate(now) == '[1,5,0,0]', page.evaluate(now))
        notes = []
        for w in (360, 390, 412):
            page.set_viewport_size({'width': w, 'height': 640}); page.click('#btnPause')
            notes.append(page.evaluate('(() => { const r = pauseSeedInfo.getBoundingClientRect(); return pauseCareerNote.getClientRects().length > 0 && r.bottom <= innerHeight; })()'))
            if shots and w == 360: page.wait_for_timeout(300); page.screenshot(path=str(shots / '1-pause-career.png'))
            page.click('#btnResume')
        page.evaluate('returnToMenu()'); page.click('#btnStartShift'); page.click('#btnPause')
        t.check('Пауза кар’єри каже, що серця не повернуться, а пауза спринту - ні', all(notes) and not page.is_visible('#pauseCareerNote'), str(notes))

        # --- Почати спочатку й завершена власна кар'єра
        page = new_page(); open_game(page); page.click('#btnStartCareer')
        page.evaluate('() => { state.day = 6; state.timeElapsed = 5 * CAREER_DAY_DURATION; commitCareerCheckpoint(); saveCareerProgress(); }')
        saved_day = 'JSON.parse(localStorage.getItem(LS_CAREER_SAVE)).day'
        page.click('#btnPause')
        for _ in range(6): page.click('#btnRestartFromPause'); page.wait_for_timeout(120)  # разом довше за пів секунди
        t.check('«Почати спочатку» в кар’єрі перепитує, швидка серія дотиків не стирає прогрес', page.evaluate(f'{saved_day} === 6 && state.day === 6'))
        page.click('#btnResume'); page.click('#btnPause')
        t.check('Після повернення в гру запитання скидається', page.inner_text('#btnRestartFromPause') == '↺ Почати спочатку')
        page.click('#btnRestartFromPause'); page.wait_for_timeout(600); page.click('#btnRestartFromPause')
        t.check('Друге натискання починає кар’єру з дня 1', page.evaluate(f'{saved_day} === 1 && state.day === 1 && !state.paused'))
        page.click('#btnPause'); page.click('#btnMenuFromPause')
        page.click('#btnStartShift'); page.click('#btnPause'); page.click('#btnMenuFromPause')  # між іграми був спринт
        page.click('#btnStartCareer'); page.evaluate('() => { state.hearts = 1; handleLostPassenger(0, 0, { arch: "courier", fromFloor: 5 }); }')
        page.reload(wait_until='load')
        t.check('Завершена власна кар’єра після перезавантаження не вважається викликом', not page.is_visible('#seedChallengeBanner'))

        # --- «Назад» закриває вікно або ставить паузу, з меню виходить із гри. Згорнута гра чекає на паузі
        bad = []
        # Історія браузера відповідає не одразу: на завантаженій машині крок «Назад» триває 200-300 мс, тому чекаємо із запасом
        def go_back(): page.evaluate('() => { setTimeout(() => history.back()); }'); page.wait_for_timeout(600)
        def want(name, ok):
            if not ok: bad.append(f"{name}: {page.evaluate('JSON.stringify([history.state, history.length, location.hash, state.isDemo, state.paused])')}")
        page = new_page(newcomer=True, nick=None); page.goto(url, wait_until='load'); page.wait_for_timeout(450); page.tap('#btnTrailer'); opened = page.is_visible('#trailerModal'); page.wait_for_timeout(50); go_back()
        want('трейлер', opened and not page.is_visible('#trailerModal') and page.is_visible('#nickAsk')); page.context.close(); page = new_page(); open_game(page)
        for button, modal in (('#btnStartShift', '#modeModal'), ('#btnStartLb', '#leaderboardModal')):
            page.wait_for_timeout(450); page.tap(button); opened = page.is_visible(modal); page.wait_for_timeout(50); go_back()
            want(modal, opened and not page.is_visible(modal) and page.evaluate("history.state.backDepth === 0"))
        page.wait_for_timeout(450); page.tap('#btnStartCareer'); page.wait_for_timeout(450); page.tap('#btnStartAlbum'); page.wait_for_timeout(50); opened = page.is_visible('#albumModal'); go_back()
        want('альбом', opened and not page.is_visible('#albumModal') and page.is_visible('#modeModal')); go_back(); want('кар’єра', not page.is_visible('#modeModal') and page.evaluate('history.state.backDepth === 0'))
        entries = page.evaluate('history.length')
        for _ in range(3):
            page.wait_for_timeout(450); page.click('#btnStartShift'); go_back(); want('пауза', page.is_visible('#pauseOverlay') and page.evaluate('state.paused'))
            page.click('#btnHelp'); go_back(); want('шпаргалка', not page.is_visible('#tutorialOverlay') and page.is_visible('#pauseOverlay'))
            go_back(); want('знову гра', not page.is_visible('#pauseOverlay') and not page.evaluate('state.paused'))
            page.click('#btnPause'); page.click('#btnMenuFromPause'); page.wait_for_timeout(600)
            want('меню', page.evaluate("history.state.backDepth === 0 && !incomingChallenge") and page.evaluate('history.length') == entries)
        # Chrome пропускає записи історії, додані без дотику, тож «Назад» сам нічого не додає
        page.wait_for_timeout(450); page.click('#btnStartShift'); page.wait_for_timeout(50)
        page.evaluate('() => { window.__pushes = 0; const push = history.pushState; history.pushState = function (...a) { window.__pushes++; return push.apply(this, a); }; }')
        for paused in (True, False, True): go_back(); want('«Назад» поспіль', page.is_visible('#pauseOverlay') == paused and page.evaluate('window.__pushes === 0'))
        page.evaluate("() => { togglePause(); canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 })); }"); page.wait_for_timeout(50)
        want('перетягування повертає запас', page.evaluate('history.state.backDepth === BACK_DEPTH'))
        page.click('#btnPause'); page.click('#btnMenuFromPause'); page.wait_for_timeout(600)
        t.check('«Назад» закриває вікно або ставить паузу, а в меню зайвих кроків не лишається', not bad, '; '.join(bad)); bad = []
        page.wait_for_timeout(450); page.click('#btnStartShift'); page.evaluate('() => { endGame(); }'); go_back(); page.wait_for_timeout(600)
        want('звіт', page.evaluate('state.isDemo') and not page.is_visible('#gameOverModal') and not page.is_visible('#seedChallengeBanner'))
        go_back(); t.check('«Назад» зі звіту веде в меню, а з меню - геть із гри', not bad and page.url == 'about:blank', '; '.join(bad) or page.url)
        page = new_page(); open_game(page, '#shift=ABCD&beat=Олег:900'); page.click('#btnStartShift')
        page.evaluate('''() => { window.__hide = on => { Object.defineProperty(document, 'hidden', { value: on, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }; __hide(true); __hide(false); }''')
        paused = page.is_visible('#pauseOverlay') and page.evaluate('state.paused'); page.evaluate('() => { __hide(true); __hide(false); }')
        t.check('Згорнута гра чекає на паузі', paused and page.is_visible('#pauseOverlay') and page.evaluate('state.paused'))
        page.click('#btnMenuFromPause'); page.wait_for_timeout(600)
        t.check('Недограний виклик друга у спринті лишається в меню', page.is_visible('#seedChallengeBanner') and page.evaluate('incomingChallenge.duel.score === 900'))
        page.evaluate('() => { __hide(true); __hide(false); }'); t.check('У меню згортання паузи не вмикає', not page.is_visible('#pauseOverlay'))
        page.evaluate("location.hash = '#shift=QWER'"); page.wait_for_timeout(450); page.click('#btnStartShift')
        page.click('#btnPause'); page.click('#btnRestartFromPause'); page.wait_for_timeout(600); page.click('#btnRestartFromPause')
        page.click('#btnPause'); page.click('#btnMenuFromPause'); page.wait_for_timeout(600)
        t.check('Зміна з посилання без рахунку теж лишається в меню', page.evaluate("incomingChallenge && incomingChallenge.seed === 'QWER'"))
        page.click('#btnClearSeed'); page.click('#btnStartCareer'); page.evaluate('() => { state.day = 3; offerDayCards(); }'); page.wait_for_timeout(700)
        page.click('#cardsList button'); page.evaluate('() => { __hide(true); }'); page.wait_for_timeout(700); page.evaluate('() => { __hide(false); }')
        t.check('Гру згорнули одразу після вибору картки: вона теж чекає на паузі', page.is_visible('#pauseOverlay') and not page.evaluate('Boolean(state.cardOffer)'))

        # --- Чесність дуелей
        for mode, seconds in (('shift', 179), ('hardcore', 270), ('career', 300)):
            runs = []
            for card, (fps, active) in enumerate(((60, False), (60, True), (30, True), (120, False))):
                page = new_page(); open_game(page, f'#{mode}=DUEL')
                page.click('#btnStartCareer' if mode == 'career' else '#btnStartShift')
                if mode == 'career': page.evaluate('() => { state.hearts = 9999; }')
                runs.append(page.evaluate(RUN, {'seconds': seconds, 'fps': fps, 'active': active, 'card': card % 3}))
                page.context.close()
            same = all(r == runs[0] for r in runs)
            t.check(f'Однаковий код - однакові пасажири й події ({mode}, {len(runs[0]["log"])} пасажирів)', same,
                    str([(len(r['log']), r['events']) for r in runs]))

        # --- Зміна дня. Дату підміняємо самі: page.clock ховає від гри, що сторінку перезавантажено
        def set_date(page, iso):
            page.add_init_script(f"{{ const D = window.__RealDate = window.__RealDate || Date; window.Date = class extends D {{ constructor(...a) {{ super(...(a.length ? a : ['{iso}'])); }} static now() {{ return new D('{iso}').getTime(); }} }}; }}")

        def at(page, iso):
            set_date(page, iso)
            page.reload(wait_until='load')

        def finish(page, score):
            page.evaluate(f'() => {{ state.score = {score}; state.timeElapsed = SHIFT_DURATION - 0.01; updateGame(0.05); }}')

        page = new_page(daily=True); set_date(page, '2026-12-24T10:00:00Z'); open_game(page)
        t.check('Зміна дня: код дня змінюється опівночі за Києвом', page.evaluate("""() =>
          [['2026-12-24T21:59:00Z', '241226'], ['2026-12-24T22:01:00Z', '251226'], ['2026-07-01T20:59:00Z', '010726'], ['2026-07-01T21:01:00Z', '020726'], ['2026-12-31T22:30:00Z', '010127']]
            .every(([iso, code]) => getDailyCode(getDailyDay(new Date(iso))) === code)"""))
        t.check('Зміна дня: дні пишуться правильно', page.evaluate('[1, 2, 5, 11, 12, 21, 22, 111].map(formatDays).join()') == '1 день,2 дні,5 днів,11 днів,12 днів,21 день,22 дні,111 днів')
        page.click('#btnStartDaily')
        page.click('#btnPause'); page.click('#btnMenuFromPause')
        t.check('Зміна дня: недограна зміна не зараховується', page.evaluate('loadDaily() === null'))
        page.click('#btnStartDaily'); finish(page, 2000)
        page.click('#btnReplaySameSeed'); finish(page, 1500)
        t.check('Зміна дня: повторна гра лишає кращий рахунок і не додає день', page.evaluate('(d => d.best === 2000 && d.streak === 1)(loadDaily())'))
        page.evaluate('async () => { await lastEndSummary.ready; copyTextToClipboard = text => { window.__copied = text; }; }'); page.click('#btnShareChallenge')
        text = page.evaluate('window.__copied')
        t.check('Зміна дня: у тексті для друга є дата й посилання', 'Зміна дня, 24 грудня' in text and '#s241226-~' in text and '—' not in text, text)
        at(page, '2026-12-25T10:00:00Z')
        t.check('Зміна дня: вчорашній код після перезавантаження не вважається викликом', not page.is_visible('#seedChallengeBanner'))
        page.click('#btnStartDaily'); finish(page, 1000)
        t.check('Зміна дня: наступний день додається до лічильника', page.evaluate('(d => d.best === 1000 && d.streak === 2)(loadDaily())') and '2 дні поспіль' in page.inner_text('#endDaily'), page.inner_text('#endDaily'))
        page.click('#btnPlayNewSeed'); finish(page, 9000)
        t.check('Зміна дня: звичайний спринт її не зачіпає', page.evaluate('loadDaily().best === 1000') and not page.is_visible('#endDaily'))
        # Лікарняний: один пропуск на тиждень не перериває серію. 25.12.2026 - п'ятниця, 28.12 - понеділок
        t.check('Лікарняний: табло каже, що він є', 'Є лікарняний на один день' in page.evaluate('getMenuLedLines()'))
        at(page, '2026-12-27T10:00:00Z')
        t.check('Лікарняний: після одного пропуску оголошення кличе врятувати серію', 'Лікарняний береже твою серію' in page.inner_text('#dailyCardDesc') and '2 дні поспіль' in page.evaluate('getMenuLedLines()'), page.inner_text('#dailyCardDesc'))
        open_game(page, '#shift=ABCD&beat=Олег:900')
        t.check('Лікарняний: табло нагадує про серію, навіть коли оголошення зайняте викликом друга', not page.is_visible('#dailyCardDesc') and 'Зіграй зміну дня сьогодні' in page.evaluate('getMenuLedLines()'))
        page.click('#btnClearSeed')
        page.click('#btnStartDaily'); finish(page, 1000)
        t.check('Лікарняний: зіграна зміна продовжує серію, а звіт це пояснює', page.evaluate('loadDaily().streak === 3') and page.inner_text('#endDaily') == 'Твій рекорд дня: 1000 • 3 дні поспіль\nЛікарняний урятував серію', page.inner_text('#endDaily'))
        t.check('Лікарняний: у неділю після використаного вже чекає новий, бо завтра понеділок', 'Є лікарняний на один день' in page.evaluate('getMenuLedLines()'))
        bad = page.evaluate('''() => {
          const bad = [], mon = Date.UTC(2026, 11, 28) / 864e5, saved = lsGet(LS_DAILY, '');
          // [що збережено, день гри від понеділка, якою має стати серія]
          for (const [save, day, streak] of [
            [{ day: 0, streak: 5 }, 1, 6], // без пропуску
            [{ day: 0, streak: 5 }, 2, 6], [{ day: 0, streak: 5 }, 3, 1], // старе збереження без sick: один пропуск, два пропуски
            [{ day: 2, streak: 5, sick: 1 }, 4, 1], [{ day: 5, streak: 5, sick: 1 }, 7, 1], // другий пропуск того самого тижня, зокрема в неділю
            [{ day: 6, streak: 5, sick: 1 }, 8, 6], // новий тиждень
            [{ day: 5, streak: 5 }, 8, 6], [{ day: 5, streak: 5, sick: 1 }, 8, 1], [{ day: 5, streak: 5 }, 9, 1], // неділя й понеділок - два різні тижні
            [{ day: 0, streak: 1 }, 2, 1], // один день ще не серія
            [{ day: 5, streak: 5 }, 0, 1], // годинник телефона перевели назад
            [{ day: 0, streak: 5, sick: 'x' }, 2, 6], [{ day: -400, streak: 5 }, 2, 1],
          ]) {
            lsSet(LS_DAILY, JSON.stringify({ ...save, day: mon + save.day, best: 1, ...(Number.isFinite(save.sick) ? { sick: mon + save.sick } : {}) }));
            const got = recordDaily(mon + day, 100).streak;
            if (got !== streak) bad.push(`${JSON.stringify(save)} -> день ${day}: ${got}, а не ${streak}`);
          }
          lsSet(LS_DAILY, saved);
          return bad; }''')
        t.check('Лікарняний: один на тиждень, з понеділка новий, старі збереження живі', not bad, '; '.join(bad))
        at(page, '2026-12-31T10:00:00Z')
        t.check('Зміна дня: після кількох пропусків лічильник починається заново', 'поспіль' not in page.evaluate('getMenuLedLines().join()') and 'Лікарняний' not in page.inner_text('#dailyCardDesc'))
        page.click('#btnStartDaily'); finish(page, 1000)
        t.check('Зміна дня: після кількох пропусків це знову перший день', page.evaluate('loadDaily().streak === 1') and 'поспіль' not in page.inner_text('#endDaily'))
        at(page, '2026-12-27T10:00:00Z')
        open_game(page, '#shift=271226&beat=Олег:900'); page.click('#btnStartDaily')
        t.check('Зміна дня: виклик друга на сьогодні стає дуеллю', page.evaluate('state.dailyDay > 0 && state.duel && state.duel.score === 900'))
        open_game(page, '#shift=261226&beat=Олег:900'); page.click('#btnStartShift')
        t.check('Зміна дня: вчорашній виклик - звичайна дуель', page.evaluate('state.dailyDay === null && state.duel.score === 900 && state.seed === "261226"'))
        open_game(page, '#shift=271226')
        t.check('Зміна дня: посилання без рахунку пояснює, що це зміна дня', 'зміна дня' in page.inner_text('#seedChallengeText'), page.inner_text('#seedChallengeText'))
        page.set_viewport_size(SMALL)
        t.check('Зміна дня: напис про виклик вміщується на 360 пікселях', page.evaluate('seedChallengeText.scrollWidth <= seedChallengeText.clientWidth'))
        page.set_viewport_size(PHONE)
        page.click('#btnStartShift')
        t.check('Зміна дня: спринт за таким посиланням - теж зміна дня', page.evaluate('state.dailyDay > 0'))
        page.evaluate("() => { const d = getDailyDay(); lsSet(LS_DAILY, JSON.stringify({ day: d + 1, best: 3000, streak: 9 })); }"); finish(page, 1000)
        t.check('Зміна дня: дограна після півночі не затирає новіший запис', page.evaluate('(d => d.best === 3000 && d.streak === 9)(loadDaily())'))
        page.click('#btnEndLb'); page.wait_for_timeout(100)
        t.check('Таблиця лідерів зі звіту відкривається поверх звіту', page.evaluate("() => { const r = leaderboardList.getBoundingClientRect(); return leaderboardModal.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 10)); }"))
        t.check('Зі звіту зміни дня відкривається таблиця зміни дня', page.inner_text('#lbScopeSeed') == 'Зміна дня' and page.evaluate("currentLbScope === 'seed'"))
        page.click('#btnCloseLeaderboard')
        t.check('Зміна дня: без помилок у консолі', not page.errors, '; '.join(page.errors))

        # --- Рідкісний сусід: лише в кар'єрі, залежить від її коду й номера дня
        page = new_page(); open_game(page)
        plan = page.evaluate('''() => {
          const bad = [], D = CAREER_DAY_DURATION, lap = RARE_ARCH_KEYS.length * RARE_GUEST.everyDays, orders = new Set(), isTurnGuest = g => g && RARE_ARCH_KEYS.includes(g.arch);
          for (let c = 0; c < 200; c++) {
            const key = `career-${generateSeedCode()}`, days = Array.from({ length: 1 + lap * 3 }, (_, i) => getCareerGuest(key, i + 1));
            if (days[0]) bad.push(`${key}: гість першого дня`);
            for (let l = 0; l < 3; l++) {
              const seen = days.slice(1 + l * lap, 1 + (l + 1) * lap).filter(isTurnGuest).map(g => g.arch);
              if ([...seen].sort().join() !== [...RARE_ARCH_KEYS].sort().join()) bad.push(`${key}, коло ${l}: ${seen}`);
              orders.add(seen.join());
            }
            for (let d = 2; d <= 1 + lap * 3; d += RARE_GUEST.everyDays) if (days.slice(d - 1, d - 1 + RARE_GUEST.everyDays).filter(isTurnGuest).length !== 1) bad.push(`${key}, день ${d}: не один гість`);
            if (days.some((g, i) => g && (g.at < i * D + 5 || g.at > i * D + 40 || g.fromFloor === g.toFloor))) bad.push(`${key}: час або поверх`);
          }
          if (orders.size < 50) bad.push(`порядок майже не міняється: ${orders.size}`);
          return bad; }''')
        t.check('Рідкісний сусід: раз на два дні кар’єри, усі по черзі, порядок у кожної кар’єри свій', not plan, ', '.join(plan[:4]))
        special = page.evaluate('''() => {
          const bad = [], week = SPECIAL_GUEST.weekDays;
          for (let c = 0; c < 200; c++) {
            const key = `career-${generateSeedCode()}`, days = Array.from({ length: week * 10 }, (_, i) => (getCareerGuest(key, i + 1) || {}).arch);
            for (const a of LATE_ARCH_KEYS) { const w = Math.floor(days.indexOf(a) / week) + 1; if (w !== ARCHETYPES[a].fromWeek) bad.push(`${key}: ${a} уперше в тижні ${w}`); }
            for (const a of SUPER_ARCH_KEYS) { const n = days.filter(d => d === a).length; if (n !== 1) bad.push(`${key}: ${a} разів за 10 тижнів: ${n}`); }
          }
          return bad; }''')
        t.check('Пізні гості вперше приїздять у свій тиждень, а всі суперрідкісні - по разу за 10 тижнів', not special, ', '.join(special[:4]))
        same = page.evaluate('''() => {
          const D = CAREER_DAY_DURATION, bad = [], isRare = p => ARCHETYPES[p.arch].rare;
          const make = (mode, code) => createPassengerTimeline(mode, `${mode}-${code}`, createEventTimeline(mode, `${mode}-${code}`).at);
          const all = make('career', 'RARE').takeUntil(D * 11), found = getCareerGuest;
          getCareerGuest = () => null; const plain = make('career', 'RARE').takeUntil(D * 11); getCareerGuest = found;
          if (all.filter(isRare).length !== Array.from({ length: 11 }, (_, i) => getCareerGuest('career-RARE', i + 1)).filter(Boolean).length || JSON.stringify(all.filter(p => !isRare(p))) !== JSON.stringify(plain)) bad.push('решта пасажирів інша');
          if (!all.every((p, i) => !i || p.at >= all[i - 1].at)) bad.push('порядок у часі');
          const steps = [], slow = make('career', 'RARE'); for (let x = 0; x <= D * 11; x += 0.5) steps.push(...slow.takeUntil(x));
          if (JSON.stringify(steps) !== JSON.stringify(all)) bad.push('залежить від частоти кадрів');
          const late = make('career', 'RARE'); late.takeUntil(D * 4); // продовження з 5-го дня
          if (JSON.stringify(late.takeUntil(D * 11)) !== JSON.stringify(all.filter(p => p.at > D * 4))) bad.push('продовження інше');
          for (const code of ['ABCD', '241226', '271226', 'SIM1', 'SIM2', 'SIM3']) if (make('shift', code).takeUntil(180).some(isRare)) bad.push(`спринт ${code}`);
          return bad; }''')
        t.check('Рідкісний сусід не змінює решти пасажирів і не їздить у спринті', not same, ', '.join(same))
        near = page.evaluate('''() => {
          const bad = [], make = (mode, code) => createPassengerTimeline(mode, `${mode}-${code}`, createEventTimeline(mode, `${mode}-${code}`).at), kin = Object.keys(CAREER_NEIGHBOURS), T = CAREER_DAY_DURATION * 10;
          const found = getCareerNeighbour, all = make('career', 'KIN').takeUntil(T); getCareerNeighbour = a => a; const plain = make('career', 'KIN').takeUntil(T); getCareerNeighbour = found;
          if (JSON.stringify(all.map(p => ({ ...p, arch: ARCHETYPES[p.arch].like || p.arch }))) !== JSON.stringify(plain)) bad.push('решта змінилася');
          for (const a of kin) {
            const { floor } = RESIDENTS.find(q => q.arch === a), { like } = ARCHETYPES[a];
            if (!all.some(p => p.arch === a)) bad.push(`${a} не їздить`);
            if (all.some(p => p.arch === a && p.fromFloor !== floor && p.toFloor !== floor)) bad.push(`${a} не на своєму поверсі`);
            for (const k of ['weight', 'patience', 'boardMult', 'tipMult', 'isVip']) if (ARCHETYPES[a][k] !== ARCHETYPES[like][k]) bad.push(`${a}: ${k}`);
            if (RESIDENTS.some(q => q.arch !== a && q.floor === floor && (q.arch === like || ARCHETYPES[q.arch].like === like))) bad.push(`${a}: двоє на одному поверсі`);
          }
          for (const code of ['ABCD', 'SIM1', 'SIM2']) if (make('shift', code).takeUntil(180).some(p => kin.includes(p.arch))) bad.push(`спринт ${code}`);
          return bad; }''')
        t.check('Сусіди з кар’єри живуть на своїх поверхах, а решта пасажирів, числа й спринт ті самі', not near, ', '.join(near))
        logs, rares = [], page.evaluate('RESIDENTS.map(r => r.arch).filter(a => ARCHETYPES[a].rare)')
        due = page.evaluate("[1, 2, 3, 4, 5].map(d => (getCareerGuest('career-RARE', d) || {}).arch).filter(Boolean)")
        for active, fps in ((True, 60), (False, 24)):
            page.evaluate("startGame('career', { seed: 'RARE' })")
            page.evaluate('state.hearts = state.maxHearts = 400')
            logs.append([q for q in page.evaluate(RUN, {'seconds': 75 * 5, 'fps': fps, 'active': active})['log'] if q.split(':')[0] in rares])
        t.check('Рідкісний сусід приїздить у кар’єрі, хоч як грай', logs[0] == logs[1] and [q.split(':')[0] for q in logs[0]] == due, f'{logs} {due}')
        page.context.close()
        page = new_page(); open_game(page)
        first = page.evaluate('''() => { let code; do code = generateSeedCode(); while (!(getCareerGuest(`career-${code}`, 2) || {}).arch); startGame('career', { seed: code });
          state.timeElapsed = CAREER_DAY_DURATION - 0.01; updateGame(0.05); return getCareerGuest(`career-${code}`, 2).arch; }''')
        page.wait_for_function('a => lookPics.has(`${a}-body`) && lookPics.has(`${a}-rim`)', arg=first, polling=100)  # кадрів тут немає, тому опитуємо за часом
        t.check('Рідкісному сусідові є місце навіть у повній черзі, а диван влазить у порожній СовЛіфт', page.evaluate('''() => {
          pickDayCard(state.cardOffer[1]);
          state.waitingByFloor[1] = Array.from({ length: 6 }, (_, i) => ({ id: 900 + i, arch: 'manager', fromFloor: 1, toFloor: 3, patience: 20, maxPatience: 27, bobPhase: 0 }));
          spawnPassenger({ arch: 'sofa', fromFloor: 1, toFloor: 7, bobPhase: 0 }); render();
          const s = state.shafts[0]; s.y = 1; s.state = 'idle'; s.passengers = []; arriveAtFloor(s, 1);
          return s.passengers.some(p => p.arch === 'sofa') && getShaftWeight(s) === 4; }'''))
        missing = [f'{a}-{k}' for a in page.evaluate('[...RARE_ARCH_KEYS, ...SUPER_ARCH_KEYS, ...LATE_ARCH_KEYS, ...Object.keys(CAREER_NEIGHBOURS)]') for k in ('body', 'rim', 'face', 'cab') if not (ROOT / f'img/look/{a}-{k}.webp').exists()]
        missing += [f'{a}-photo' for a in page.evaluate('RESIDENTS.map(r => r.arch)') if not (ROOT / f'img/look/{a}-photo.webp').exists()]
        t.check('У кожного сусіда є картинки', not missing, ', '.join(missing))
        page.context.close()

        # --- Альбом мешканців
        ride = '''([id, n]) => { const r = RESIDENTS.find(q => q.id === id); for (let i = 0; i < n; i++) meetResident({ arch: r.arch, fromFloor: i % 2 ? 1 : r.floor, toFloor: i % 2 ? r.floor : 1 }); }'''
        def career_window(page): page.evaluate("openModeInfo('career')"); page.wait_for_timeout(450)  # альбом відкривають звідси, у меню його немає
        page = new_page(); open_game(page); total = page.evaluate('RESIDENTS.length')
        page.evaluate("openModeInfo('shift')"); hidden = not page.is_visible('#btnStartAlbum'); page.evaluate('closeModeInfo()'); hidden = hidden and not page.is_visible('#btnStartAlbum')
        career_window(page)
        t.check('Альбом: є лише у вікні кар’єри, навіть коли її ще не починали, а в меню і спринті немає', hidden and page.is_visible('#btnStartAlbum') and page.evaluate('loadCareerSave() === null'))
        t.check('Альбом: у гравця без альбому він порожній', page.inner_text('#albumBtnCount') == 'Збирай фото сусідів' and not page.is_visible('#albumBtnNew'), page.inner_text('#albumBtnCount')); page.evaluate('closeModeInfo()')
        page.evaluate("lsSet(LS_ALBUM, JSON.stringify({ rides: { grandma: 2, student: 4 }, photos: ['grandma', 'sofa'], seen: ['grandma', 'sofa'] }))")
        page.click('#btnStartShift'); page.evaluate(ride, ['student', 3]); page.evaluate(ride, ['sofa', 1])
        t.check('Альбом: у спринті поїздки не рахуються, а зібране раніше лишається', page.evaluate("loadAlbum().rides.student === 4 && loadAlbum().rides.grandma === 2 && !loadAlbum().rides.sofa && getAlbumCount().have === 2 && !state.newResidents.length"))
        page.evaluate('endGame()')
        t.check('Альбом: у звіті спринту про нього не згадують', page.is_visible('#gameOverModal') and not page.is_visible('#btnEndAlbum'))
        page.evaluate("() => { lsSet(LS_ALBUM, ''); returnToMenu(); }"); page.click('#btnStartCareer'); page.evaluate(ride, ['student', 4])
        page.evaluate("() => { meetResident({ arch: 'student', fromFloor: 1, toFloor: 3 }); meetResident({ arch: 'grandma', fromFloor: 5, toFloor: 1 }); }")
        t.check('Альбом: рахуються лише поїздки на поверх сусіда чи з нього', page.evaluate("loadAlbum().rides.student === 4 && getAlbumCount().have === 0"))
        page.evaluate('''() => { const s = state.shafts[0]; s.y = 5; s.state = 'idle'; s.passengers = [{ id: 7001, arch: 'student', fromFloor: 1, toFloor: 5, patience: 20, maxPatience: 28, bobPhase: 0 }]; arriveAtFloor(s, 5); }''')
        t.check('Альбом: остання потрібна поїздка дає фото', page.evaluate("loadAlbum().photos.join() === 'student' && state.newResidents.join() === 'student'"))
        page.goto('about:blank'); page.goto(url, wait_until='load')
        career_window(page)
        t.check('Альбом: фото лишається, навіть якщо гру закрили посеред дня', page.inner_text('#albumBtnCount') == f'1 із {total} фото' and page.is_visible('#albumBtnNew'), page.inner_text('#albumBtnCount'))
        page.click('#btnStartAlbum'); shown = page.inner_text('#albumModal'); page.wait_for_timeout(450); page.click('#btnCloseAlbum')
        t.check('Альбом: нове фото позначено, доки його не переглянули', 'Нове!' in shown and not page.is_visible('#albumBtnNew') and not page.is_visible('#albumModal') and page.is_visible('#modeModal')); page.evaluate('closeModeInfo()')
        page.click('#btnStartCareer'); page.evaluate(ride, ['student', 5]); again = page.evaluate('loadAlbum().rides.student')
        page.evaluate(ride, ['student', 1]); more = page.evaluate('loadAlbum().rides.student')
        t.check('Альбом: повтор того самого дня не рахує поїздку вдруге, а понад те - рахує', again == 5 and more == 6, f'{again} {more}')
        twice = page.evaluate('''() => { state.day = 2; commitCareerCheckpoint(); saveCareerProgress(); const go = [], ride = () => { meetResident({ arch: 'manager', fromFloor: 4, toFloor: 1 }); go.push(loadAlbum().rides.manager); };
          ride(); returnToMenu(); startCareer(); ride(); returnToMenu(); // той самий день після виходу в меню
          startGame('career', { seed: 'DUEL', careerSlot: 'challenge' }); ride(); returnToMenu(); // інша кар'єра, інші люди
          startCareer(); ride(); state.day = 3; ride(); // знову власна: 2-й день уже зараховано, 3-й - ні
          endGame(); startGame('career', { seed: state.seed }); ride(); // програш завершив кар'єру, нова рахується повністю
          return go.join(); }''')
        t.check('Альбом: день не рахується вдруге й після іншої кар’єри, а новий день і нова кар’єра рахуються', twice == '1,1,2,2,3,4', twice)
        page.evaluate("() => { returnToMenu(); clearCareerSave(); lsSet(LS_ALBUM, JSON.stringify({ rides: {}, photos: ['student'], seen: ['student'] })); refreshMenu(); }")
        page.click('#btnStartCareer'); page.evaluate(ride, ['fashionista', 6]); page.evaluate('endGame()')
        t.check('Альбом: звіт кар’єри каже, кому лишилося найменше до фото', 'Модниця' in page.inner_text('#btnEndAlbum') and '1 поїздка' in page.inner_text('#btnEndAlbum'), page.inner_text('#btnEndAlbum'))
        page.evaluate("startGame('career')"); page.evaluate(ride, ['fashionista', 1]); page.evaluate('endGame()')
        t.check('Альбом: звіт кар’єри показує нове фото', 'Нове фото: Модниця' in page.inner_text('#btnEndAlbum') and page.locator('#endAlbumPhotos img').count() == 1, page.inner_text('#btnEndAlbum'))
        page.click('#btnEndAlbum'); page.wait_for_timeout(450); page.click('#btnAlbumCareer'); mode_top = page.evaluate("() => { const r = btnModeGo.getBoundingClientRect(); return btnModeGo.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) && modeTitle.textContent; }")
        page.wait_for_timeout(450); page.click('#btnModeGo')
        t.check('Альбом: кнопка під дошкою пояснює кар’єру й починає її, навіть зі звіту', mode_top == "Кар'єра" and page.evaluate("state.mode === 'career' && !state.isDemo && !state.gameOver") and not page.is_visible('#albumModal'))
        page.context.close()
        page = new_page(); open_game(page); career_window(page); page.click('#btnStartAlbum'); page.wait_for_timeout(450); help_ = page.inner_text('.album-help'); name = page.inner_text('#btnAlbumCareer')
        where = page.evaluate("() => { const a = document.querySelector('.album-help').getBoundingClientRect(), b = albumGrid.getBoundingClientRect(); return a.top >= b.top && a.bottom <= b.bottom; }")
        page.evaluate("openResident(RESIDENTS.findIndex(r => r.id === 'sofa'))"); how = page.inner_text('#residentCard'); page.evaluate('closeResident()')
        t.check('Альбом: одразу каже, що збирають у кар’єрі і як', where and "у кар'єрі" in help_ and 'додому або з дому' in help_ and 'Торкнися картки' in help_ and 'світиться золотом' in how and "в кар'єрі" in how and name == "Кар'єра", f'{where} {help_} {how} {name}')
        t.check('Альбом: порожній обнуляти не пропонує', page.locator('#btnResetAlbum').count() == 0)
        page.evaluate("() => { lsSet(LS_ALBUM, JSON.stringify({ rides: { student: 3 }, photos: ['sofa'], seen: ['sofa'] })); startGame('career'); state.day = 4; commitCareerCheckpoint(); saveCareerProgress(); returnToMenu(); openAlbum(); }")
        keep = "() => JSON.stringify(Object.keys(localStorage).filter(k => k !== LS_ALBUM).sort().map(k => [k, localStorage[k]]))"; before = page.evaluate(keep)
        page.wait_for_timeout(550)
        for _ in range(9): page.evaluate('btnResetAlbum.click()'); page.wait_for_timeout(120)  # швидка серія довша за секунду
        asked = page.inner_text('#btnResetAlbum'); safe = page.evaluate("getAlbumCount().have === 1")
        page.wait_for_timeout(550); page.click('#btnResetAlbum')
        t.check('Альбом: «Обнулити» перепитує, швидка серія дотиків нічого не стирає, стирається лише альбом', 'Торкнися ще раз' in asked and safe and page.evaluate("getAlbumCount().have === 0 && !loadAlbum().rides.student && loadCareerSave().day === 4") and page.locator('#btnResetAlbum').count() == 0 and page.evaluate(keep) == before, asked)
        page.evaluate("() => { lsSet(LS_ALBUM, ''); startGame('career'); }"); page.evaluate(ride, ['grandma', 1]); page.evaluate("() => { endGame(); openAlbum(); }")
        page.wait_for_timeout(550); page.click('#btnResetAlbum'); page.wait_for_timeout(550); page.click('#btnResetAlbum'); page.evaluate('closeAlbum()')
        t.check('Альбом: після обнулення звіт не показує стертих фото', page.is_visible('#gameOverModal') and not page.is_visible('#btnEndAlbum'))
        page.evaluate("() => { startGame('career'); commitCareerCheckpoint(); saveCareerProgress(); state.hearts = 5; endGame(); lsSet(CAREER_SLOTS.main, JSON.stringify(state.checkpoint)); openModeInfo('career'); }")
        page.wait_for_timeout(450); page.evaluate('btnResetCareerSave.click()'); page.wait_for_timeout(550); page.evaluate('btnResetCareerSave.click()')
        t.check('Альбом: зайвий дотик після стирання кар’єри не влучає у звіт під вікном', page.is_visible('#gameOverModal') and page.evaluate("getComputedStyle(gameOverModal).pointerEvents === 'none' && loadCareerSave() === null"))
        page.evaluate("lsSet(LS_ALBUM, JSON.stringify({ rides: {}, photos: RESIDENTS.map(r => r.id) })); openAlbum()")
        t.check('Альбом: коли зібрано всіх, пояснення зникає', page.locator('.album-help').count() == 0 and page.locator('#albumGrid .album-card').count() == total)
        page.context.close()
        lost = []
        for w, h in ((360, 640), (375, 667), (390, 664), (412, 732)):
            page = new_page(viewport={'width': w, 'height': h}); open_game(page, '#career=ABCD&beat=Оля:900')
            career_window(page); box = page.locator('#btnStartAlbum').bounding_box()
            for dx in (0.15, 0.5, 0.85):
                x, y = box['x'] + box['width'] * dx, box['y'] + box['height'] * 0.8
                page.touchscreen.tap(x, y); page.touchscreen.tap(x, y)
                if not page.evaluate("state.isDemo && Boolean(incomingChallenge) && !albumModal.classList.contains('hidden') && residentView.classList.contains('hidden')"): lost.append(f'{w}×{h}, {dx}'); break
                page.evaluate('closeAlbum()'); page.wait_for_timeout(450)
            page.context.close()
        t.check('Альбом: подвійний дотик лише відкриває його й не губить виклику друга', not lost, ', '.join(lost))
        page = new_page(); open_game(page); page.evaluate("startGame('career', { seed: 'ABCD' })")
        broken = []
        for raw in ('oops', 'null', '[]', '5', '{"rides":5,"photos":"x"}', '{"counted":7}', '{"counted":{"main":5}}', '{"counted":{"main":{"seed":"ABCD","day":1,"rides":4}}}', '{"rides":{"grandma":"x","dragon":3},"photos":["dragon"]}'):
            page.evaluate('raw => lsSet(LS_ALBUM, raw)', raw)
            try: ok = page.evaluate("() => { refreshAlbumButton(); openAlbum(); closeAlbum(); meetResident({ arch: 'grandma', fromFloor: 6, toFloor: 1 }); return getAlbumCount().have === 1; }")
            except Exception as e: ok = False
            if not ok: broken.append(raw)
        t.check('Альбом: пошкоджене чи чуже збереження не ламає гри', not broken and not page.errors, ', '.join(broken + page.errors))
        page.context.close()

        # --- Складність кар'єри: рядки CAREER_DAYS діють у свої дні, між ними все міняється рівним кроком
        page = new_page(); open_game(page)
        curve = page.evaluate("""() => {
          const D = CAREER_DAY_DURATION, days = Array.from({ length: 60 }, (_, i) => i + 1);
          const ev = createEventTimeline('career', 'career-LATE'), starts = new Set();
          for (let t = 0; t < 50 * D; t += 0.5) { const e = ev.at(t); if (e) starts.add(e.startsAt); }
          const perDay = (a, b) => [...starts].filter(s => s >= (a - 1) * D && s < b * D).length / (b - a + 1);
          const patience = (mode, day) => {
            state = createState(mode, { seed: 'LATE' }); state.day = day; spawnPassenger({ fromFloor: 3, toFloor: 1, arch: 'manager', bobPhase: 0 });
            return state.waitingByFloor[3][0].maxPatience / ARCHETYPES.manager.patience;
          };
          const wear = brand => days.map(d => { state = createState('career', { seed: 'LATE', day: d }); return getBreakdownRate(BRAND_MAP[brand]); });
          const got = { interval: days.map(d => getPhaseAt('career', (d - 1) * D + 1).interval), patience: days.map(d => patience('career', d)), wear: wear('sovlift') };
          const off = CAREER_DAYS.filter(r => Math.abs(got.interval[r.day - 1] - r.interval) + Math.abs(got.patience[r.day - 1] - r.patience) + Math.abs(got.wear[r.day - 1] - BRAND_MAP.sovlift.breakdownRate - r.wear) > 1e-9);
          return { ...got, best: wear('kone'), off: off.map(r => r.day), shift: [1, 30, 50].map(d => patience('shift', d)), early: perDay(1, 10), late: perDay(12, 50) };
        }""")
        harder = {'interval': -1, 'patience': -1, 'wear': 1}
        steps = {k: [(b - a) * way for a, b in zip(curve[k], curve[k][1:])] for k, way in harder.items()}
        t.check('Складність кар’єри: кожен рядок таблиці діє у свій день', not curve['off'], str(curve['off']))
        t.check('Кар’єра не легшає з дня на день і не стрибає', all(min(s) > -1e-9 for s in steps.values()) and max(steps['interval']) < 0.25 and max(steps['patience']) < 0.06 and max(steps['wear']) < 0.004,
                str({k: (round(min(s), 4), round(max(s), 4)) for k, s in steps.items()}))
        t.check('Пасажири в кар’єрі не частіше ніж раз на 1.15 с, а після 50-го дня важче вже не стає', min(curve['interval']) >= 1.15 and all(curve[k][49] == curve[k][59] for k in harder), str(curve['interval'][-1]))
        t.check('Шанс поломки ніколи не від’ємний, навіть у найкращого ліфта на початку кар’єри', min(curve['best']) == 0 and curve['best'][-1] > 0, str(min(curve['best'])))
        t.check('Перші 11 днів терпіння звичайне, а спринту таблиця кар’єри не чіпає', all(abs(x - 1) < 1e-9 for x in curve['patience'][:11] + curve['shift']) and curve['patience'][11] < 1, str(curve['shift']))
        t.check('У перші десять днів близько однієї події за день, далі дві', curve['early'] < 1.5 and 1.8 <= curve['late'] <= 2.2, f"{curve['early']:.2f} / {curve['late']:.2f}")
        warn = page.evaluate("""() => [10, 11, 12].map(day => {
          state = createState('career', { seed: 'LATE', day }); state.running = true; state.cardOffer = getCardOffer('career-LATE', day); showEvening({ today: { day: day - 1, delivered: 1, earned: 1, lost: 0 }, healed: true, week: day === 11 ? { week: 2, lost: 0, stars: 3, post: null } : null });
          const info = document.getElementById('eveningModal').innerText; showCardPicker(true); // true - повернення після перерви
          const back = document.getElementById('cardsInfo').textContent; state.cardOffer = null; hideCardPicker();
          return [info.includes('Далі мешканці щодня нетерплячіші'), back.includes('нетерплячіші')];
        })""")
        t.check('Гра попереджає перед 11-м днем, що далі важче, і нагадує про це після перерви', warn == [[False, False], [True, True], [False, True]], str(warn))
        t.check('Складність кар’єри без помилок у консолі', not page.errors, '; '.join(page.errors))
        page.context.close()
        runs = []
        for fps, active in ((60, False), (30, True)):
            page = new_page(); open_game(page, '#career=DUEL'); page.click('#btnStartCareer')
            page.evaluate('() => { state.day = 30; state.timeElapsed = 29 * CAREER_DAY_DURATION; commitCareerCheckpoint(); saveCareerProgress(); }')
            page.reload(wait_until='load'); page.click('#btnStartCareer')
            page.evaluate('() => { state.hearts = state.maxHearts = 9999; }')
            runs.append(page.evaluate(RUN, {'seconds': 150, 'fps': fps, 'active': active, 'card': int(active)}))
            page.context.close()
        t.check('У пізній кар’єрі однаковий код теж дає однакових пасажирів', runs[0] == runs[1] and len(runs[0]['log']) > 100, str([len(r['log']) for r in runs]))

        # --- Робочі тижні, зірки, трудова книжка й фінал
        page = new_page(); open_game(page)
        names = page.evaluate("[1, 5, 6, 15, 50, 57].map(formatCareerDay).join('; ')")
        t.check('День кар’єри - це тиждень і день тижня, а після 50-го - остання п’ятниця',
                names == "Тиждень 1, понеділок; Тиждень 1, п'ятниця; Тиждень 2, понеділок; Тиждень 3, п'ятниця; Тиждень 10, п'ятниця; Тиждень 10, п'ятниця", names)
        stars = page.evaluate('[0, 1, 3, 4, 99, null].map(getWeekStars).join()')
        t.check('Зірки тижня: жодної втрати - три, до трьох - дві, пройдено - одна', stars == '3,2,2,1,1,1', stars)
        posts = page.evaluate("[0, 2, 3, 5, 6, 9, 10].map(n => getPost(n).id).join()")
        t.check('Посади дають після 3-го, 6-го й 10-го тижня', posts == 'trainee,trainee,dispatcher,dispatcher,senior,senior,chief', posts)
        t.check('Записка є для кожного тижня', page.evaluate('WEEK_NOTES.length === CAREER_WEEKS && LAST_CAREER_DAY === 50'))
        week_end = "day => { state.cardOffer = null; hideCardPicker(); state.card = null; state.paused = false; state.day = day; state.timeElapsed = day * CAREER_DAY_DURATION - 0.01; updateGame(0.05); }"
        book = "JSON.stringify([loadBook().day, loadBook().stars.join(''), loadBook().wins])"
        lose = "() => handleLostPassenger(0, 0, { arch: 'courier', fromFloor: 5 })"
        page.click('#btnStartCareer'); page.evaluate(week_end, 4)
        t.check('Посеред тижня підсумку немає', not page.is_visible('#eveningWeek') and page.evaluate('state.stars.length === 0 && state.day === 5'))
        page.evaluate(lose); page.evaluate('returnToMenu()'); page.reload(wait_until='load'); page.click('#btnStartCareer')
        t.check('Втрата цього тижня переживає вихід і перезавантаження', page.evaluate('state.weekLost === 1 && state.day === 5'), page.evaluate('String(state.weekLost)'))
        page.evaluate(week_end, 5); text = page.inner_text('#eveningWeek')
        t.check('Після п’ятниці видно підсумок: тиждень, зірки, чого забракло, записка голови ОСББ',
                'Тиждень 1 пройдено' in text and 'Втрачено 1' in text and page.locator('#eveningWeek .stars .is-on').count() == 2 and page.evaluate('eveningWeek.textContent.includes(WEEK_NOTES[0])')
                and page.evaluate('state.weekLost === 0 && state.day === 6') and page.evaluate(book) == '[6,"2000000000",0]', f'{text} {page.evaluate(book)}')
        if shots: page.wait_for_timeout(300); page.screenshot(path=str(shots / '5-week-390.png'))
        page.reload(wait_until='load'); page.click('#btnStartCareer')
        t.check('Зірки кар’єри лишаються у збереженні, а підсумок удруге не з’являється', page.evaluate("state.stars.join() === '2'") and not page.is_visible('#eveningWeek'))
        page.evaluate(week_end, 15)
        t.check('Після 3-го тижня гравець стає диспетчером', 'Нова посада: диспетчер' in page.inner_text('#eveningWeek'), page.inner_text('#eveningWeek'))
        # Програш: рекорд і посада, а книжка лишається й нова кар'єра починається з нуля
        page.evaluate('() => { state.cardOffer = null; hideCardPicker(); state.paused = false; state.hearts = 1; }'); page.evaluate(lose)
        end = page.evaluate("[endGoal.textContent, endNewRecord.classList.contains('hidden')]")
        t.check('Звіт програшу: скільки до посади й новий рекорд', end == ['До старшого диспетчера забракло 15 днів', False], str(end))
        page.evaluate('returnToMenu()'); page.click('#btnStartCareer')
        fresh = page.evaluate('[state.day, state.coins, state.stars.length, state.bestDay]')
        t.check('Нова кар’єра починається з нуля, а книжка пам’ятає рекорд', fresh == [1, 0, 0, 16] and page.evaluate(book).startswith('[16,"2'), f'{fresh} {page.evaluate(book)}')
        page.evaluate(week_end, 5)
        t.check('У книжці лишаються найкращі зірки', page.evaluate('loadBook().stars[0] === 3 && loadBook().stars[2] === 3'), page.evaluate(book))
        page.evaluate('() => { state.cardOffer = null; hideCardPicker(); state.paused = false; state.hearts = 1; }'); page.evaluate(lose)
        end = page.evaluate('[endGoal.textContent, endNewRecord.classList.contains("hidden")]')
        t.check('Звіт гіршої спроби каже, скільки забракло до рекорду', end == ['До рекорду забракло 10 днів', True], str(end))
        # Старі збереження: без зірок, посеред тижня й далі за 50-й день
        old = "day => { lsSet(LS_CAREER_SAVE, JSON.stringify({ seed: 'OLD2', day, hearts: 4, coins: 10, totalEarned: 10, score: 100, maxCombo: 1, delivered: 5, cleanTrips: 0, lost: 7, upgrades: { doors: 1 }, shafts: [{ brandId: 'kone', locked: false, totalCarried: 5 }] })); lsSet(LS_BOOK, ''); lsSet(LS_LB, '[]'); returnToMenu(); }"
        page.evaluate(old, 13); page.click('#btnStartCareer')
        got = page.evaluate('[state.stars.join(), state.weekLost, state.bestDay, loadBook().stars.join("")]')
        t.check('Старе збереження: за пройдені тижні по зірці, рахунок цього тижня невідомий', got == ['1,1', None, 13, '1100000000'], str(got))
        page.evaluate(week_end, 15)
        t.check('Тиждень, початий до оновлення, дає одну зірку', page.evaluate('state.stars.join() === "1,1,1" && state.weekLost === 0'), page.evaluate('state.stars.join()'))
        page.evaluate(old, 57); page.click('#btnStartCareer'); beyond = page.evaluate('hudWeek.textContent + hudTimer.textContent'); page.evaluate(week_end, 57)
        t.check('Збереження після 50-го дня отримує фінал наприкінці цього дня', beyond == "Тиждень 10п'ятниця" and page.evaluate('state.won && state.gameOver && loadBook().wins === 1 && !lsGet(LS_CAREER_SAVE, "")') and page.is_visible('#gameOverModal'), beyond)
        page.evaluate(old, 57); page.click('#btnStartCareer'); page.evaluate('() => { lsSet(LS_LB, "[]"); state.hearts = 1; }'); page.evaluate(lose)
        got = page.evaluate('[endGoal.textContent, endGoalFill.style.width, endNewRecord.classList.contains("hidden"), LeaderboardService.getLocal()[0].day]')
        t.check('Програш після 50-го дня: до фіналу забракло дня, у таблиці це не перемога', got == ['До головного диспетчера забракло 1 день', '98%', True, 50], str(got))
        page.evaluate(old, 57); page.click('#btnStartCareer'); page.evaluate('() => { lsSet(LS_BOOK, JSON.stringify({ day: 50, stars: [], wins: 1 })); state.hearts = 1; }'); page.evaluate(lose)
        t.check('Хто вже пройшов кар’єру, тому звіт рахує до фіналу', page.evaluate('endGoal.textContent') == 'До фіналу забракло 1 день', page.evaluate('endGoal.textContent'))
        page.evaluate(old, 8); page.click('#btnStartCareer'); page.evaluate("() => { commitCareerCheckpoint(); saveCareerProgress(); returnToMenu(); startGame('career', { seed: 'FRND', duel: { nick: 'Олег', score: 9 }, careerSlot: 'challenge' }); recordCareerDay(20); returnToMenu(); incomingChallenge = null; startCareer(); state.hearts = 1; }"); page.evaluate(lose)
        got = page.evaluate('[state.day, state.careerSlot, endGoal.textContent, endNewRecord.classList.contains("hidden")]')
        t.check('Рекорд з виклику друга власна кар’єра теж враховує', got == [8, 'main', 'До рекорду забракло 12 днів', True], str(got))
        # Фінал
        page.evaluate('() => { lsSet(LS_BOOK, ""); lsSet(LS_LB, "[]"); returnToMenu(); }'); page.click('#btnStartCareer'); page.evaluate(week_end, 49); page.evaluate('() => { eveningModal.classList.add("hidden"); showCardPicker(); }')
        t.check('Перед останнім днем гра каже, що він останній', 'Останній день' in page.inner_text('#cardsInfo') and page.inner_text('#cardsTitle') == "Тиждень 10, п'ятниця", page.inner_text('#cardsInfo'))
        page.evaluate(week_end, 50)
        won = page.evaluate("""async () => { await lastEndSummary.ready; return [state.won, state.day, endSubtitle.textContent.includes(WEEK_NOTES.at(-1)), endGoal.textContent, btnPlayNewSeed.textContent, LeaderboardService.getLocal()[0].day,
          buildChallengeText(lastEndSummary).includes("Кар'єру пройдено!"), Boolean(lastEndSummary.picture), loadBook().wins, lsGet(LS_CAREER_SAVE, '')]; }""")
        t.check('Остання п’ятниця завершує кар’єру перемогою', won == [True, 50, True, 'Зірок 3 із 30', "Нова кар'єра", 51, True, True, 1, ''], str(won))
        if shots: page.wait_for_timeout(1600); page.screenshot(path=str(shots / '4-win-390.png'))
        page.evaluate('openLeaderboard("career")'); page.wait_for_selector('#leaderboardList .lb-row')
        t.check('Таблиця лідерів показує, хто пройшов кар’єру', "Кар'єру пройдено" in page.inner_text('#leaderboardList'), page.inner_text('#leaderboardList'))
        page.evaluate('() => { closeLeaderboard(); returnToMenu(); }')
        t.check('Посада головного диспетчера лишається в меню', 'Головний диспетчер' in page.evaluate('getMenuLedLines()'))
        page.evaluate('openAlbum()'); page.wait_for_timeout(450); page.click('#btnAlbumHouse')
        t.check('Переможець має в альбомі спільне фото', page.is_visible('#residentCard canvas') and "Весь під'їзд" in page.inner_text('#residentCard'))
        page.evaluate('() => { closeAlbum(); lsSet(LS_BOOK, "{зламано"); openAlbum(); }')
        t.check('Без перемоги спільного фото немає, а зламана книжка не заважає', not page.locator('#btnAlbumHouse').count() and 'Спільне фото' in page.inner_text('.album-house-note') and not page.errors, '; '.join(page.errors))
        page.context.close()
        for vp in (SMALL, PHONE, {'width': 412, 'height': 915}, {'width': 740, 'height': 360}):
            page = new_page(viewport=vp); open_game(page); page.evaluate('document.fonts.ready')
            bad = page.evaluate("""() => {
              const bad = [], cut = (where, sel) => document.querySelectorAll(sel).forEach(el => { const r = el.getBoundingClientRect(); if (r.width && (el.scrollWidth > el.clientWidth + 1 || r.left < 0 || r.right > innerWidth + 0.5)) bad.push(`${where}: ${el.className || el.id} ${el.textContent.trim().slice(0, 24)}`); });
              lsSet(LS_BOOK, JSON.stringify({ day: 34, stars: [3, 3, 3, 3, 3, 3, 0, 0, 0, 0], wins: 0 }));
              incomingChallenge = { mode: 'career', seed: 'FRND', duel: { nick: 'Оля', score: 123456 } }; openModeInfo('career'); modeLed.textContent = getModeLed({ day: 46 }); cut('виклик', '#modeLed'); closeModeInfo(); incomingChallenge = null;
              openModeInfo('career'); cut('книжка', '#modeBook, #modeBook *'); const go = btnModeGo.getBoundingClientRect(); if (go.bottom > innerHeight) bad.push('«Їдемо» поза екраном'); closeModeInfo();
              startGame('career'); state.score = 333333;
              for (let d = 46; d <= 50; d++) { state.day = d; updateHUD(true); cut('час', '#hudTimePill *'); if (hudScorePill.getBoundingClientRect().left - hudTimePill.getBoundingClientRect().right < 4) bad.push(`${hudTimer.textContent} торкається рахунку`); }
              for (let w = 1; w < CAREER_WEEKS; w++) for (const lost of [0, 2, 12]) { state.day = w * 5 + 1; state.cardOffer = getCardOffer('career-X', state.day); state.stars = Array(w).fill(3); state.delivered = 4321; state.totalEarned = 1234567; showEvening({ today: { day: w * 5, delivered: 88, earned: 23456, lost: 12 }, healed: true, week: { week: w, lost, stars: getWeekStars(lost), post: CAREER_POSTS.find(p => p.weeks === w) || null } }); cut(`тиждень ${w}`, '#eveningModal .sheet *');
                state.weekLost = lost; showEvening({ today: { day: w * 5 - 2, delivered: 88, earned: 23456, lost: 12 }, healed: true, week: null }); cut(`середа ${w}`, '#eveningModal .sheet *'); }
              state.cardOffer = null; hideCardPicker(); state.day = 50; state.won = true; state.stars = [3, 3, 3, 3, 3, 2, 2, 2, 1, 1]; state.hearts = 5; endGame();
              cut('фінал', '#gameOverModal button, #gameOverModal [id^=end]:not(.sr-only *)');
              startGame('career', { seed: 'ABCD', duel: { nick: 'Микола Довгонікий', score: 333333 }, careerSlot: 'challenge' }); state.cardOffer = null; state.score = 123456; state.day = 50; state.won = true; state.stars = [3, 3, 3, 3, 3, 2, 2, 2, 1, 1]; endGame();
              if (!/Лариса Петрівна[^]*забракло/.test(endSubtitle.textContent)) bad.push('фінал у виклику: ' + endSubtitle.textContent);
              cut('фінал у виклику', '#gameOverModal button, #gameOverModal [id^=end]:not(.sr-only *)');
              if (innerHeight > 600 && gameOverModal.scrollHeight > innerHeight) bad.push(`фінал: висота ${gameOverModal.scrollHeight}`);
              // Програш: хто забрав останнє серце, видно з будь-яким мешканцем
              gameOverModal.classList.add('hidden'); startGame('career'); state.cardOffer = null; hideCardPicker(); state.day = 34; state.stars = [3, 3, 3, 3, 3, 3]; state.hearts = 0; state.score = 333333; state.newResidents = ['grandma', 'vip'];
              for (const arch in ARCHETYPES) { state.gameOver = false; state.running = true; state.lastLost = { arch, fromFloor: 8 }; endGame(); cut(`програш (${arch})`, '#gameOverModal [id^=end]:not(.sr-only *), #gameOverModal .truncate'); }
              if (innerHeight > 600 && gameOverModal.scrollHeight > innerHeight) bad.push(`програш: висота ${gameOverModal.scrollHeight}`);
              return bad; }""")
            t.check(f'Тижні, книжку й фінал видно повністю ({vp["width"]}×{vp["height"]})', not bad and not page.errors, ', '.join(bad[:8] + page.errors))
            page.context.close()

        # --- Вечір після дня кар'єри
        page = new_page(); open_game(page, '#career=EVE'); page.click('#btnStartCareer')
        lose_one = "handleLostPassenger(0, 0, { arch: 'courier', fromFloor: 5 })"
        day_end = '() => { state.card = null; state.shield = 0; state.timeElapsed = state.day * CAREER_DAY_DURATION - 0.01; updateGame(0.05); }'
        page.evaluate("() => { state.delivered = 7; state.totalEarned = 90; %s; }" % lose_one); page.evaluate(day_end); text = page.inner_text('#eveningModal')
        nums = "[...document.querySelectorAll('#eveningStats b')].map(e => e.textContent).join('|')"
        t.check('Вечір показує день, скільки довезено, зароблено й утрачено', 'Тиждень 1, понеділок' in text and page.evaluate(nums) == '7|90 ₴|1', f'{text} {page.evaluate(nums)}')
        t.check('У будень вечір простий: без тижнів кар’єри й записки', not page.is_visible('#eveningBook') and not page.is_visible('#eveningWeek'))
        t.check('Увечері видно дні тижня й зірки, на які він іде', page.locator('#eveningDays .is-done').count() == 1 and page.locator('#eveningDays .stars .is-on').count() == 2, text)
        page.evaluate('() => { cardsShownAt = performance.now(); btnEveningAlbum.click(); }'); t.check('Дотик, призначений ліфту, не відкриває альбом', not page.is_visible('#albumModal'))
        page.wait_for_timeout(650); page.click('#btnEveningAlbum'); label = page.inner_text('#btnAlbumCareer'); page.wait_for_timeout(450); page.click('#btnAlbumCareer')
        t.check('З вечора можна зайти в альбом і повернутися', label == 'Назад' and page.is_visible('#eveningModal') and not page.is_visible('#albumModal') and not page.is_visible('#modeModal') and page.evaluate('state.day === 2'), label)
        page.evaluate("document.getElementById('btnNextDay').click()")
        t.check('Подвійний дотик, що закрив альбом, не починає нового дня', page.is_visible('#eveningModal'))
        page.evaluate("() => { const a = loadAlbum(); a.photos.push('grandma'); saveAlbum(a); renderEveningAlbum(); }"); fresh = page.inner_text('#btnEveningAlbum')
        page.wait_for_timeout(450); page.click('#btnEveningAlbum'); page.wait_for_timeout(450); page.click('#btnCloseAlbum')
        t.check('Нове фото видно ввечері, доки його не переглянули', 'Нове фото' in fresh and 'Нове фото' not in page.inner_text('#btnEveningAlbum'), fresh)
        page.wait_for_timeout(450); page.click('#btnNextDay')
        t.check('«Наступний день» веде до карток', page.is_visible('#cardsModal') and not page.is_visible('#eveningModal') and page.inner_text('#cardsTitle') == 'Тиждень 1, вівторок')
        page.wait_for_timeout(650); page.click('#cardsList button'); page.wait_for_selector('#cardsModal', state='hidden')
        # Втрата до перерви лишається втратою цього дня
        page.evaluate("() => { state.card = null; state.shield = 0; %s; returnToMenu(); }" % lose_one); page.evaluate("() => { startCareer(); pickDayCard(state.cardOffer[1]); state.delivered += 4; }"); page.evaluate(day_end)
        t.check('Другий вечір рахує лише свій день, а втрати до перерви не губить', page.evaluate(nums) == '4|0 ₴|1', page.inner_text('#eveningStats'))
        page.evaluate("() => { state.cardOffer = null; hideCardPicker(); state.paused = false; state.day = 5; }"); page.evaluate(day_end)
        t.check("Після п'ятниці - підсумок тижня й зірки цієї кар'єри", page.inner_text('#btnNextDay') == 'Наступний тиждень' and page.is_visible('#eveningWeek') and not page.is_visible('#eveningDay') and '2 із 30 зірок' in page.inner_text('#eveningBook'), page.inner_text('#eveningModal'))
        page.wait_for_timeout(650); page.click('#btnMenuFromEvening'); page.wait_for_selector('#eveningModal', state='hidden')
        t.check('З вечора можна вийти в меню, а продовження починається з карток', page.is_visible('#startModal') and page.evaluate("() => { startCareer(); return !cardsModal.classList.contains('hidden') && !isEveningOpen() && state.day === 6; }") and not page.errors, '; '.join(page.errors))
        page.evaluate("() => { const s = JSON.parse(lsGet(LS_CAREER_SAVE, '') || lsGet(LS_CAREER_CHALLENGE_SAVE, '')); delete s.dayLost; returnToMenu(); startGame('career', { seed: s.seed, save: s }); }")
        t.check('Збереження без лічильника втрат за день відкривається', page.evaluate('state.dayLost === 0 && state.day === 6') and not page.errors)
        page.context.close()
        for vp in ({'width': 360, 'height': 560}, {'width': 320, 'height': 568}, {'width': 740, 'height': 360}):
            page = new_page(viewport=vp); open_game(page); page.click('#btnStartCareer'); page.evaluate('() => { state.day = 15; }'); page.evaluate(day_end)
            low = page.evaluate('[btnNextDay.getBoundingClientRect().bottom, innerHeight]')
            t.check(f'Кнопку наступного дня видно без прокручування ({vp["width"]}×{vp["height"]})', low[0] <= low[1], str(low)); page.context.close()

        # --- «Звільнено»: наказ і штамп після програної кар'єри
        lose = "() => { state.hearts = 1; handleLostPassenger(0, 0, { arch: 'courier', fromFloor: 5 }); }"
        page = new_page(); open_game(page); page.click('#btnStartCareer')
        page.evaluate("() => { window.hits = 0; sfx.fired = () => hits++; sfx.stamp = () => {}; nicknameInput.value = '<b>Оля</b>'; startGame('career'); state.day = 23; state.score = 1200; }"); page.evaluate(lose)
        first = [page.is_visible('#firedScene'), page.is_visible('.fired-stamp'), page.is_visible('#btnFiredNext'), page.is_visible('#gameOverModal'), page.evaluate('hits')]
        page.touchscreen.tap(195, 740); page.touchscreen.tap(195, 780); early = page.is_visible('#firedScene')
        page.wait_for_selector('#btnFiredNext', state='visible'); text = page.inner_text('#firedSheet')
        t.check('Програна кар’єра: спершу наказ, потім один удар штампа й кнопка, звіт чекає', first == [True, False, False, False, 0] and early and page.is_visible('.fired-stamp') and page.evaluate('hits') == 1, str([first, early, page.evaluate('hits')]))
        t.check('Наказ каже, кого, з якої посади й через що звільнено', all(x in text for x in ('Тиждень 5, середа', 'Звільнити з посади диспетчера', '<b>Оля</b>', 'Усі серця втрачено.', "Останнє серце: кур'єр, 5-й поверх", 'Лариса Петрівна')), text)
        if shots: page.wait_for_timeout(300); page.screenshot(path=str(shots / '5-fired-390.png'))
        page.click('#btnFiredNext'); rest = page.evaluate("[gameOverModal.style.pointerEvents, firedNext, Boolean(lastEndSummary.ready)]")
        t.check('Зі сцени кнопка веде до звіту, і другий дотик його не чіпає', page.is_visible('#gameOverModal') and not page.is_visible('#firedScene') and rest == ['none', None, True], str(rest))
        page.evaluate("startGame('career')"); page.evaluate(lose); page.evaluate('returnToMenu()'); page.wait_for_timeout(1700)
        t.check('Вихід посеред сцени: штамп не б’є по меню', page.evaluate('hits') == 1 and not page.is_visible('#firedScene'))
        page.evaluate("startGame('career')"); page.evaluate(lose); page.evaluate('getBackAction()()')
        t.check('«Назад» зі сцени відкриває звіт', page.is_visible('#gameOverModal') and not page.is_visible('#firedScene'))
        page.evaluate("startGame('career', { seed: 'ABCD', careerSlot: 'challenge' })"); page.evaluate(lose)
        t.check('У виклику друга наказ не каже, що закінчено власну кар’єру', 'Виклик закінчено.' in page.inner_text('#firedSheet') and "Кар'єру" not in page.inner_text('#firedSheet'))
        others = []
        for run in ("startGame('shift'); endGame()", "startGame('hardcore'); state.lastLost = { arch: 'courier', fromFloor: 5 }; endGame()", "startGame('career'); state.day = 50; state.won = true; endGame()"):
            page.evaluate(f'() => {{ {run}; }}'); others.append(page.is_visible('#gameOverModal') and not page.is_visible('#firedScene'))
        t.check('Спринт, хардкор і фінал закінчуються без «Звільнено»', all(others) and not page.errors, str([others, page.errors]))
        page.context.close(); bad = []
        for w, h in ((320, 568), (360, 640), (390, 664), (412, 915), (360, 520), (568, 320), (844, 390)):
            page = new_page({'width': w, 'height': h}); page.emulate_media(reduced_motion='reduce'); open_game(page); page.click('#btnStartCareer')
            bad += [f'{w}×{h}: {x}' for x in page.evaluate('''() => { const bad = [];
              nicknameInput.value = 'Щщщщщщщщщщщщщщщ'; startGame('career', { seed: 'ABCD' }); state.day = 38; state.hearts = 0;
              for (let score = 0, seen = new Set(); seen.size < FIRED_NOTES.length && score < 400; score++) {
                state.score = score; const note = FIRED_NOTES[hashSeedStr(`ABCD-${score}`) % FIRED_NOTES.length]; if (seen.has(note)) continue; seen.add(note);
                for (const arch in ARCHETYPES) { state.lastLost = { arch, fromFloor: 8 }; showFired(() => {}); const over = firedSheet.scrollHeight - firedSheet.clientHeight; if (over > 0) bad.push(`${arch} +${over} ${note}`); }
              }
              const word = document.querySelector('.fired-stamp text').getBoundingClientRect(), key = btnFiredNext.getBoundingClientRect(), why = document.querySelector('.fired-why b').getBoundingClientRect();
              if (word.left < 0 || word.right > innerWidth || word.width < 150) bad.push('штамп не вміщується');
              if (key.height < 44 || key.bottom > innerHeight || why.bottom > key.top) bad.push('кнопка');
              return bad; }''')]
            if not page.is_visible('.fired-stamp') or not page.is_visible('#btnFiredNext'): bad.append(f'{w}×{h}: без руху нема штампа')
            page.context.close()
        t.check('Наказ зі штампом вміщується на кожен екран, а без анімацій з’являється одразу', not bad, '; '.join(bad[:6]))

        # --- Картка дня
        DAY_END = '() => { state.timeElapsed = state.day * CAREER_DAY_DURATION - 0.01; updateGame(0.05); }'
        page = new_page(); open_game(page, '#career=CARD'); page.click('#btnStartCareer')
        t.check('Перший день кар’єри починається без карток', page.evaluate('!state.cardOffer && !state.paused') and not page.is_visible('#cardsModal'))
        page.evaluate('() => { state.coins = 5000; }'); page.evaluate(DAY_END)
        offer = page.evaluate('state.cardOffer')
        t.check('Після дня настає вечір: гра чекає, картки ще попереду', page.is_visible('#eveningModal') and not page.is_visible('#cardsModal') and page.evaluate('state.paused && Boolean(state.cardOffer)'))
        page.evaluate("document.getElementById('btnNextDay').click()")
        t.check('Дотик, призначений ліфту, не закриває вечора', page.is_visible('#eveningModal'))
        page.keyboard.press('Escape'); page.keyboard.press('b'); page.wait_for_timeout(650); page.click('#btnNextDay')
        t.check('Після дня гра чекає на вибір однієї з трьох карток', page.evaluate('state.day === 2 && state.paused') and page.locator('[data-day-card]:visible').count() == 3)
        page.click(f'[data-day-card="{offer[0]}"]')
        t.check('Дотик, призначений ліфту, не вибирає картку', page.evaluate('state.card === null'))
        page.keyboard.press('Escape'); page.keyboard.press('b'); page.keyboard.press('b')
        t.check('Паузою чи магазином вибір не обійти', page.evaluate('state.paused && Boolean(state.cardOffer)') and page.is_visible('#cardsModal'))
        page.wait_for_timeout(650)
        box = page.locator(f'[data-day-card="{offer[2]}"]').bounding_box()
        for _ in range(2): page.touchscreen.tap(box['x'] + box['width'] - 20, box['y'] + 20); page.wait_for_timeout(50)
        page.wait_for_selector('#cardsModal', state='hidden')
        t.check('Подвійний дотик по картці не купує шахту й не відправляє ліфт', page.evaluate('state.shafts[1].locked && state.shafts.every(s => !s.queue.length && s.state !== "moving")'), page.evaluate('JSON.stringify([state.coins, state.shafts.map(s => [s.locked, s.state, s.queue])])'))
        t.check('Платна картка списує свою ціну й запускає день',
                page.evaluate('id => state.card === id && !state.paused && state.coins === 5000 - getCardPrice(CARD_MAP[id], 2)', offer[2]) and not page.is_visible('#cardsModal'))
        # Запізнілий дотик: екран карток уже зник, а палець ще влучає в край зачиненої шахти
        edge = page.evaluate('() => { const r = canvas.getBoundingClientRect(); return [r.left + getShaftX(1) + getShaftW(1) / 2, r.top + layout.roofH + 4.5 * layout.floorH]; }')
        page.evaluate('id => { state.coins = 5000; state.cardOffer = [id]; pickDayCard(id); }', offer[0]); page.touchscreen.tap(*edge)
        t.check('Запізнілий дотик після вибору картки не купує шахту', page.evaluate('state.shafts[1].locked && state.coins === 5000'))
        page.wait_for_timeout(700); page.touchscreen.tap(*edge)
        t.check('За мить шахта купується як завжди', page.evaluate('!state.shafts[1].locked && state.coins < 5000'))
        page.reload(wait_until='load'); page.click('#btnStartCareer')
        t.check('Після перезавантаження той самий вибір і ранкові гроші', page.evaluate('state.cardOffer') == offer and page.evaluate('state.coins') == 5000)
        opening = page.evaluate('() => { const s = state, before = s.waitingByFloor.flat().length; pickDayCard(s.cardOffer[1]); return [before, s.waitingByFloor.flat().length]; }')
        t.check('Перші пасажири продовженої кар’єри приходять після вибору картки', opening == [0, 3], str(opening))
        page.reload(wait_until='load'); page.click('#btnStartCareer')
        page.evaluate('() => { state.coins = 0; showCardPicker(); }')
        t.check('Без грошей платна картка недоступна, безкоштовні лишаються',
                page.is_disabled(f'[data-day-card="{offer[2]}"]') and page.is_enabled(f'[data-day-card="{offer[0]}"]') and not page.evaluate('id => pickDayCard(id)', offer[2]))
        page.wait_for_timeout(650); page.click('#btnMenuFromCards'); page.wait_for_selector('#cardsModal', state='hidden')
        t.check('З екрана карток можна вийти в меню', page.is_visible('#startModal') and not page.is_visible('#cardsModal'))
        fx = page.evaluate("""() => {
          state = createState('career', { seed: 'FX', day: 5 });
          const lose = card => { state.card = card; state.shield = getCardFx('shield'); state.hearts = 5; for (let i = 0; i < 3; i++) handleLostPassenger(0, 0, { arch: 'courier', fromFloor: 5 }); return state.hearts; };
          const hearts = [null, 'inspection', 'insurance'].map(lose); state.gameOver = false; state.running = true;
          const stop = (card, brand, doors) => { state.card = card; state.upgrades.doors = doors; const s = state.shafts[0]; s.brandId = brand; s.passengers = []; state.waitingByFloor[4] = []; arriveAtFloor(s, 4); return s.doorTimer; };
          const doors = [['sovlift', 0], ['kone', 3]].map(([b, d]) => [stop('polite', b, d) / stop(null, b, d), stop('sticky', b, d) / stop(null, b, d)].map(x => +x.toFixed(2)));
          state.card = 'treat'; togglePause(); const today = document.getElementById('pauseNote').textContent; togglePause();
          state.card = 'insurance'; const golden = n => { state.shield = n; updateHUD(true); return document.querySelectorAll('#hudHeartsPill .heart.is-gold').length; }, shields = [golden(2), golden(0)];
          const rate = card => { state.card = card; return getBreakdownRate(BRAND_MAP.sovlift); };
          const patience = card => { state.card = card; state.waitingByFloor[3] = []; spawnPassenger({ fromFloor: 3, toFloor: 1, arch: 'manager', bobPhase: 0 }); return state.waitingByFloor[3][0].maxPatience; };
          return { hearts, doors, today, shields, crew: rate('crew'), worse: rate('savings') > rate(null), patience: [patience('rush') < 27, patience(null) === 27, patience('treat') > 27] };
        }""")
        t.check('Картки змінюють серця, двері, поломки, терпіння, напис на паузі й золоті серця', fx == {'hearts': [2, 0, 4], 'doors': [[0.65, 1.3]] * 2, 'today': 'Сьогодні: Кава всім', 'shields': [2, 0], 'crew': 0, 'worse': True, 'patience': [True, True, True]}, str(fx))
        offers = page.evaluate("""() => { const bad = []; for (let s = 0; s < 200; s++) for (let d = 2; d < 40; d++) {
          const a = getCardOffer('career-S' + s, d), b = getCardOffer('career-S' + s, d + 1);
          if (a.some(id => b.includes(id))) bad.push(`${s}/${d} повтор`);
          if (d < 4 && a.some(id => CARD_MAP[id].hard)) bad.push(`${s}/${d} важка`);
        } return bad; }""")
        t.check('Картки не повторюються два дні поспіль, а перші дні без найважчих', not offers, str(offers[:3]))
        t.check('Екран карток без помилок у консолі', not page.errors, '; '.join(page.errors))

        upg = page.evaluate("""() => {
          state = createState('career', { seed: 'UPG', day: 12 }); state.card = null;
          const rate = lvl => { state.upgrades.toolkit = lvl; return getBreakdownRate(BRAND_MAP.sovlift); };
          const board = lvl => { state.upgrades.doors = lvl; const s = state.shafts[0]; s.passengers = []; state.waitingByFloor[4] = [];
            spawnPassenger({ fromFloor: 4, toFloor: 1, arch: 'manager', bobPhase: 0 }); state.waitingByFloor[4][0].patience = 5; arriveAtFloor(s, 4); return s.passengers[0].patience; };
          return { rate: [1, 2, 3].map(l => +(rate(l) / rate(0)).toFixed(2)), board: [0, 1, 3].map(board) };
        }""")
        t.check('Валіза механіка зменшує поломки, а змащені двері заспокоюють тих, хто сів', upg == {'rate': [0.8, 0.6, 0.4], 'board': [9.5, 12.5, 18.5]}, str(upg))

        # --- Чого вже немає: бліц (версії 7.12-7.16), зміна дня, ліга. Старі посилання й збереження не ламають гру й нічого не обіцяють
        bad = []
        no_blitz, no_league = 'Бліцу в грі більше немає', "Ліги під'їзду зараз немає"
        for newcomer in (True, False):
            for hash_, text in (('#blitz=ABCD&beat=Олег:1950', no_blitz), ('#blitz=ABCD', no_blitz), ('#blitz=', no_blitz), ('#BLITZ=abcd&beat=%:', no_blitz), ('#liga=ABCDEF&name=Свої', no_league), ('#liga=', no_league)):
                page = new_page(newcomer=newcomer); page.goto(url + hash_, wait_until='load')
                got = page.evaluate("[incomingChallenge, menuNotice.classList.contains('hidden'), location.hash, toastContainer.textContent, leagueInvite]")
                if got != [None, True, '', text, None]: bad.append(f'{hash_}: {got}')
                if page.evaluate("toastContainer.getBoundingClientRect().bottom > Math.min(...[...document.querySelectorAll('.menu-console, .menu-console > .led')].filter(el => el.offsetParent).map(el => el.getBoundingClientRect().top))"): bad.append(f'{hash_}: напис закриває кнопки')
                page.click('#btnStartShift')
                if not page.evaluate("state.mode === 'shift' && !state.duel") or page.errors: bad.append(f'{hash_}: не спринт; ' + '; '.join(page.errors))
                page.context.close()
        page = new_page(); open_game(page); page.evaluate("location.hash = '#blitz=ABCD&beat=Олег:1950'"); page.wait_for_function("location.hash === ''", polling=50)
        if page.is_visible('#seedChallengeBanner') or page.errors: bad.append('посилання у відкритій грі')
        t.check('Старі посилання на бліц і лігу відкривають звичайне меню з поясненням', not bad, '; '.join(bad))
        today = page.evaluate('getDailyCode()'); open_game(page, f'#shift={today}&beat=Олег:900'); text = page.inner_text('#seedChallengeText'); page.click('#btnStartShift')
        t.check('Старий виклик на зміну дня - звичайна дуель у спринті', text == 'Тебе викликає Олег: побий 900 у спринті' and page.evaluate('state.duel.score === 900 && state.dailyDay === null') and not page.errors, text)
        page.evaluate("() => { state.score = 950; endGame(); }"); text = page.evaluate('buildChallengeText(lastEndSummary)')
        if page.is_visible('#endDaily') or page.is_visible('#endLeague') or 'Спринт: 950 очок за 3 хвилини' not in text or page.evaluate('getProtocolMode(lastEndSummary)') != 'Спринт': bad.append(text)
        page.evaluate('returnToMenu()')
        keep = page.evaluate("""() => { const keep = { [LS_DAILY]: JSON.stringify({ day: getDailyDay() - 1, best: 500, streak: 9, sick: 0 }), [LS_LEAGUE]: JSON.stringify({ code: 'ABCDEF', name: 'Свої', tag: 'abcdefghi', from: 0, here: '', sent: {}, seen: 0 }), [LS_LEAGUE_DAYS]: '{"20000":{"score":5}}' };
          for (const [k, v] of Object.entries(keep)) lsSet(k, v); return keep; }""")
        page.goto('about:blank'); page.goto(url, wait_until='load'); seen = page.inner_text('#startModal') + page.evaluate('getMenuLedLines().join()')
        page.click('#btnStartShift'); page.evaluate('() => { state.score = 700; state.delivered = 9; endGame(); }'); seen += page.inner_text('#gameOverModal'); page.click('#btnEndLb')
        page.wait_for_function("!leaderboardList.textContent.includes('Завантаження')", polling=50); seen += page.inner_text('#leaderboardModal'); page.evaluate('() => { closeLeaderboard(); returnToMenu(); }')
        words = re.findall(r"(?i)зміна дня|зміні дня|ліга|лігу|поспіль|лікарнян\w*|рекорд дня", seen)
        if words or page.is_visible('#leagueModal'): bad.append(str(words))
        if page.evaluate('keys => Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)]))', list(keep)) != keep: bad.append('збереження змінилися')
        t.check('Серію, рекорд дня й лігу ніде не видно, але збереження чекають на місці', not bad and not page.errors, '; '.join(bad + page.errors))
        page.evaluate("openLeaderboard('shift')"); lone = [page.is_visible('#lbScopeSeed'), page.is_visible('#lbScopeGlobal')]; page.evaluate('closeLeaderboard()')
        t.check('У меню таблиця лідерів має лише вкладки режимів', lone == [False, False], str(lone))
        page.evaluate("""() => { playerNickname = 'Оля'; nicknameInput.value = 'Оля'; lsSet(LS_LB, JSON.stringify([
          { nickname: 'Оля', mode: 'blitz', seed: 'AB23', score: 9900, bestLift: 'Вжух Про', delivered: 20, cleanTrips: 2, day: 1, ts: 1 },
          { nickname: 'Оля', mode: 'shift', seed: 'AB23', score: 700, bestLift: 'Вжух Про', delivered: 20, cleanTrips: 2, day: 1, ts: 2 }])); refreshMenu(); }""")
        led = page.evaluate('getMenuLedLines().join()'); tables = []
        for tab in ('shift', 'hardcore', 'career'):
            for scope in ('global', 'seed'):
                page.evaluate('([tab, scope]) => openLeaderboard(tab, scope)', [tab, scope]); page.wait_for_function("!leaderboardList.textContent.includes('Завантаження')", polling=50)
                tables.append(page.inner_text('#leaderboardList'))
        page.evaluate('closeLeaderboard()'); page.click('#btnStartShift'); page.evaluate('() => { state.score = 800; state.delivered = 9; endGame(); }')
        kept = page.evaluate("LeaderboardService.getLocal().filter(r => r.mode === 'blitz' && r.score === 9900).length")
        t.check('Старий рекорд бліцу не плутається зі спринтом і не губиться', 'Рекорд спринту 700' in led and '9900' not in led + ''.join(tables) and '700' in tables[0]
                and page.is_visible('#endNewRecord') and kept == 1 and not page.errors, str([led, tables, kept, page.errors]))
        page = new_page(daily=True); open_game(page); page.evaluate("async () => { startDailyShift(); openLeaderboard('shift', 'seed'); }")
        rows = [page.is_visible('#lbScopeSeed')]; page.click('#lbTabCareer'); rows.append(page.is_visible('#lbScopeSeed'))
        t.check('«Зміна дня» в таблиці - лише про спринт', rows == [True, False], str(rows))
        page = new_page(); open_game(page)
        t.check('Бліцу немає ні в меню, ні в таблиці', 'Бліц' not in page.content() and page.evaluate("[...document.querySelectorAll('#leaderboardModal .key-tab')].map(b => b.id).join()") == 'lbTabShift,lbTabHardcore,lbTabCareer,lbScopeGlobal,lbScopeSeed')

        # --- Посилання
        page = new_page(); open_game(page, '#shift=ABCD&beat=100%:500')
        # Коротке посилання читається назад без втрат у кожному режимі, навіть із рідкісними літерами
        lost = page.evaluate('''() => { const lost = [], was = location.href;
          for (const nick of ['Alex', 'Оля', "Мар'яна", 'Ґалаґан Їжак', 'х-_~ .!)', 'a~b', 'Ліфт😀', '100%', 'Щ'.repeat(16), '№1’ʼ', 'Дмитро']) for (const mode of ['shift', 'hardcore', 'career']) for (const score of [1, 10622, 999999]) {
            const hash = getShortHash({ mode, seed: 'LK5D', score, held: 172 }, nick); history.replaceState(null, '', hash); const got = JSON.stringify(parseUrlHash());
            if (got !== JSON.stringify({ mode, seed: 'LK5D', duel: { nick, score, ...(mode === 'hardcore' && { held: 172 }) } }) || !/^#[\\w.~%!'()*-]+\\w$/.test(hash)) lost.push(hash + ' ' + got); }
          history.replaceState(null, '', was); return lost; }''')
        t.check('Коротке посилання зберігає режим, код зміни, рахунок, час і нікнейм', not lost, '; '.join(lost[:5]))
        bad = []
        for hash_, want in (('#hLK5D-~nrvP-872.4s', 'Тебе викликає Оля: протримайся в хардкорі 2:52 і набери 10 622'), ('#sLK5D-Alex-41k', 'Тебе викликає Alex: побий 5240 у спринті'), ('#cLK5D-Alex-gwc&fbclid=a-b1', "Тебе викликає Alex: побий 21 900 у кар'єрі"),
                            ('#sLK5D-~%%%-41k', 'Виклик друга: спринт із тими самими пасажирами'), ('#hLK5D-%-zzz.zzzz', 'Тебе викликає %: побий 46 655 у хардкорі'), ('#hLK5D-~nr', 'Виклик друга: хардкор із тими самими пасажирами'), ('#hLK5D-%7EnrvP-872.4s', 'Тебе викликає Оля: протримайся в хардкорі 2:52 і набери 10 622')):
            page = new_page(); open_game(page, hash_); text = page.inner_text('#seedChallengeText').replace('\u00a0', ' ')
            if text != want or page.errors: bad.append(f'{hash_}: {text} {page.errors}')
            page.context.close()
        page = new_page(); open_game(page, '#hLK5D-~nrvP-872.4s'); page.click('#btnStartShift'); got = page.evaluate('[state.mode, state.seed, { nick: state.duel.nick, score: state.duel.score, held: state.duel.held }]')
        if got != ['hardcore', 'LK5D', {'nick': 'Оля', 'score': 10622, 'held': 172}]: bad.append(str(got))
        page.reload(wait_until='load')
        if 'Оля' not in page.inner_text('#seedChallengeText'): bad.append('після перезавантаження виклик зник')
        t.check('Виклик за коротким посиланням відкривається в кожному режимі, а зіпсований не ламає гру', not bad, '; '.join(bad))
        page = new_page(); open_game(page, '#shift=ABCD&beat=100%:500')
        t.check('Пошкоджене посилання не ламає запуск', not page.errors and page.is_visible('#seedChallengeBanner'), '; '.join(page.errors))

        # --- Магазин
        page = new_page(); open_game(page); page.click('#btnStartShift')
        page.evaluate('() => { state.coins = 1000; }')
        page.click('#btnShop'); page.click('#shopTabLifts'); page.dblclick('#btnBannerUnlock')
        t.check('Подвійний дотик у магазині купує лише одну шахту', page.evaluate('state.coins === 920'))
        page.click('#btnBannerUnlock')  # кнопка сама вмикається за мить
        page.click('[data-buy-lift="otis"]')
        page.click('#shopTabUpgrades'); page.click('[data-buy-upg="doors"]')
        t.check('Магазин: дві шахти, ліфт і апгрейд списують правильну суму',
                page.evaluate('state.coins === 1000 - 80 - 200 - 420 - 90 && state.shafts[0].brandId === "sovlift" && state.shafts[1].brandId === null && state.shafts[2].brandId === "otis" && state.upgrades.doors === 1'),
                str(page.evaluate('state.coins')))
        # Швидкий подвійний дотик в одне місце: список перемалювався, і під пальцем уже інша ціна
        twice = """selector => { const b = document.querySelector(selector).getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
          for (let i = 0; i < 2; i++) document.elementFromPoint(x, y).closest('button')?.click(); }"""
        page.evaluate("() => { state.coins = 99999; shopBoughtAt = -Infinity; state.shafts[0].brandId = 'sovlift'; shopSelectedShaft = 0; showShopTab('upgrades'); }")
        page.evaluate(twice, '[data-buy-upg="coffee"]'); page.evaluate("() => { shopBoughtAt = -Infinity; showShopTab('lifts'); }")
        page.evaluate(twice, '[data-buy-lift="huinyan"]'); got = page.evaluate('[state.upgrades.coffee, state.shafts[0].brandId]')
        page.wait_for_timeout(1000)
        t.check('Подвійний дотик у магазині купує один ліфт і один рівень', got == [1, 'huinyan'] and page.is_enabled('[data-buy-lift="otis"]'), str(got))
        page.click('#btnCloseShop')
        t.check('Після магазину гра йде далі', page.evaluate('!state.paused'))

        # --- Кінець зміни
        page.evaluate('() => { playerNickname = "Тест"; state.score = 1234; state.timeElapsed = SHIFT_DURATION - 0.01; updateGame(0.05); }')
        t.check('Зміна завершується звітом', page.is_visible('#gameOverModal'))
        page.wait_for_function('LeaderboardService.getLocal().some(r => r.nickname === "Тест" && r.score === 1234)', timeout=3000)
        t.check('Результат потрапляє в таблицю лідерів', True)
        t.check('Звіт показує, скільки забракло до наступного рангу',
                page.inner_text('#endGoal') == 'До рангу B забракло 1766 очок', page.inner_text('#endGoal'))
        page.evaluate('() => { window.__copied = ""; delete Navigator.prototype.share; copyTextToClipboard = text => { window.__copied = text; }; }')
        page.click('#btnShareChallenge')  # одразу, доки картинка ще малюється
        page.wait_for_function('window.__copied', polling=100)
        text = page.evaluate('window.__copied')
        t.check('Текст виклику містить код зміни й рахунок', re.fullmatch(r'Спринт: 1234 очки за 3 хвилини\nМожеш краще\?\nhttp\S+#s[A-Z0-9]{4,6}-~[\w-]+-ya', text), text)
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
          for (let i = 0; i < lost; i++) handleLostPassenger(0, 0, { arch: 'courier', fromFloor: 5 });
          if (!state.gameOver) endGame();
          const text = id => { const el = document.getElementById(id); return el.classList.contains('hidden') ? '' : el.textContent; };
          return [text('endGoal'), text('endNewRecord') ? 'рекорд' : '', text('endLost')].join(' | ');
        }"""
        # «Ілля» - ще й вигаданий гравець старих версій: чужий результат не має стати рекордом тезки
        for name, args, want in (
            ('перша гра', ['shift', 'AAAA', 3000, 2], 'До рангу A забракло 3000 очок | рекорд | 2'),
            ('гірше за рекорд', ['shift', 'BBBB', 1799, 0], 'До рангу B забракло 1201 очка |  | 0'),
            ('краще лише в цій зміні', ['shift', 'BBBB', 2000, 0], 'До рангу B забракло 1000 очок |  | 0'),
            ('рекорд повторено', ['shift', 'CCCC', 3000, 0], 'До рангу A забракло 3000 очок |  | 0'),
            ('новий рекорд', ['shift', 'CCCC', 8500, 0], 'Найвищий ранг! | рекорд | 0'),
            ('за крок до рангу', ['shift', 'DDDD', 8499, 0], 'До рангу S забракло 1 очка |  | 0'),
            ('ранг і рекорд однаково далеко', ['shift', 'DDDD', 6200, 0], 'До рангу S забракло 2300 очок |  | 0'),
            ('кар’єра рахує дні до посади', ['career', 'AAAA', 0, 5], 'До диспетчера забракло 15 днів |  | 5')):
            page.evaluate('() => { LeaderboardService.isRealistic = () => true; }')
            got = page.evaluate(report, args)
            t.check(f'Звіт: {name}', got == want, got)
        page.click('#btnFiredNext')  # останній звіт - програна кар'єра, він чекає під «Звільнено»
        shared = page.evaluate("""async () => {
          const out = [];
          copyTextToClipboard = () => out.push('копія');
          const fail = name => () => { out.push('вікно'); return Promise.reject(new DOMException('', name)); };
          await lastEndSummary.ready;
          for (const share of [data => { out.push(/Можеш краще\\?\\nhttp\\S+#[sc]\\w+-/.test(data.text) ? 'вікно' : 'без посилання'); return Promise.resolve(); }, fail('AbortError'), fail('NotAllowedError'), () => { throw new Error(); }, undefined]) {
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
        page.evaluate('closeLeaderboard()')
        # Картинка результату йде друзям разом із посиланням, а посилання ще й копіюється: деякі застосунки гублять текст
        shared = page.evaluate("""async () => {
          const out = [], copy = copyTextToClipboard; copyTextToClipboard = text => { out.push(/#[sc]\\w+-/.test(text) ? 'копія' : '?'); return true; };
          const set = (name, value) => Object.defineProperty(navigator, name, { value, configurable: true });
          set('canShare', () => true); set('share', data => { out.push(data.files ? 'дочекалися картинки' : 'без картинки'); return Promise.resolve(); });
          state.hearts = 1; endGame(); await shareChallenge(); await new Promise(r => setTimeout(r)); out.splice(0, out.length - 1);
          await lastEndSummary.ready;
          const pic = lastEndSummary.picture, img = await createImageBitmap(pic);
          out.push(`${pic.type} ${img.width}x${img.height}`, pic.size < 500000 ? 'легка' : `важка ${pic.size}`);
          set('share', data => { out.push(`${data.files ? 'картинка' : 'без картинки'} ${/\\nhttp\\S+#[sc]\\w+-/.test(data.text) ? 'з посиланням' : 'без посилання'}, ${data.text.startsWith('Можеш краще?') ? 'лише заклик' : 'з результатом'}`); return Promise.resolve(); });
          set('canShare', data => data.files.length === 1); shareChallenge(); await new Promise(r => setTimeout(r));
          set('canShare', () => false); shareChallenge(); await new Promise(r => setTimeout(r));
          set('canShare', undefined); shareChallenge(); await new Promise(r => setTimeout(r));
          set('canShare', () => true); set('share', () => Promise.reject(new DOMException('', 'NotAllowedError'))); copyTextToClipboard = text => { out.push(text.startsWith('Можеш краще?') ? 'заклик' : 'результат'); return true; }; shareChallenge(); await new Promise(r => setTimeout(r));
          copyTextToClipboard = copy; return out.join(' / ');
        }""")
        t.check('Картинка йде друзям разом із викликом, а де не можна - лише текст',
                shared == 'дочекалися картинки / image/jpeg 1080x1350 / легка / копія / картинка з посиланням, лише заклик / без картинки з посиланням, з результатом / без картинки з посиланням, з результатом / заклик / результат', shared)
        page.wait_for_function('() => !document.getElementById("gameOverModal").style.pointerEvents', polling=100)  # щойно відкритий звіт мить не приймає дотиків
        t.check('Після таблиці лідерів знову видно звіт', page.evaluate(on_top, 'gameOverModal'))
        page.evaluate('() => { startGame("shift"); lsSet(LS_LB, "[null]"); LeaderboardService.submit = async () => false; endGame(); }')
        t.check('Пошкоджена таблиця в пам’яті не ховає звіт', page.is_visible('#gameOverModal'))

        page = new_page(); open_game(page); page.click('#btnStartCareer')
        page.evaluate('() => { handleLostPassenger(0, 0, { arch: "courier", fromFloor: 5 }); handleLostPassenger(0, 0, { arch: "courier", fromFloor: 5 }); commitCareerCheckpoint(); saveCareerProgress(); }')
        page.reload(wait_until='load'); page.click('#btnStartCareer')
        t.check('Кар’єра пам’ятає втрачених після перезавантаження', page.evaluate('state.lost === 2'), str(page.evaluate('state.lost')))
        page.evaluate('() => { const s = JSON.parse(lsGet(LS_CAREER_SAVE)); delete s.lost; lsSet(LS_CAREER_SAVE, JSON.stringify(s)); }')
        page.reload(wait_until='load'); page.click('#btnStartCareer')
        page.evaluate('() => { state.hearts = 1; handleLostPassenger(0, 0, { arch: "courier", fromFloor: 5 }); }')
        page.click('#btnFiredNext')
        t.check('Старе збереження відкривається, а невідоме число втрачених - це риска', page.inner_text('#endLost') == '-', page.inner_text('#endLost'))
        # Картинки для звіту вантажаться на вимогу: ні зависла мережа, ні помилка не мають забрати файл у «Поділитися»
        for how, route in (('зависли', lambda q: None), ('недоступні', lambda q: q.abort())):
            slow = new_page(); open_game(slow); slow.route(re.compile(r'/img/look/(report-lift|[a-z]+-photo)[.]webp'), route); slow.click('#btnStartShift')
            got = slow.evaluate("async () => { endGame(); await Promise.race([lastEndSummary.ready, new Promise(r => setTimeout(r, 4000))]); return Boolean(lastEndSummary.picture); }")
            t.check(f'Картинка результату складається, навіть коли картинки {how}', got and not slow.errors, '; '.join(slow.errors))
            slow.context.close()
        for vp in (SMALL, {'width': 390, 'height': 664}, PHONE, {'width': 412, 'height': 915}):
            page = new_page(viewport=vp, daily=True); open_game(page)
            page.evaluate('document.fonts.ready')
            cut = page.evaluate("""() => {
              playerNickname = 'Тест'; LeaderboardService.isRealistic = () => true;
              LeaderboardService.submit({ nickname: 'Тест', mode: 'career', seed: 'AAAA', score: 11111 });
              startGame('career', { seed: 'BBBB' });
              Object.assign(state, { score: 11888, totalEarned: 123456, delivered: 1234, lost: 118, day: 28, cleanTrips: 118, maxCombo: 5 });
              Object.assign(state.shafts[0], { brandId: 'schindler', totalCarried: 1234 });
              endGame();
              const modal = document.getElementById('gameOverModal'), bad = modal.scrollHeight > innerHeight ? [`висота ${modal.scrollHeight}`] : [];
              for (const el of modal.querySelectorAll('button, [id^=end], .truncate')) if (!el.closest('.sr-only') && el.scrollWidth > el.clientWidth + 1 && el.clientWidth) bad.push(el.id || el.textContent.trim().slice(0, 20));
              return bad;
            }""")
            t.check(f'Звіт уміщується на екрані ({vp["width"]}×{vp["height"]})', not cut, ', '.join(cut))
            high = page.evaluate("""() => {
              LeaderboardService.submit({ nickname: 'Тест', mode: 'shift', seed: 'AAAA', score: 11111 });
              startGame('shift', { seed: getDailyCode(), duel: { nick: 'Олександр', score: 9000 } }); state.score = 4000; state.newResidents = ['grandma', 'vip']; endGame();
              return [document.getElementById('gameOverModal').scrollHeight - innerHeight, Math.round(document.getElementById('endPicture').getBoundingClientRect().height)];
            }""")
            t.check(f'Звіт дуелі у зміні дня з новим фото теж уміщується ({vp["width"]}×{vp["height"]})', high[0] <= 0 and high[1] >= 220, f'зайвих {high[0]}, картинка {high[1]}')
            if shots: page.wait_for_timeout(300); page.screenshot(path=str(shots / f'7-report-duel-{vp["width"]}-{vp["height"]}.png'))
            if shots: page.wait_for_timeout(1200); page.screenshot(path=str(shots / f'7-report-{vp["width"]}-{vp["height"]}.png'))
            page.context.close()

        page = new_page(viewport=SMALL); open_game(page)
        fakes = json.dumps([{'nickname': n, 'mode': 'shift', 'seed': s, 'score': sc, 'bestLift': 'KONE DX', 'delivered': 112, 'day': 1}
                            for n, s, sc in (('Олександр', 'TOP1', 5650), ('Ілля', 'TOP2', 4280))])
        t.check('Без власних ігор таблиця порожня, без вигаданих гравців', page.evaluate("async () => (await LeaderboardService.fetchRecords('shift')).length === 0"))
        page.evaluate('fakes => lsSet(LS_LB, fakes)', fakes)
        own = page.evaluate('''async () => { const isNew = await LeaderboardService.submit({ nickname: 'Олександр', mode: 'shift', seed: 'AB23',
          score: 1000, bestLift: 'KONE DX', delivered: 40, cleanTrips: 10, day: 1 });
          const rows = await LeaderboardService.fetchRecords('shift');
          return isNew && rows.length === 1 && rows[0].score === 1000; }''')
        t.check('Вигадані гравці зі старого збереження зникають, а тезка бачить свій рекорд', own)
        t.check('Локальна перевірка не пише у справжню базу', page.evaluate('FIREBASE_DB_URL === "" && !LeaderboardService.isCloud'))

        # --- Спільний рейтинг: замість Firebase відповідає тест
        cloud, asked, cors = {'shift': {}, 'career': {}}, [], {'Access-Control-Allow-Origin': '*'}
        def fake_firebase(route):
            req = route.request
            if req.method == 'OPTIONS': return route.fulfill(status=200, headers={**cors, 'Access-Control-Allow-Methods': '*', 'Access-Control-Allow-Headers': '*'})
            mode, *rec_id = req.url.split('/scores/')[1].split('.json')[0].split('/')
            if req.method == 'PUT':
                cloud[mode][rec_id[0]] = json.loads(req.post_data)
                return route.fulfill(json={}, headers=cors)
            if rec_id: return route.fulfill(content_type='application/json', body=json.dumps(cloud[mode].get(rec_id[0])), headers=cors)
            asked.append(req.url)
            route.fulfill(content_type='application/json', body=json.dumps(cloud[mode] or None), headers=cors)
        config = re.sub(r"const FIREBASE_DB_URL = .*", "const FIREBASE_DB_URL = 'https://lifter.test';", (ROOT / 'js/config.js').read_text())
        def cloud_page(handler):
            page = new_page(viewport=SMALL)
            page.route('**/js/config.js*', lambda r: r.fulfill(content_type='text/javascript', body=config))
            page.route('https://lifter.test/**', handler)
            open_game(page)
            return page
        def board(page):
            page.evaluate("openLeaderboard('shift')")
            page.wait_for_function("!document.getElementById('leaderboardList').textContent.includes('Завантаження')", timeout=10000, polling=100)
            return page.inner_text('#leaderboardList')
        first, second = cloud_page(fake_firebase), cloud_page(fake_firebase)
        text = board(first)
        t.check('Спільний рейтинг: порожня база не показує вигаданих гравців', text == 'Записів ще немає. Перше місце вільне!', text)
        first.evaluate('''async () => { for (const score of [900, 1500, 1200]) await LeaderboardService.submit({ nickname: 'Аня', mode: 'shift', seed: 'AB23',
          score, bestLift: 'KONE DX', delivered: 40, cleanTrips: 10, day: 1 }); await LeaderboardService.pendingSubmit; }''')
        text = board(second)
        t.check('Спільний рейтинг: другий телефон бачить найкращий результат одним рядком', text.count('Аня') == 1 and '1500' in text, text)
        t.check('Спільний рейтинг: завантажуються лише найкращі записи', all('orderBy=' in u and 'limitToLast=' in u for u in asked), str(asked))
        t.check('Спільний рейтинг: час запису ставить сервер', all(r['ts'] == {'.sv': 'timestamp'} for r in cloud['shift'].values()))
        if shots: second.screenshot(path=str(shots / '5-leaderboard.png'))
        # Вигадані рахунки, які правила бази пропускали до 7.36.1: день 1000 у спринті, рейсів більше, ніж людей на них, людей більше, ніж приходить
        fake = {'nickname': 'Хитрун', 'mode': 'shift', 'seed': 'AB23', 'score': 9000, 'bestLift': 'Вжух Про', 'delivered': 100, 'cleanTrips': 20, 'day': 1, 'ts': 1}
        forged = [{**fake, 'day': 1000, 'score': 362000}, {**fake, 'cleanTrips': 60}, {**fake, 'delivered': 290, 'score': 40000}]
        cloud['shift'].update({f'_forged{i}'.ljust(20, 'x'): r for i, r in enumerate(forged)})
        text = board(second)
        t.check('Спільний рейтинг: вигадані рахунки в таблицю не потрапляють', 'Хитрун' not in text and 'Аня' in text, text)
        for i in range(len(forged)): del cloud['shift'][f'_forged{i}'.ljust(20, 'x')]
        honest = second.evaluate("""() => [{ mode: 'shift', delivered: 141, cleanTrips: 47, score: 13000, day: 1 }, { mode: 'hardcore', delivered: 250, cleanTrips: 60, score: 21000, day: 1 },
          { mode: 'career', delivered: 28, cleanTrips: 9, score: 2500, day: 1 }, { mode: 'career', delivered: 3400, cleanTrips: 900, score: 350000, day: 51 }].map(r => LeaderboardService.isRealistic(r)).join()""")
        t.check('Спільний рейтинг: найкращі можливі результати межі не відсікають', honest == 'true,true,true,true', honest)
        offline = cloud_page(lambda r: r.abort())
        text = board(offline)
        offline.evaluate('''async () => { await LeaderboardService.submit({ nickname: 'Аня', mode: 'shift', seed: 'AB23',
          score: 900, bestLift: 'KONE DX', delivered: 40, cleanTrips: 10, day: 1 }); }''')
        own = board(offline)
        t.check("Спільний рейтинг: без зв'язку гра це каже й показує власні результати", 'зараз недоступний' in text and 'зараз недоступний' in own
                and 'Аня' in own and 'Олександр' not in own and not offline.errors, own)
        if shots: offline.screenshot(path=str(shots / '6-leaderboard-offline.png'))
        offline.unroute('https://lifter.test/**'); offline.route('https://lifter.test/**', fake_firebase)
        rows = lambda: [r['score'] for r in cloud['shift'].values() if r['score']]; before = len(rows())  # без записів, які займають нікнейми
        for _ in range(2): back = board(offline)
        t.check("Спільний рейтинг: результат без інтернету надсилається, щойно є зв'язок, і лише раз",
                len(rows()) == before + 1 and rows()[-1] == 900 and 'недоступний' not in back, str(cloud['shift']))
        # Гравець уже грав цю зміну до запуску рейтингу й тепер зіграв гірше
        old = cloud_page(fake_firebase)
        old.evaluate('''async () => { const rec = { nickname: 'Богдан', mode: 'shift', seed: 'CD45', bestLift: 'KONE DX', delivered: 40, cleanTrips: 10, day: 1 };
          lsSet(LS_LB, JSON.stringify([{ ...rec, score: 2000, ts: 1 }]));
          for (const score of [700, 800]) await LeaderboardService.submit({ ...rec, score }); await LeaderboardService.pendingSubmit; }''')
        t.check('Спільний рейтинг: найкращий результат, зіграний до запуску, теж потрапляє в хмару',
                [r['score'] for r in cloud['shift'].values() if r['nickname'] == 'Богдан' and r['score']] == [2000], str(cloud['shift']))

        # --- Скидання 26.12.2026: усі починають з нуля, рівно один раз
        t.check('Спільний рейтинг: нові записи мають позначку й проходять правила бази', all(re.fullmatch(r'_-[0-9A-Za-z]{18}', i) for i, r in cloud['shift'].items() if r['score']), str(list(cloud['shift'])))
        old_rec = {'nickname': 'Давній', 'mode': 'shift', 'seed': 'AB23', 'score': 5000, 'bestLift': 'KONE DX', 'delivered': 90, 'cleanTrips': 10, 'day': 1, 'ts': 1}
        aside, cloud['shift'] = cloud['shift'], {'-P9hWtcoJKONN_E-En3x': old_rec, 'H0050000123456789abc': {**old_rec, 'seed': 'HAB23', 'score': 0}, 'X005000_0123456789ab': {**old_rec, 'seed': 'XAB23', 'score': 0, 'bestLift': '1:47'}, '_2CrY2ZpUdBnNZ7CYEyB': old_rec, '_-0123456789abcdefgh': {**old_rec, 'nickname': 'Новенька', 'score': 700}}
        tables = [board(cloud_page(fake_firebase))]; hard = cloud_page(fake_firebase)
        tables.append(hard.evaluate("async () => (await LeaderboardService.fetchRecords('hardcore')).map(r => r.nickname).join()")); cloud['shift'] = aside
        t.check('Спільний рейтинг: записи до скидання й зі старої версії гри в таблиці не потрапляють', 'Новенька' in tables[0] and 'Давній' not in tables[0] and tables[1] == '', str(tables))
        old_saves = {'liftrush_tut_v6': '1', 'liftrush_hints_v6': '{}', 'liftrush_nick_v6': 'Давній', 'liftrush_lb_v6_s2': json.dumps([{**old_rec, 'pending': True}]), 'liftrush_career_save_v6': json.dumps({'seed': 'WXYZ', 'day': 6, 'hearts': 3, 'coins': 1, 'score': 1, 'shafts': []}),
                     'liftrush_career_challenge_v6': json.dumps({'seed': 'QWER', 'day': 6, 'hearts': 3, 'coins': 1, 'score': 1, 'shafts': []}), 'liftrush_own_hash_v6': '#shift=AB23', 'liftrush_daily_v6': '{"day":20000,"best":5,"streak":1}', 'liftrush_album_v1': '{"rides":{},"photos":["sofa"],"seen":[]}',
                     'liftrush_book_v1': '{"day":34,"stars":[3],"wins":1}', 'liftrush_league_v1': '{"code":"ABCDEF"}', 'liftrush_league_days_v1': '{}', 'liftrush_played_v1': '1', 'liftrush_stats_v6': '{"day":20447,"done":["people"],"wait":{"2026-12-25":["people"]}}', 'liftrush_safe_v6': '1'}
        # Два покоління старих ключів: до 7.31.0 і від неї до 7.50.0
        middle_saves = {re.sub(r'_v\d(_s2)?$', '_v7', k): v for k, v in old_saves.items() if 'safe' not in k}
        kept = {'liftrush_mute_v6': '1', 'liftrush_music_v6': '0', 'foreign_key': 'x'}
        put_old = 'saves => { for (const [k, v] of Object.entries(saves)) localStorage.setItem(k, v); }'
        clean = '''() => [isNewcomer(), playerNickname, lsGet(LS_TUT, ''), loadCareerSave('main'), loadCareerSave('challenge'), loadBook().day, loadBook().wins, loadAlbum().photos.length, LeaderboardService.getLocal().length, loadDaily(), location.hash, Boolean(incomingChallenge)]'''
        zero, bad = [True, '', '', None, None, 0, 0, 0, 0, None, '', False], []
        for saves, hash_ in [(saves, hash_) for saves in (old_saves, middle_saves) for hash_ in ('', '#shift=AB23', '#career=WXYZ')]:
            page = new_page(newcomer=True, nick=None); page.goto(url); page.evaluate('localStorage.clear()'); page.evaluate(put_old, {**saves, **kept})
            page.goto('about:blank'); page.goto(url + hash_, wait_until='load'); got = page.evaluate(clean)
            left = page.evaluate('Object.keys(localStorage).sort()'); music = page.evaluate('[sfx.muted, music.off]')
            if got != zero or [k for k in left if k in saves] or not all(k in left for k in kept) or music != [True, True] or page.errors: bad.append([hash_, got, left, music, page.errors])
        t.check('Скидання: старий гравець починає з нуля, а звук лишається таким, як був', not bad, str(bad))
        old_saves.update(middle_saves)
        # Нове не зникає, навіть якщо стара версія в іншій вкладці знову записала своє
        page.evaluate("""() => { nicknameInput.value = 'Нова'; startGame('career'); coach.lesson = null; state.day = 4; commitCareerCheckpoint(); saveCareerProgress(); recordCareerDay(4); lsSet(LS_TUT, '1'); lsSet(LS_ALBUM, JSON.stringify({ rides: {}, photos: ['sofa'], seen: [] }));
          LeaderboardService.saveLocal([{ nickname: 'Нова', mode: 'shift', seed: 'CD45', score: 900, delivered: 40, cleanTrips: 1, day: 1, bestLift: '', ts: 5 }]); }""")
        fresh_keys = "() => JSON.stringify(Object.keys(localStorage).filter(k => k.endsWith('_v8') && k !== LS_PLAYED).sort().map(k => [k, localStorage[k]]))"; before = page.evaluate(fresh_keys); again = []
        for _ in range(2): page.evaluate(put_old, old_saves); page.goto('about:blank'); page.goto(url, wait_until='load'); again.append(page.evaluate("[playerNickname, loadCareerSave('main').day, getOwnBest('shift', 'Нова'), loadAlbum().photos.length]"))
        t.check('Скидання спрацьовує раз: нові результати лишаються, а записане старою версією зникає', again == [['Нова', 4, 900, 1]] * 2 and page.evaluate(fresh_keys) == before and page.evaluate("OLD_LS.every(k => localStorage.getItem(k) === null)"), str([again, before, page.evaluate(fresh_keys)]))
        page = new_page(newcomer=True); page.goto(url); page.evaluate(put_old, old_saves); page.goto('about:blank'); page.goto(url + '#career=WXYZ&beat=%D0%9E%D0%BB%D1%8F:300', wait_until='load')
        t.check('Скидання: посилання друга з рахунком лишається викликом', page.evaluate("incomingChallenge && incomingChallenge.duel && incomingChallenge.duel.score") == 300)
        page.context.close()

        # --- Хардкор: живе у вікні спринту, має свої правила, рекорд, посилання й таблицю
        page = new_page(); open_game(page); page.tap('#btnStartShift')
        t.check('Другий дотик подвійного по «Спринту» не вибирає хардкор', page.evaluate("(document.querySelector('#modeKinds [data-kind=hardcore]').click(), shownMode)") == 'shift'); page.wait_for_timeout(450)
        view = "[Math.round(modeKinds.getBoundingClientRect().top), modeTitle.textContent, modeLines.innerText, [...document.querySelectorAll('#modeKinds .is-on')].map(b => b.textContent).join()]"
        usual = page.evaluate(view); page.tap('#modeKinds [data-kind=hardcore]'); hard = page.evaluate(view); waits = page.evaluate('state.isDemo'); page.tap('#btnModeGo')
        begun = page.evaluate("[state.mode, state.shafts.map(s => s.brandId + s.locked).join(), location.hash === '#hardcore=' + state.seed, isNewcomer()]")
        t.check('Хардкор вибирають у вікні спринту: вкладки стоять на місці, текст міняється, гру починає «Їдемо»', usual[0] == hard[0] and usual[1] == hard[1] == 'Спринт' and (usual[3], hard[3]) == ('Звичайний', 'Хардкор')
                and '50 очок' in usual[2] and 'програють усі' in hard[2] and '50 очок' not in hard[2] and waits and begun == ['hardcore', 'konefalse,schindlerfalse,otisfalse', True, False], str([usual, hard, waits, begun]))
        # «Кров» є лише у вікні хардкору, вікна не розпирає, а в того, хто вимкнув рух, просто стоїть
        blood = "(box => [getComputedStyle(box).backgroundImage.includes('svg'), box.scrollWidth > box.clientWidth, document.getAnimations().filter(a => String(a.animationName).startsWith('blood')).length])(document.querySelector('#modeModal .console'))"
        other = new_page(); open_game(other); other.tap('#btnStartShift'); other.wait_for_timeout(450); seen = [other.evaluate(blood)]
        for kind in ('hardcore', 'shift'): other.tap(f'#modeKinds [data-kind={kind}]'); seen.append(other.evaluate(blood))
        other.emulate_media(reduced_motion='reduce'); other.tap('#modeKinds [data-kind=hardcore]'); seen.append(other.evaluate(blood)); other.tap('#btnModeClose'); other.tap('#btnStartCareer'); seen.append(other.evaluate(blood))
        t.check('«Кров» стікає лише у вікні хардкору й не рухається в тих, хто вимкнув рух', seen == [[False, False, 0], [True, False, 5], [False, False, 0], [True, False, 0], [False, False, 0]] and not other.errors, str([seen, other.errors])); other.context.close()
        # Магазину немає: ні кнопок, ні чайових, ні слова про гроші
        page.evaluate("() => { openShop('lifts', 0); window.__popups = []; const add = addPopup; addPopup = (x, y, text, ...more) => { window.__popups.push(text); add(x, y, text, ...more); }; }"); page.keyboard.press('b')
        ride = page.evaluate("""() => { const s = state.shafts[0]; s.passengers = [{ id: 9001, arch: 'vip', isVip: true, fromFloor: 1, toFloor: 1, patience: 20, maxPatience: 20, bobPhase: 0 }]; arriveAtFloor(s, 1);
          return [state.delivered, state.score > 0, state.coins, state.totalEarned, window.__popups.join().includes('₴')]; }""")
        page.click('#btnPause'); page.click('#btnHelp'); help_ = page.inner_text('#helpRows'); page.click('#btnHelpClose'); page.click('#btnResume')
        t.check('У хардкорі магазин зачинено: чайових немає, а шпаргалка каже про скарги', ride == [1, True, 0, 0, False] and not page.is_visible('#liftBar') and not page.is_visible('#shopModal') and not page.evaluate('state.paused')
                and not re.search(r'(?i)чайов|магазин|платить|грош|апгрейд|серц', help_) and 'скаргу' in help_, str([ride, help_]))
        # Кур'єр у спринті має позначку ₴, бо платить більше. У хардкорі не платить ніхто
        page.evaluate("""() => { window.texts = () => { const proto = CanvasRenderingContext2D.prototype, write = proto.fillText, seen = []; proto.fillText = function (text, ...at) { if (!wall) seen.push(String(text)); return write.call(this, text, ...at); };
          render(); proto.fillText = write; return seen; };
          // Стіни шахт із номерами поверхів гра малює про запас, по одній за кадр. Ці номери не рахуємо
          let wall = false; const paint = paintShaft; paintShaft = (...a) => { wall = true; paint(...a); wall = false; }; }""")
        marks = page.evaluate("""() => ['shift', 'hardcore'].map(mode => { startGame(mode, { seed: 'ABCD' }); spawnPassenger({ arch: 'courier', fromFloor: 5, toFloor: 1, bobPhase: 0 }); const seen = texts(); return [seen.length > 0, seen.includes('₴')]; })""")
        t.check('Позначку ₴ на кур’єрі видно лише там, де є чайові', marks == [[True, True], [True, False]], str(marks))
        # Розклад капостей: усі вісім по разу, порядок вирішує лише код зміни, коротких подій немає
        plan = page.evaluate("""() => { const bad = [], first = new Set(), orders = new Set();
          for (let i = 0; i < 400; i++) { const key = `hardcore-T${i}`, plan = getMischiefPlan(key), ids = plan.map(m => m.id), events = createEventTimeline('hardcore', key); first.add(ids[0]); orders.add(ids.join());
            if (new Set(ids).size !== MISCHIEFS.length || ids.join() !== getMischiefPlan(key).map(m => m.id).join()) bad.push(`${key}: ${ids}`);
            for (let t = 0; t < 300; t += 0.5) if (events.at(t)) bad.push(`${key}: подія на ${t} с`);
            const counts = [0, 29.9, 30, 209.9, 210, 900].map(t => getMischiefsAt(plan, t).length).join(); if (counts !== '1,1,2,7,8,8') bad.push(counts); }
          return [bad.slice(0, 5), first.size, orders.size > 390]; }""")
        t.check('Хардкор: щопівхвилини нова капость, жодна не повторюється й не минає, порядок вирішує код', plan == [[], 8, True], str(plan))
        # Тихий хардкор для перевірок: без капостей, поломок і чужих пасажирів. Капості й людей ставить сама перевірка
        CALM = """startGame('hardcore', { seed: 'ABCD' }); state.mischiefPlan = []; state.mischiefs = []; state.breakdownRngs = state.breakdownRngs.map(() => () => 1); state.passengerTimeline.takeUntil(900); state.waitingByFloor.forEach(q => q.splice(0));
          const run = sec => { for (let i = 0; i < Math.round(sec * 60); i++) updateGame(1 / 60); }, take = id => MISCHIEFS.find(m => m.id === id), lifts = () => state.shafts.map(s => s.brandId).join(), park = (...floors) => floors.forEach((y, i) => Object.assign(state.shafts[i], { y, state: 'idle', queue: [], targetFloor: null, passengers: [] }));
          const who = (id, fromFloor, patience = 0.001) => ({ id, arch: 'manager', fromFloor, toFloor: 1, patience, maxPatience: 20, bobPhase: 0 });"""
        fx = page.evaluate("() => { " + CALM + """ const s = state.shafts[0], ratio = ([a, b]) => +(b / a).toFixed(2);
          const both = (id, read) => [null, id].map(x => { state.mischiefs = x ? [take(x)] : []; state.waitingByFloor.forEach(q => q.splice(0)); park(1, 1, 1); return read(); });
          const spread = kinds => { let n = 0; for (let i = 0; i < 300; i++) { const key = `hardcore-T${i}`; if (kinds(getMischiefPlan(key)[0].id)) n += createPassengerTimeline('hardcore', key, () => null).takeUntil(29.9).length; } return n; };
          const crowds = Array.from({ length: 300 }, (_, i) => getMischiefPlan(`hardcore-T${i}`)[0].id === 'crowd').filter(Boolean).length;
          const seen7 = () => texts().filter(w => w === '7').length;
          return { doors: ratio(both('doors', () => { arriveAtFloor(s, 4); return s.doorTimer; })),
            slow: ratio(both('slow', () => { Object.assign(s, { y: 1, state: 'moving', targetFloor: 8 }); let n = 0; while (s.state === 'moving' && n < 3000) { updateGame(1 / 60); n++; } return n; })),
            rush: ratio(both('rush', () => { spawnPassenger({ arch: 'manager', fromFloor: 3, toFloor: 1, bobPhase: 0 }); return state.waitingByFloor[3][0].maxPatience; })),
            rust: +both('rust', () => getBreakdownRate(BRAND_MAP.kone)).reduce((a, b) => b - a).toFixed(2),
            boxes: both('boxes', () => ELEVATOR_BRANDS.map(b => getLiftSeats({ brandId: b.id })).join()),
            crowd: +((spread(id => id === 'crowd') / crowds) / (spread(id => id !== 'crowd') / (300 - crowds))).toFixed(1),
            dark: both('dark', () => { render(); const empty = seen7(); spawnPassenger({ arch: 'manager', fromFloor: 3, toFloor: 7, bobPhase: 0 }); const asks = texts().includes('?'), hall = seen7() - empty; park(1, 1, 1); s.passengers = [state.waitingByFloor[3].pop()]; return [asks, hall, seen7() - empty > 0]; }) }; }""")
        caps = page.evaluate('ELEVATOR_BRANDS.map(b => b.weightCap)')
        t.check('Кожна капость робить саме те, що каже', fx == {'doors': 3.5, 'slow': fx['slow'], 'rush': 0.82, 'rust': 0.09, 'boxes': [','.join(map(str, caps)), ','.join(str(min(c, max(3, c - 2))) for c in caps)], 'crowd': 1.2, 'dark': [[False, 1, True], [True, 0, True]]}
                and 1.8 <= fx['slow'] <= 2.1, str(fx))
        cat = page.evaluate("() => { " + CALM + """ state.mischiefPlan = [take('cat')]; park(4, 4, 4); const [a, b] = state.shafts, said = [], add = addPopup; addPopup = (...p) => { said.push(p[2]); add(...p); };
          run(5); const bored = state.catJumps; Object.assign(a, { y: 1, state: 'moving', targetFloor: 8, queue: [5] }); b.passengers = [who(1, 4, 20)]; run(0.6); addPopup = add;
          const to = a.targetFloor, first = [bored, state.catJumps, to !== 8, a.queue.length, said.includes(`Мяу! На ${to}-й`), a.catTimer > 0, b.state, b.y, Math.round(state.catAt - state.timeElapsed)];
          run(3); const came = a.y === to; dispatchShaftToFloor(0, to > 4 ? 1 : 8); run(0.2);
          const jumps = key => [0, 1, 2, 3].map(n => getCatJump(key, n).join()).join(); return [...first, came, a.targetFloor === (to > 4 ? 1 : 8), jumps('hardcore-ABCD') === jumps('hardcore-ABCD'), jumps('hardcore-ABCD') !== jumps('hardcore-ABCE')]; }""")
        t.check('Кіт на пульті: ліфт, що їде, забуває зупинки й рушає не туди, ліфти, що стоять, не чіпає, для одного коду однаково', cat == [0, 1, True, 0, True, True, 'idle', 4, 7, True, True, True, True], str(cat))
        # Скарга: ліфт гіршає на клас, дві скарги поспіль не ближче за три секунди, а коли гіршати нікуди - кінець
        worse = page.evaluate("() => { " + CALM + """ const out = [], note = () => out.push(lifts()); state.timeElapsed = 35;
          park(1, 5, 8); state.waitingByFloor[6] = [who(1, 6), who(2, 6)]; run(1 / 60); note();
          run(2.9); out.push([state.lost, state.waitingByFloor[6].length, state.waitingByFloor[6][0].patience]); run(0.2); note();
          state.waitingByFloor[8] = [who(3, 8)]; run(1); arriveAtFloor(state.shafts[2], 8); run(3); out.push([state.lost, state.shafts[2].passengers.length]); note();
          park(1, 5, 8); state.shafts[0].passengers = [who(4, 6)]; run(1 / 60); note();
          state.complaintAt = 0; triggerBreakdown(state.shafts[2]); state.waitingByFloor[8] = [who(5, 8)]; run(1 / 60); note(); out.push(state.shafts[2].state);
          let more = 0; while (!state.gameOver && more < 20) { state.complaintAt = 0; state.waitingByFloor[3] = [who(10 + more, 3)]; run(1 / 60); more++; }
          note(); return [...out, more, state.lost, state.gameOver]; }""")
        t.check('Скарга робить гіршим ліфт поруч, а з кабіни - саме її ліфт. Між скаргами три секунди, врятований не скаржиться, десята закінчує гру',
                worse == ['kone,otis,otis', [1, 1, 0], 'kone,huinyan,otis', [2, 1], 'kone,huinyan,otis', 'schindler,huinyan,otis', 'schindler,huinyan,huinyan', 'idle', 'sovlift,sovlift,sovlift', 6, 10, True][:len(worse)] and len(worse) == 12, str(worse))
        # Остання мить: гіршати вже нікуди, усі терплять ще щонайменше 10 секунд, а кожен довезений додає решті секунду. Доти такого немає
        stand = page.evaluate("() => { " + CALM + """ const cab = state.shafts[0], said = [], add = addPopupStack, left = () => state.waitingByFloor[6].map(p => +p.patience.toFixed(1)).join();
          addPopupStack = (x, y, items) => { said.push(items.map(i => i.text).filter(w => / с$/.test(w)).join()); add(x, y, items); };
          const ride = n => { cab.passengers = Array.from({ length: n }, (_, i) => who(50 + i, 4, 15)); arriveAtFloor(cab, 1); };
          park(1, 5, 8); state.waitingByFloor[6] = [who(1, 6, 4), who(2, 6, 15), { ...who(3, 6, 5), maxPatience: 8 }]; ride(2); const out = [left()];
          state.shafts.forEach((s, i) => { s.brandId = i ? 'sovlift' : 'huinyan'; }); cab.passengers = [who(4, 4, 2)]; state.waitingByFloor[2] = [who(5, 2)]; updateGame(1 / 600); out.push(isLastChance(), left(), Math.round(cab.passengers[0].patience));
          ride(2); out.push(left()); addPopupStack = add; run(9.9); out.push(state.gameOver); run(0.2); return [...out, state.gameOver, said.join('|')]; }""")
        t.check('Остання мить: усі терплять ще 10 секунд, а кожен довезений додає решті секунду', stand == ['4,15,5', True, '10,15,10', 10, '12,17,10', False, True, '|+2 с'], str(stand))
        # Справжній кінець гри й усе, чим гравець хвалитиметься
        page.evaluate("() => { " + CALM + """ state.mischiefPlan = getMischiefPlan('hardcore-ABCD'); state.shafts.forEach(s => { s.brandId = 'sovlift'; }); Object.assign(state, { timeElapsed: 65, score: 2500, delivered: 21 }); run(1 / 60);
          updateHUD(); window.__last = [infoStripTitle.textContent, infoStripSub.textContent, state.gameOver, hudTimer.textContent]; state.waitingByFloor[5] = [{ ...who(1, 5), arch: 'courier' }]; run(1 / 60); }""")
        last = page.evaluate('[...window.__last, state.gameOver]'); text = page.evaluate('buildChallengeText(lastEndSummary)')
        drawn = page.evaluate("""() => { const proto = CanvasRenderingContext2D.prototype, write = proto.fillText, seen = []; proto.fillText = function (w, ...at) { seen.push(String(w)); return write.call(this, w, ...at); };
          paintOffscreen(PROTOCOL_W, PROTOCOL_H, 1, c => { paintSheet(c, lastEndSummary); paintResult(c, lastEndSummary, 1, 1); }); proto.fillText = write; return seen; }""")
        t.check('Хардкор: про останню скаргу рядок угорі попереджає навіть під час новини про капость, а час на екрані росте', last == ['Ще скарга - і кінець!', 'кожен довезений +1 с', False, '1:05', True] and page.is_visible('#gameOverModal'), str(last))
        t.check('Звіт і картинка хардкору кажуть, скільки очок і скільки протримано', all(w in drawn for w in ['очок, протримано 1:05', 'Новий рекорд!', 'B', 'Година пік: ліфтер']) and any(w.startswith('Хардкор • ') for w in drawn)
                and page.evaluate('endHeld.textContent') == 'Протримано 1:05. ' and page.inner_text('#endGoal') == 'До рангу A забракло 3500 очок', str([drawn, page.inner_text('#endGoal')]))
        t.check('Виклик із хардкору веде в хардкор і хвалиться часом', text.startswith('Хардкор: 2500 очок, протримано 1:05\nМожеш краще?\nhttp') and re.search(r'#hABCD-~[\w-]+-1xg\.1t$', text) and '—' not in text, text)
        page.wait_for_function('() => !document.getElementById("gameOverModal").style.pointerEvents', polling=100)
        page.click('#btnReplaySameSeed'); again = page.evaluate('[state.mode, state.seed, state.shafts.map(s => s.brandId).join(), state.lost]'); page.evaluate("() => { state.lastLost = { arch: 'vip', fromFloor: 2 }; endGame(); }")
        page.wait_for_function('() => !document.getElementById("gameOverModal").style.pointerEvents', polling=100); page.click('#btnPlayNewSeed')
        fresh = page.evaluate('[state.mode, state.shafts.map(s => s.brandId).join()]'); page.click('#btnPause'); page.click('#btnMenuFromPause'); page.wait_for_timeout(450); page.tap('#btnStartShift'); kept = page.evaluate(view)[3]
        page.wait_for_timeout(450); page.tap('#modeKinds [data-kind=shift]'); page.tap('#btnModeGo'); usual = page.evaluate('[state.mode, state.shafts.map(s => s.locked).join(), state.mischiefs.length, isLastChance()]')
        t.check('Повтор і нова зміна теж у хардкорі, і знову з найкращих ліфтів', again == ['hardcore', 'ABCD', 'kone,schindler,otis', 0] and fresh == ['hardcore', 'kone,schindler,otis'], str([again, fresh]))
        t.check('Гра пам’ятає вибраний спринт, а звичайний після хардкору такий, як був', kept == 'Хардкор' and usual == ['shift', 'false,true,true', 0, False] and page.is_visible('#liftBar') and not page.errors, str([kept, usual, page.errors]))
        page.click('#btnPause'); usual = page.evaluate('pauseMischiefs.childElementCount'); page.click('#btnHelp'); t.check('У спринті шпаргалка, як і раніше, розповідає про чайові, а пауза - без капостей', 'чайові' in page.inner_text('#helpRows') and usual == 0)
        # Виклик друга зберігає режим, а вибору за викликом немає
        bad = []
        for newcomer in (True, False):
            for hash_, want, title in (('#hardcore=abcdef&beat=Олег:900&held=107', ['hardcore', 'ABCDE', 900, 107], 'Хардкор'), ('#hardcore=ABCD&beat=Олег:900', ['hardcore', 'ABCD', 900, None], 'Хардкор'), ('#hardcore=ABCD&beat=Олег:900&held=-5', ['hardcore', 'ABCD', 900, None], 'Хардкор'),
                                       ('#hardcore=ABCD', ['hardcore', 'ABCD', 0, None], 'Хардкор'), ('#shift=ABCD&beat=Олег:900&held=107', ['shift', 'ABCD', 900, None], 'Спринт'), ('', ['shift', '', 0, None], 'Спринт')):
                page = new_page(newcomer=newcomer); page.goto(url + hash_, wait_until='load')
                if hash_ and page.evaluate("[btnStartShift, btnStartCareer].map(b => b.classList.contains('is-lit'))") != [True, False]: bad.append(f'{hash_}: світиться не «Спринт»')
                if 'hardcore' in hash_ and 'хардкор' not in page.inner_text('#seedChallengeText'): bad.append(page.inner_text('#seedChallengeText'))
                if want[3] and 'протримайся в хардкорі 1:47 і набери 900' not in page.inner_text('#seedChallengeText'): bad.append(page.inner_text('#seedChallengeText'))
                page.tap('#btnStartShift'); page.wait_for_timeout(450)
                if page.is_visible('#modeKinds') == bool(hash_): bad.append(f'{hash_ or "без виклику"}, новачок {newcomer}: вкладки')
                if page.inner_text('#modeTitle') != title: bad.append(f'{hash_}: вікно «{page.inner_text("#modeTitle")}»')
                if page.evaluate(blood)[0] != (title == 'Хардкор'): bad.append(f'{hash_}: «кров» не там')
                page.tap('#btnModeGo'); got = page.evaluate('[state.mode, state.seed, state.duel ? state.duel.score : 0, state.duel && state.duel.held || null]')
                if got != (want if hash_ else ['shift', got[1], 0, None]) or page.errors: bad.append(f'{hash_}: {got} {page.errors}')
                page.context.close()
        t.check('Виклик друга зберігає режим: хардкор починає хардкор, спринт - спринт', not bad, '; '.join(bad))
        page = new_page(newcomer=True); page.goto(url, wait_until='load'); page.tap('#btnStartShift'); page.wait_for_timeout(450); shown = page.evaluate(view)[3]; page.tap('#modeKinds [data-kind=hardcore]'); page.tap('#btnModeGo')
        t.check('Хардкор можна вибрати ще до першої гри, хоча спершу вибрано звичайний спринт', shown == 'Звичайний' and page.evaluate('[state.mode, Boolean(coach.lesson)]') == ['hardcore', True] and not page.errors, str([shown, page.errors]))
        page = new_page(); open_game(page, '#hardcore=ABCD&beat=Олег:900&held=107'); page.click('#btnStartShift'); page.wait_for_timeout(50); go_back()
        stops = [page.is_visible('#pauseOverlay') and page.evaluate("state.paused && state.mode === 'hardcore'")]; go_back(); stops.append(not page.evaluate('state.paused'))
        page.evaluate("() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }"); stops.append(page.evaluate('state.paused'))
        page.click('#btnRestartFromPause'); stops.append(page.evaluate("state.paused && btnRestartFromPause.textContent !== RESTART_LABEL"))
        page.click('#btnMenuFromPause'); page.wait_for_timeout(450); left = page.evaluate('[incomingChallenge.mode, incomingChallenge.seed, incomingChallenge.duel.score, incomingChallenge.duel.held, seedChallengeText.textContent]')
        held = page.evaluate("""() => { startGame('hardcore', { seed: 'ABCD', duel: incomingChallenge.duel }); state.passengerTimeline.takeUntil(900); state.waitingByFloor.forEach(q => q.splice(0)); state.shafts.forEach(s => { s.passengers = []; });
          const toasts = [], show = showToast; showToast = w => toasts.push(w); for (const at of [106.9, 107, 107.9, 108, 120]) { state.timeElapsed = at; updateMischiefs(); } showToast = show; return [toasts, location.hash.endsWith('&held=107')]; }""")
        # Перший рядок підсумку дуелі великий і має вміститися цілком. Хто протримався довше, але набрав менше, бачить і те, і те
        titles = []
        for w in (320, 360, 390):
            page.set_viewport_size({'width': w, 'height': 640})
            for held_, score in ((120, 500), (50, 500), (120, 900), (120, 1200)):
                titles.append(page.evaluate("""([held, score]) => { startGame('hardcore', { seed: 'ABCD', duel: { nick: 'Олександр', score: 900, held: 107 } }); Object.assign(state, { timeElapsed: held, score, lastLost: { arch: 'vip', fromFloor: 2 } }); updateMischiefs(); endGame();
                  const node = endSubtitle.firstChild, title = node.data.split('\\n')[0], spot = document.createRange(); spot.setStart(node, 0); spot.setEnd(node, title.length); return [title, new Set([...spot.getClientRects()].map(r => Math.round(r.top))).size]; }""", [held_, score]))
        t.check('Підсумок дуелі в хардкорі рахує й час, і очки, а його заголовок стоїть в один рядок', titles == [['Довше, але очок менше', 1], ['Дуель програно', 1], ['Нічия!', 1], ['Дуель виграно!', 1]] * 3, str(titles))
        page.set_viewport_size(PHONE)
        t.check('Дуель у хардкорі: гра каже, коли протримано довше за друга, і лише раз', held == [['Протримано довше, ніж Олег!'], True], str(held))
        page.evaluate('() => { returnToMenu(); setIncomingChallenge(null); }'); page.wait_for_timeout(450)
        page.tap('#btnStartShift'); page.wait_for_timeout(450); page.tap('#modeKinds [data-kind=hardcore]'); go_back(); stops.append(not page.is_visible('#modeModal') and page.evaluate('state.isDemo'))
        t.check('«Назад» і згорнута гра діють у хардкорі так само, а недограний виклик лишається хардкором', all(stops) and left[:4] == ['hardcore', 'ABCD', 900, 107] and 'протримайся в хардкорі 1:47 і набери 900' in left[4] and not page.errors, str([stops, left, page.errors]))
        for dark in (False, True):
            page = new_page(newcomer=True); page.goto(url + '#hardcore=ABCD', wait_until='load')
            if dark: page.evaluate("() => { const plan = getMischiefPlan; getMischiefPlan = key => plan(key).sort((a, b) => (b.id === 'dark') - (a.id === 'dark')); }")
            page.click('#btnStartShift')
            page.evaluate("() => { window.play = sec => { for (let i = 0; i < sec * 60; i++) window.__frame((window.__ts = (window.__ts || performance.now()) + 1000 / 60)); }; state.breakdownRngs = state.breakdownRngs.map(() => () => 1); play(1); }"); said = []
            for _ in range(60):
                if page.evaluate('!coach.lesson'): break
                if page.evaluate('Boolean(coach.target)'): page.touchscreen.tap(*page.evaluate('() => { const g = coach.target, r = canvas.getBoundingClientRect(), c = getCabCenter(g.shaftIdx, g.floor); return [r.left + c.x, r.top + c.y]; }'))
                page.evaluate('play(0.5)'); said.append(page.inner_text('#coachCard'))
            page.evaluate('play(0.2)'); said.append(page.inner_text('#coachCard')); told = ' '.join(said)
            t.check(f'Урок у хардкорі{" у темряві" if dark else ""} не обіцяє ні чайових, ні магазину', 'Перший доїхав!' in said[-1] and not re.search(r'(?i)чайов|купуй|шахти|серц', told) and (not dark or 'Номер під обличчям' not in told) and not page.errors, str([said[-1], told, page.errors]))
        # Остання скарга: червоний час і пульс щосекунди, скільки б гравець так не протримався
        page = new_page(); open_game(page)
        got = page.evaluate("() => { " + CALM + """ const beats = [], ends = [], red = () => hudTimePill.classList.contains('is-final'), play = sec => { for (let i = 0; i < sec * 60 && !state.gameOver; i++) { updateGame(1 / 60); updateFinale(); } updateFinale(); };
          sfx.heartbeat = n => beats.push(n); sfx.timeUp = () => ends.push(1); state.timeElapsed = 200; play(3); const calm = !beats.length && !red();
          state.shafts.forEach(s => { s.brandId = 'sovlift'; }); play(12); const many = beats.length, soft = beats.every(n => n === 4), during = red(); state.paused = true; play(2); const held = beats.length === many; state.paused = false;
          state.waitingByFloor[3] = [who(1, 3)]; play(1); return [calm, many >= 12 && many <= 13, soft, during, held, state.gameOver, red(), ends.length]; }""")
        t.check('Остання скарга в хардкорі: пульс щосекунди й червоний час, доки гра триває', got == [True, True, True, True, True, True, False, 0] and not page.errors, str(got + page.errors))
        # Рекорди й таблиці окремі. База має нинішні правила: лише спринт і кар'єра, 20 знаків id, переписати запис не можна
        hard_db, hard_puts, refused = {}, [], []
        def hard_cloud(route):
            req = route.request; u = urlparse(req.url); head = {**cors, 'Access-Control-Allow-Methods': '*', 'Access-Control-Allow-Headers': '*'}
            if req.method == 'OPTIONS': return route.fulfill(status=200, headers=head)
            branch, rec_id = (u.path.replace('.json', '').split('/')[2:] + [f'-O{len(hard_db):018d}'])[:2]
            if req.method in ('PUT', 'POST'):
                rec = json.loads(req.post_data); people, trips, days = rec['delivered'], rec['cleanTrips'], rec['day']
                if branch not in ('shift', 'career') or rec['mode'] != branch or not re.fullmatch(r'[-\w]{20}', rec_id, re.A) or not re.fullmatch(r'[A-Z0-9]{1,6}', rec['seed']) or rec_id in hard_db or len(rec['bestLift']) > 24 \
                        or people > (days * 80 if branch == 'career' else 200) or trips * 3 > people or days > (51 if branch == 'career' else 1) or rec['score'] > people * 135 + trips * 70 + days * 300 + 1200:
                    refused.append([branch, rec_id, rec]); return route.fulfill(status=401, json={'error': 'Permission denied'}, headers=head)
                if rec_id[0] == 'X': hard_puts.append(rec_id)
                hard_db[rec_id] = {**rec, 'ts': 1}; return route.fulfill(json=rec, headers=head)
            if not u.query: return route.fulfill(content_type='application/json', body=json.dumps(hard_db.get(rec_id)), headers=head)
            q = {k: json.loads(v[0]) for k, v in parse_qs(u.query).items()}; key = (lambda i, r: i) if q['orderBy'] == '$key' else (lambda i, r: r[q['orderBy']])
            rows = sorted(((key(i, r), i) for i, r in hard_db.items() if r['mode'] == branch and all(op(key(i, r), q[name]) for name, op in (('equalTo', str.__eq__), ('startAt', str.__ge__), ('endAt', str.__le__)) if name in q)))[-q['limitToLast']:]
            route.fulfill(content_type='application/json', body=json.dumps({i: hard_db[i] for _, i in rows} or None), headers=head)
        finish_ = """([mode, score, delivered = 90]) => { startGame(mode, { seed: 'ABCD' }); Object.assign(state, { delivered, score, cleanTrips: Math.floor(delivered / 3), timeElapsed: 107, lastLost: { arch: 'builder', fromFloor: 8 } }); endGame();
          return [endGoal.textContent, !endNewRecord.classList.contains('hidden')]; }"""
        def table(page, tab):
            page.evaluate('tab => openLeaderboard(tab)', tab); page.wait_for_function("!leaderboardList.textContent.includes('Завантаження')", polling=50)
            return re.sub(r'\s+', ' ', page.inner_text('#leaderboardList')).strip()
        olia, ihor = cloud_page(hard_cloud), cloud_page(hard_cloud); olia.fill('#nicknameInput', 'Оля'); ihor.fill('#nicknameInput', 'Ігор')
        # Хардкор до 7.37.0 мав інші правила: його записів немає ні в спільній таблиці, ні серед власних рекордів
        hard_db['H009900_0123456789ab'] = {'nickname': 'Давній', 'mode': 'shift', 'seed': 'HABCD', 'score': 0, 'bestLift': 'СовЛіфт-79', 'delivered': 90, 'cleanTrips': 10, 'day': 1, 'ts': 1}
        olia.evaluate("() => LeaderboardService.saveLocal([{ nickname: 'Оля', mode: 'hardcore', seed: 'ABCD', score: 6900, bestLift: 'СовЛіфт-79', delivered: 90, cleanTrips: 10, day: 1, ts: 1, sent: true }])")
        reports = [olia.evaluate(finish_, args) for args in (['shift', 5000], ['hardcore', 3000], ['hardcore', 2500], ['shift', 4000])]; olia.evaluate('async () => { await LeaderboardService.flushPending(); }')
        t.check('Рекорди спринту й хардкору не змішуються у звіті, а хардкор за старими правилами не рахується', reports == [['До рангу A забракло 1000 очок', True], ['До рангу A забракло 3000 очок', True],
                ['До рекорду 3000 забракло 500 очок', False], ['До рекорду 5000 забракло 1000 очок', False]], str(reports))
        olia.evaluate('returnToMenu()'); led = olia.evaluate('getMenuLedLines().join()'); olia.tap('#btnStartShift'); leds = [olia.inner_text('#modeLed')]; olia.wait_for_timeout(450); olia.tap('#modeKinds [data-kind=hardcore]'); leds.append(olia.inner_text('#modeLed')); olia.evaluate('closeModeInfo()')
        t.check('Меню й вікно спринту показують обидва рекорди окремо', 'Рекорд спринту 5000' in led and 'Рекорд хардкору 3000' in led and leds == ['Твій рекорд 5000', 'Твій рекорд 1:47 і 3000'], str([led, leds]))
        ihor.evaluate(finish_, ['hardcore', 7100]); ihor.evaluate('async () => { await LeaderboardService.flushPending(); }')
        tables = [table(ihor, 'shift'), table(ihor, 'hardcore')]
        t.check('Спільний рейтинг: хардкор має свою таблицю з часом, у спринті його записів немає', tables[0] == '1 Оля 90 пасажирів • СовЛіфт-79 5000' and tables[1] == '1 Ігор (ти) Протримано 1:47 7100 2 Оля Протримано 1:47 3000', str(tables))
        t.check('Спільний рейтинг: записи хардкору проходять нинішні правила бази', len(hard_puts) == 2 and all(re.fullmatch(r'X00(?:3000|7100)_-[0-9A-Za-z]{11}', i) and (hard_db[i]['seed'], hard_db[i]['score'], hard_db[i]['bestLift']) == ('XABCD', 0, '1:47') for i in hard_puts) and not refused and not olia.errors + ihor.errors, str([hard_puts, refused, olia.errors, ihor.errors]))
        ihor.unroute('https://lifter.test/**'); ihor.route('https://lifter.test/**', lambda r: r.abort()); ihor.evaluate(finish_, ['hardcore', 17600, 249]); alone = table(ihor, 'hardcore')
        ihor.unroute('https://lifter.test/**'); ihor.route('https://lifter.test/**', hard_cloud); back = [table(ihor, 'hardcore') for _ in range(2)][-1]
        t.check("Спільний рейтинг: найдовший хардкор, зіграний без зв'язку, надсилається потім і лише раз", 'недоступний' in alone and 'Протримано 1:47 17 600' in alone and back.startswith('1 Ігор (ти) Протримано 1:47 17 600') and len(hard_puts) == 3 and not refused, str([alone, back, hard_puts, refused]))
        hard_db.update({f'X{17601 + i:06d}_-{i:011d}': {**hard_db[hard_puts[-1]], 'nickname': f'Гравець {i}'} for i in range(250)}); crowd = [table(ihor, 'shift'), table(ihor, 'hardcore')]
        t.check('Спільний рейтинг: 250 сильних хардкорів не витісняють спринт із таблиці', crowd[0] == tables[0] and crowd[1].startswith('1 Гравець 249 Протримано 1:47 17 850 2 Гравець 248'), str(crowd)[:300])
        # Лад у таблиці: одна вкладка на режим, відкривається та, у яку грали, видно, за що місця, і хто на п'єдесталі
        rows = lambda p: (p.wait_for_function("!leaderboardList.textContent.includes('Завантаження')", polling=50), p.evaluate("[...document.querySelectorAll('#leaderboardModal .key-tab')].filter(b => b.offsetParent).map(b => b.id + (b.classList.contains('is-on') ? '+' : '')).join(' ')"))[1]
        ihor.evaluate('closeLeaderboard()'); ihor.evaluate(finish_, ['hardcore', 3100]); ihor.wait_for_timeout(450); ihor.click('#btnEndLb'); opened = [rows(ihor)]; ihor.evaluate('() => { closeLeaderboard(); returnToMenu(); }'); ihor.wait_for_timeout(450)
        ihor.click('#btnStartLb'); opened.append(rows(ihor)); ihor.evaluate('() => { closeLeaderboard(); lastEndSummary = null; }'); ihor.click('#btnStartLb'); opened.append(rows(ihor))
        t.check('Таблиця лідерів відкривається на режимі останньої гри й має лише три вкладки', opened == ['lbTabShift lbTabHardcore+ lbTabCareer'] * 3 and 'Ця зміна' not in ihor.content() and not ihor.errors, str(opened + ihor.errors))
        rules = []
        for tab, word in (('lbTabShift', '3 хвилини'), ('lbTabHardcore', 'доки тримався'), ('lbTabCareer', "кар'єру")): ihor.click(f'#{tab}'); rules.append(ihor.is_visible('#lbRule') and word in ihor.inner_text('#lbRule'))
        ihor.click('#lbTabHardcore'); rows(ihor); awards = ihor.evaluate("[...document.querySelectorAll('#leaderboardList .lb-row')].slice(0, 5).map(r => { const p = r.querySelector('.lb-place'); return [p.innerText.trim(), p.className.replace('lb-place', '').replace('lb-award', '').trim(), p.querySelectorAll('svg').length].join(' '); })")
        t.check('Таблиця лідерів каже, за що місця, а трьом першим дає корону, срібло й бронзу', rules == [True] * 3 and awards == ['1 is-gold 1', '2 is-silver 1', '3 is-bronze 1', '4  0', '5  0'], str([rules, awards]))
        ihor.evaluate('closeLeaderboard()')
        # Рядок новин: нова капость, ціль друга поруч з усіма значками й остання скарга мають вміститися й на малому телефоні, зокрема боком
        page = new_page(); open_game(page); page.evaluate("startGame('hardcore', { seed: 'ABCD' })"); page.evaluate('document.fonts.ready'); bad = []
        for w, h in ((320, 568), (360, 640), (390, 844), (640, 360), (667, 375), (740, 360), (844, 390)):
            page.set_viewport_size({'width': w, 'height': h}); page.wait_for_timeout(60)
            bad += [f'{w}×{h} {x}' for x in page.evaluate("""() => { const bad = [], side = hudHeartsPill; Object.assign(state, { duel: null, mischiefPlan: MISCHIEFS }); state.shafts.forEach(s => { s.brandId = 'kone'; });
              const look = (name, title, icons) => { updateHUD(true); for (const el of [infoStripTitle, infoStripSub]) if (el.getClientRects().length && el.scrollWidth > el.clientWidth) bad.push(`${name}: обрізано «${el.textContent}»`);
                if (infoStripTitle.textContent !== title) bad.push(`${name}: «${infoStripTitle.textContent}»`); const box = side.getBoundingClientRect();
                if (icons ? side.childElementCount !== icons || infoStripNews.getBoundingClientRect().right > box.left || box.right > innerWidth : box.width) bad.push(`${name}: значки`); };
              MISCHIEFS.forEach((m, i) => { state.mischiefs = [...MISCHIEFS.slice(0, i), m]; state.timeElapsed = i * 30 + 1; look(m.id, m.name, 0); state.timeElapsed += 10; look(`після ${m.id}`, '', i + 1); });
              state.timeElapsed = 241; look('усі капості', 'Усі капості вже тут', 0); state.timeElapsed = 255; state.duel = { nick: 'Оля', score: 12000 }; look('дуель', `Ціль ${formatNum(12000)}: Оля`, 8);
              state.shafts.forEach(s => { s.brandId = 'sovlift'; }); look('остання скарга', 'Ще скарга - і кінець!', 0); return bad; }""")]
        t.check('Рядок новин у хардкорі вміщує нову капость, ціль друга поруч зі значками й останню скаргу', not bad and not page.errors, '; '.join(bad[:8] + page.errors))
        page.context.close()
        # Новачок у старій версії за викликом друга зіграв хардкор під готовим нікнеймом, а потім вписав свій
        hard_db.clear(); hard_puts.clear(); ready = cloud_page(hard_cloud); old_nick(ready); ready.fill('#nicknameInput', 'Диспетчер 4721'); ready.locator('#nicknameInput').blur()
        ready.evaluate(finish_, ['hardcore', 5200]); ready.evaluate('async () => { await LeaderboardService.flushPending(); returnToMenu(); }'); ready.wait_for_timeout(450); old_nick(ready, False)
        ready.fill('#nicknameInput', 'Соломія'); ready.locator('#nicknameInput').blur(); ready.evaluate('async () => { await LeaderboardService.flushPending(); }')
        moved = [table(ready, 'hardcore'), table(cloud_page(hard_cloud), 'hardcore'), table(ready, 'shift')]
        t.check('Рекорд хардкору теж переходить на вписаний нікнейм', moved[0] == '1 Соломія (ти) Протримано 1:47 5200' and moved[1] == '1 Соломія Протримано 1:47 5200' and 'Записів ще немає' in moved[2] and len(hard_puts) == 2 and not refused and not ready.errors, str([moved, hard_puts, refused, ready.errors]))
        # Усі репліки вміщуються у хмарку поруч із кабіною, а хмарка не доходить до підлоги
        page = new_page(); open_game(page); page.evaluate('document.fonts.ready')
        bad = page.evaluate("""async () => { const bad = []; startGame('hardcore', { seed: 'ABCD' }); Object.assign(state, { timeElapsed: 235, delivered: 121, score: 12345, mischiefs: MISCHIEFS }); state.lastLost = { arch: 'fashionista', fromFloor: 8 }; endGame(); await lastEndSummary.ready;
          const proto = CanvasRenderingContext2D.prototype, write = proto.fillText;
          for (const q of [...HARDCORE_QUOTES, ...Object.values(PROTOCOL_QUOTES).flat()]) for (const arch of q.arch ? [q.arch] : ['fashionista', 'builder']) { const who = describePassenger({ arch, fromFloor: 8 }); lastEndSummary.quote = { arch, text: q.text, who: who[0].toUpperCase() + who.slice(1) };
            proto.fillText = function (w, x, y) { if (x === BUBBLE.x + BUBBLE.pad && (x + this.measureText(w).width > BUBBLE.x + BUBBLE.w - 20 || y > PROTOCOL_H - 190)) bad.push(`${Math.round(y)}: ${w}`); return write.call(this, w, x, y); };
            paintOffscreen(PROTOCOL_W, PROTOCOL_H, 1, c => paintSheet(c, lastEndSummary)); }
          proto.fillText = write; return bad; }""")
        t.check('Репліки мешканців уміщуються у хмарку на картинці', not bad and not page.errors, '; '.join(bad[:5] + page.errors)); page.context.close()
        for vp in (SMALL, {'width': 390, 'height': 664}, {'width': 360, 'height': 740}, PHONE, {'width': 412, 'height': 915}, {'width': 844, 'height': 390}):
            page = new_page(viewport=vp); open_game(page); page.evaluate('document.fonts.ready')
            bad = page.evaluate("""() => { startGame('hardcore', { seed: 'ABCD', duel: { nick: 'Олександр', score: 9000, held: 107 } });
              const bad = [], canvasBox = canvas.getBoundingClientRect(); if (canvasBox.bottom > innerHeight + 0.5 || layout.baseH < 18) bad.push(`низ будинку ${layout.baseH}`);
              state.mischiefPlan = MISCHIEFS; state.timeElapsed = 235; updateGame(1 / 60); togglePause(); const box = pauseOverlay.querySelector('.console').getBoundingClientRect();
              if (pauseMischiefs.childElementCount !== 8 || box.top < 0 || box.bottom > innerHeight + 0.5) bad.push(`пауза ${Math.round(box.top)}-${Math.round(box.bottom)}`);
              for (const el of pauseOverlay.querySelectorAll('button, b')) { const r = el.getBoundingClientRect(); if (r.width && (r.right > innerWidth || el.scrollWidth > el.clientWidth + 1 && el.tagName === 'BUTTON')) bad.push(`пауза: ${el.textContent}`); }
              togglePause(); Object.assign(state, { maxCombo: 6, cleanTrips: 14, delivered: 88, score: 5400, lost: 10, lastLost: { arch: 'builder', fromFloor: 8 }, newResidents: ['grandma', 'vip'] }); endGame();
              if (innerHeight > 500 && gameOverModal.scrollHeight > innerHeight) bad.push(`висота ${gameOverModal.scrollHeight}`); const picture = endPicture.getBoundingClientRect(); if (picture.width < 160) bad.push(`картинка ${Math.round(picture.width)}`);
              for (const el of gameOverModal.querySelectorAll('button, .truncate')) if (!el.closest('.sr-only') && el.clientWidth && el.scrollWidth > el.clientWidth + 1) bad.push(el.textContent.trim().slice(0, 50));
              return bad; }""")
            t.check(f'Пауза зі списком капостей і звіт хардкору вміщуються ({vp["width"]}×{vp["height"]})', not bad and not page.errors, ', '.join(bad + page.errors))
            if shots: page.wait_for_timeout(1500); page.screenshot(path=str(shots / f'7-report-hardcore-{vp["width"]}-{vp["height"]}.png'))
            page.context.close()

        # --- Нікнейм без повторів. База з нинішніми правилами: наявний запис змінити не можна
        nick_db, nick_puts = {}, []
        def nick_cloud(route):
            req = route.request; u = urlparse(req.url); head = {**cors, 'Access-Control-Allow-Methods': '*', 'Access-Control-Allow-Headers': '*'}
            if req.method == 'OPTIONS': return route.fulfill(status=200, headers=head)
            branch, rec_id = (u.path.replace('.json', '').split('/')[2:] + [''])[:2]
            if req.method == 'PUT':
                nick_puts.append(rec_id)
                if rec_id in nick_db: return route.fulfill(status=401, json={'error': 'Permission denied'}, headers=head)
                nick_db[rec_id] = {**json.loads(req.post_data), 'ts': 1}; return route.fulfill(json={}, headers=head)
            found = nick_db.get(rec_id) if rec_id else {i: r for i, r in nick_db.items() if r['mode'] == branch}
            route.fulfill(content_type='application/json', body=json.dumps(found or None), headers=head)
        dead = lambda r: r.abort()
        def nick_page(handler=nick_cloud, ctx=None, viewport=PHONE):
            page = new_page(viewport=viewport, ctx=ctx, newcomer=True, nick=None)
            page.route('**/js/config.js*', lambda r: r.fulfill(content_type='text/javascript', body=config)); page.route('https://lifter.test/**', handler)
            page.goto(url, wait_until='load'); return page
        def switch(page, handler): page.unroute('https://lifter.test/**'); page.route('https://lifter.test/**', handler)
        def ask_nick(page, nick):
            """Вписати нікнейм на першому екрані. Повертає нікнейм, який узяла гра, або текст помилки."""
            page.fill('#nickAskInput', nick); page.click('#btnNickGo'); page.wait_for_function('!btnNickGo.disabled', polling=30); page.wait_for_timeout(50)
            return page.inner_text('#nicknameError') if page.evaluate("startModal.classList.contains('no-nick')") else page.evaluate('playerNickname')
        def change_nick(page, nick):
            page.fill('#nicknameInput', nick); page.locator('#nicknameInput').blur(); page.evaluate('async () => { await NickService.confirm(); }'); return page.evaluate('[playerNickname, nicknameInput.value, toastContainer.textContent]')
        anna, bohdan = nick_page(), nick_page()
        got = [ask_nick(anna, 'Оля'), *[ask_nick(bohdan, n) for n in ('Оля', ' оЛЯ ', 'О\u200bля')]]
        t.check('Зайнятий нікнейм гра не приймає й каже про це, без різниці між літерами', got == ['Оля', 'Нікнейм «Оля» уже зайнято, впиши інший', 'Нікнейм «оЛЯ» уже зайнято, впиши інший', 'Нікнейм «О\u200bля» уже зайнято, впиши інший'] and bohdan.evaluate("lsGet(LS_NICK, '') === '' && document.activeElement === nickAskInput"), str(got))
        if shots: bohdan.screenshot(path=str(shots / '9-nick-taken.png'))
        got = [ask_nick(bohdan, 'Ігор')]; anna.reload(wait_until='load'); anna.wait_for_timeout(200)
        got += [anna.evaluate("[playerNickname, startModal.classList.contains('no-nick')]")]; anna.evaluate('() => { hasPlayed = true; refreshMenu(); }')
        got += [change_nick(anna, n) for n in ('Оленка', 'Оля', 'оля', 'Оля')]
        t.check('Власний нікнейм лишається своїм після оновлення сторінки, зміни й повернення назад', got == ['Ігор', ['Оля', False], *[[n, n, ''] for n in ('Оленка', 'Оля', 'оля', 'Оля')]], str(got))
        got = change_nick(anna, 'ІГОР'); red = anna.evaluate("nicknameInput.parentElement.classList.contains('nick-missing')"); anna.focus('#nicknameInput')
        t.check('Зайнятий нікнейм у меню не береться: лишається попередній, а гра попереджає', got == ['Оля', 'Оля', 'Нікнейм «ІГОР» уже зайнято. Лишаємо «Оля»'] and red and not anna.evaluate("nicknameInput.parentElement.classList.contains('nick-missing')") and anna.evaluate("lsGet(LS_NICK, '')") == 'Оля', str(got))
        # Хто грав до 7.52.0: нікнейма ще не зайнято, але в таблиці він уже є. Перевіряємо всі три
        rec = {'nickname': 'Давня', 'mode': 'shift', 'seed': 'AB23', 'score': 900, 'bestLift': 'СовЛіфт-79', 'delivered': 40, 'cleanTrips': 1, 'day': 1, 'ts': 1}
        nick_db.update({'_-aaaaaaaaaaaaaaaaaa': rec, 'X000900_-aaaaaaaaaaa': {**rec, 'nickname': 'Хардкорна', 'seed': 'XAB23', 'score': 0, 'bestLift': '1:47'}, '_-bbbbbbbbbbbbbbbbbb': {**rec, 'nickname': "Кар'єрна", 'mode': 'career'}})
        fresh = nick_page(); got = [ask_nick(fresh, n) for n in ('давня', 'хардкорна', "кар'єрна")]
        t.check('Нікнейм, який уже є в будь-якій із трьох таблиць, теж зайнято', all('уже зайнято' in x for x in got), str(got))
        owner = nick_page(dead); owner.evaluate("() => { localStorage.clear(); lsSet(LS_NICK, 'Давня'); lsSet(LS_LB, JSON.stringify([{ nickname: 'Давня', mode: 'shift', seed: 'AB23', score: 900, bestLift: '', delivered: 40, cleanTrips: 1, day: 1, ts: 1, sent: true }])); }")
        switch(owner, nick_cloud); owner.reload(wait_until='load'); owner.evaluate('async () => { await NickService.confirm(); }')
        got = [owner.evaluate("[playerNickname, startModal.classList.contains('no-nick')]"), sum(r['nickname'] == 'Давня' and i[0] == 'T' for i, r in nick_db.items())]
        t.check('Хто грав до 7.52.0, лишається зі своїм нікнеймом і займає його', got == [['Давня', False], 1], str(got))
        # Двоє водночас: нікнейм дістається одному
        pair = [nick_page(), nick_page()]
        for page in pair: page.fill('#nickAskInput', 'Разом')
        for page in pair: page.evaluate('() => { answerNickname(); }')
        for page in pair: page.wait_for_function('!btnNickGo.disabled', polling=30); page.wait_for_timeout(50)
        got = sorted(page.evaluate('playerNickname') for page in pair)
        t.check('Двоє водночас однаковий нікнейм не візьмуть', got == ['', 'Разом'], str(got))
        # Без зв'язку гра приймає нікнейм, а коли він виявився чужим, результат чекає на новий
        alone = nick_page(dead); got = [ask_nick(alone, 'Ігор')]
        alone.evaluate("() => { startGame('shift', { seed: 'ABCD' }); Object.assign(state, { score: 1500, delivered: 40 }); endGame(); }"); alone.evaluate('async () => { await LeaderboardService.pendingSubmit; }')
        switch(alone, nick_cloud); alone.evaluate('async () => { await LeaderboardService.flushPending(); }'); got.append(sum(r['score'] == 1500 for r in nick_db.values()))
        alone.evaluate('returnToMenu()'); got += [alone.inner_text('#nicknameError'), alone.evaluate("startModal.classList.contains('no-nick')")]
        alone.reload(wait_until='load'); got += [ask_nick(alone, 'Ігор другий')]; alone.evaluate('async () => { await LeaderboardService.flushPending(); }')
        got += [[r['nickname'] for r in nick_db.values() if r['score'] == 1500], alone.evaluate("getOwnBest('shift', 'Ігор другий')")]
        t.check("Без зв'язку нікнейм приймається, а чужий потім просять змінити, і результат не губиться", got == ['Ігор', 0, 'Нікнейм «Ігор» уже зайнято, впиши інший', True, 'Ігор другий', ['Ігор другий'], 1500], str(got))
        # Нікнейм змінили двічі без зв'язку: результат під чужим іде нинішньому, вільний лишається за гравцем
        roman = nick_page(); ask_nick(roman, 'Роман'); roman.evaluate('() => { hasPlayed = true; refreshMenu(); }'); switch(roman, dead); got = []
        for name, points in (('Ігор', 1700), ('Соня', 1600)):
            change_nick(roman, name); roman.evaluate("async points => { startGame('shift', { seed: 'AB' + points }); Object.assign(state, { score: points, delivered: 40 }); endGame(); await LeaderboardService.pendingSubmit; returnToMenu(); }", points)
        change_nick(roman, 'Роман'); switch(roman, nick_cloud); roman.evaluate('async () => { await LeaderboardService.flushPending(); await LeaderboardService.flushPending(); }')
        got = [sorted((r['score'], r['nickname']) for r in nick_db.values() if r['score'] in (1600, 1700)), change_nick(roman, 'Соня')[0]]
        t.check("Результат, зіграний без зв'язку під чужим нікнеймом, чужим не стає", got == [[(1600, 'Соня'), (1700, 'Роман')], 'Соня'], str(got))
        roman.evaluate("() => { nicknameInput.focus(); nicknameInput.value = 'Ігор'; takeNickname(); nicknameInput.value = 'Орися'; }"); roman.wait_for_timeout(500)
        t.check('Відповідь «зайнято» не чіпає поле, у якому саме пишуть', roman.evaluate('[nicknameInput.value, playerNickname]') == ['Орися', 'Соня'])
        # База мовчить: двері відчиняються за 4 секунди, другий дотик нічого не псує
        held = []; mute = nick_page(lambda r: held.append(r)); mute.fill('#nickAskInput', 'Тиша'); mute.click('#btnNickGo'); busy = mute.evaluate("[btnNickGo.disabled, btnNickGo.textContent.trim()]"); mute.evaluate('() => { answerNickname(); }')
        mute.wait_for_function("!startModal.classList.contains('no-nick')", timeout=7000, polling=50)
        t.check('База мовчить, а перший екран не зависає', busy == [True, 'Перевіряю нікнейм...'] and mute.evaluate('playerNickname') == 'Тиша', str(busy))
        for r in held: r.abort()
        rows = anna.evaluate("async () => (await LeaderboardService.fetchRecords('shift')).map(r => r.nickname)"); hard = anna.evaluate("async () => (await LeaderboardService.fetchRecords('hardcore')).map(r => r.nickname).join()")
        t.check('Записи про нікнейми в таблиці не потрапляють і мають id за правилами бази', sorted(rows) == sorted(['Давня', 'Ігор другий', 'Роман', 'Соня']) and hard == 'Хардкорна' and all(re.fullmatch(r'[-\w]{20}', i, re.A) for i in nick_db), str([rows, hard, list(nick_db)]))
        bad = []
        for w, h in ((320, 568), (360, 640), (390, 664), (844, 390)):
            page = nick_page(viewport={'width': w, 'height': h}); page.evaluate('document.fonts.ready'); wide = 'Щ' * 16
            page.evaluate('nick => { document.getElementById("nickAskInput").value = nick; nicknameError.textContent = `${getTakenText(nick)}, впиши інший`; showNicknameError(true); showNickCheck(true); }', wide)
            bad += page.evaluate("""() => [nicknameError, btnNickGo, nickGoText].filter(el => { const r = el.getBoundingClientRect(), box = nickAsk.getBoundingClientRect(); return !r.width || r.left < box.left || r.right > box.right || el.scrollWidth > el.clientWidth + 1 && el !== nickGoText || r.bottom > innerHeight; }).map(el => `${innerWidth}: ${el.id}`)""")
            page.context.close()
        errors = [e for page in (anna, bohdan, fresh, owner, *pair, alone, roman, mute) for e in page.errors]
        t.check('Попередження про зайнятий нікнейм уміщується на всіх екранах', not bad and not errors, ', '.join(bad + errors))
        for page in (anna, bohdan, fresh, owner, *pair, alone, roman, mute): page.context.close()

        # --- Хто грав під готовим нікнеймом, вписав свій: рекорд і місце в рейтингу переходять на нове ім'я
        fresh = cloud_page(fake_firebase)
        old_nick(fresh); fresh.fill('#nicknameInput', 'Диспетчер 4721'); fresh.click('#btnStartShift')
        for score in (1500, 3000): fresh.evaluate('async score => { state.score = score; state.delivered = 40; endGame(); await LeaderboardService.pendingSubmit; }', score); fresh.evaluate("startGame('shift', { seed: state.seed })")
        fresh.evaluate('''() => { returnToMenu(); lsSet(LS_LB, JSON.stringify([...Array(12)].map((_, i) => ({ nickname: playerNickname, mode: 'shift', seed: 'NW' + i, score: 100 + i, bestLift: 'KONE DX', delivered: 40, cleanTrips: 1, day: 1, ts: i + 1, sent: true })).concat(LeaderboardService.getLocal()))); }''')
        fresh.wait_for_timeout(450); old_nick(fresh, False); fresh.fill('#nicknameInput', 'Соломія'); fresh.locator('#nicknameInput').blur()
        led = fresh.evaluate('getMenuLedLines().join()'); fresh.evaluate('async () => { await LeaderboardService.pendingSubmit; }')
        texts = [board(fresh), board(cloud_page(fake_firebase))]
        t.check('Рекорд новачка переходить на вписаний нікнейм, у меню й у таблиці', 'Рекорд спринту 3000' in led and all(x.count('Соломія') == 1 and 'Диспетчер' not in x for x in texts), str([led, texts]))
        real = lambda: sum(r['score'] > 0 for r in cloud['shift'].values()); sent = real(); fresh.evaluate("async () => { closeLeaderboard(); setNickname('Соломія'); setNickname('Інше ім’я'); await LeaderboardService.pendingSubmit; }")
        t.check('Перенесений рекорд надсилається раз, а зміна власного нікнейма чужих рекордів не забирає', real() == sent and fresh.evaluate("getOwnBest('shift', 'Соломія') === 3000 && getOwnBest('shift', 'Інше ім’я') === null"))
        moved = fresh.evaluate('''() => { LeaderboardService.isCloud = false; const rec = { mode: 'shift', seed: 'AB23', bestLift: 'KONE DX', delivered: 40, cleanTrips: 1, day: 1 };
          lsSet(LS_LB, JSON.stringify([{ ...rec, nickname: 'Диспетчер 1111', score: 900, ts: 1 }, { ...rec, nickname: 'Оля', score: 700, ts: 2 }, { ...rec, nickname: 'Диспетчер 1111', seed: 'CD45', score: 50, ts: 3 }]));
          LeaderboardService.claimReadyRecords('Диспетчер 2222'); const before = getOwnBest('shift', 'Оля'); LeaderboardService.claimReadyRecords('Оля');
          return [before, LeaderboardService.getLocal().map(r => `${r.nickname} ${r.seed} ${r.score}`).join()]; }''')
        t.check('Рекорди об’єднуються без повторів, а готовий нікнейм нічого не забирає', moved == [700, 'Оля AB23 900,Оля CD45 50'], str(moved))

        # --- Звіт дуелі й кар'єри
        bad = []
        for vp in (SMALL, PHONE):
            for score, want in ((5880, 'Дуель програно\nМикола Довгонікий: 6200, забракло 320 очок'), (6199, 'Дуель програно\nМикола Довгонікий: 6200, забракло 1 очка'), (6200, 'Нічия!\nМикола Довгонікий: 6200, у тебе стільки ж'), (6620, 'Дуель виграно!\nМикола Довгонікий: 6200, твій рахунок: 6620')):
                page = new_page(viewport=vp); open_game(page)
                page.evaluate("s => { startGame('shift', { seed: 'ABCD', duel: { nick: 'Микола Довгонікий', score: 6200 } }); state.duel.beaten = true; state.score = s; state.newResidents = ['grandma', 'vip']; endGame(); }", score)
                text, box = page.inner_text('#endSubtitle'), page.evaluate("[gameOverModal.scrollHeight - innerHeight, endPicture.getBoundingClientRect().height]")
                if text != want or box[0] > 0 or box[1] < 200: bad.append(f'{vp["width"]}: {text} {box}')
                if shots and score == 5880: page.wait_for_timeout(1500); page.screenshot(path=str(shots / f'7-report-lost-{vp["width"]}.png'))
                page.context.close()
        t.check('Звіт дуелі каже, хто виграв і скільки забракло', not bad, '; '.join(bad))
        page = new_page(viewport=SMALL); open_game(page)
        page.click('#btnStartCareer'); page.evaluate("() => { state.day = 7; state.score = 8200; state.hearts = 1; handleLostPassenger(0, 0, { arch: 'courier', fromFloor: 5 }); }"); page.click('#btnFiredNext'); page.wait_for_timeout(450)
        keys = "() => [...document.querySelectorAll('.report-keys button')].filter(b => b.offsetParent).map(b => b.innerText.trim())"
        own = page.evaluate(keys)
        if shots: page.wait_for_timeout(1500); page.screenshot(path=str(shots / '7-report-career-360.png'))
        page.click('#btnPlayNewSeed'); again = page.evaluate("state.mode === 'career' && state.day === 1 && state.careerSlot === 'main'")
        page.evaluate("() => { startGame('career', { seed: 'ABCD', duel: { nick: 'Олег', score: 900 }, careerSlot: 'challenge' }); state.hearts = 0; state.lastLost = { arch: 'courier', fromFloor: 5 }; endGame(); closeFired(); }"); other = page.evaluate(keys)
        page.evaluate("() => { startGame('shift'); endGame(); }"); sprint = page.evaluate(keys)
        t.check('Звіт власної кар’єри має одну кнопку, щоб почати знову', own == ['Поділитися з друзями', "Почати кар'єру заново", 'Лідери', 'До меню'] and again and other[1:3] == ['↺ Переграти', "Моя кар'єра"] and sprint[1:3] == ['↺ Переграти', 'Нова зміна'], str([own, again, other, sprint]))

        # --- Брендбук: кольори, розміри й форми лише ті, що в docs/brandbook.md
        css = (ROOT / 'css/panel.css').read_text()
        windows = re.sub(r'/\* -+ Екран гри.*?(?=/\* -+ Меню)', '', css, flags=re.S)  # числа на екрані гри мають власні розміри
        odd = [v for v in re.findall(r'font-size: (\d+)px', windows) if v not in ('12', '13', '14', '16', '18', '24')]
        odd += [v for v in re.findall(r'border-radius: ([^;}]+)', css) if not re.fullmatch(r'(var\(--r-(window|card|key|tag)\)|0|[1-3]px|50%|inherit|\s)+', v)]
        t.check('Розміри літер і заокруглення лише з брендбуку', not odd, ', '.join(odd))
        code = ''.join(f.read_text() for f in sorted((ROOT / 'js').glob('*.js'))) + (ROOT / 'index.html').read_text() + (ROOT / 'stats.html').read_text()
        old = sorted(set(re.findall(r'#(?:fbbf24|34d399|fb7185)|251, 191, 36|52, 211, 153|251, 113, 133|Unbounded|JetBrains', code)))
        t.check('Старих кольорів і шрифтів не лишилося', not old, ', '.join(old))
        page = new_page(); page.goto(url, wait_until='load')
        t.check('Числа: тисячі з проміжком, дріб через кому', page.evaluate("[7420, 48200, 1.5, 255000].map(formatNum)") == ['7420', '48\u00a0200', '1,5', '255\u00a0000'])
        same = page.evaluate("""() => { const css = getComputedStyle(document.documentElement), v = n => css.getPropertyValue(n).trim();
          return [[AMBER, '--glow'], [AMBER_INK, '--glow-ink'], [GOOD, '--good'], [BAD, '--bad'], [CALM, '--calm'], [FRAME_DARK, '--night']].filter(([c, n]) => c.toLowerCase() !== v(n).toLowerCase()).map(([c, n]) => `${n} ${c} ${v(n)}`); }""")
        t.check('Кольори гри й вікон ті самі', not same, ', '.join(same))
        page.context.close()

        # --- Зручність: написи не закривають вікон, вкладки не стрибають, підсумок тижня видно повністю
        page = new_page(SMALL); open_game(page); page.click('#btnStartCareer'); bad = []
        for name, call in (('пауза', 'togglePause()'), ('магазин', "openShop('lifts')"), ('картки дня', 'state.day = 2; offerDayCards()')):
            page.evaluate(f"() => {{ showToast('Рідкісний сусід'); {call}; }}")
            if page.inner_text('#toastContainer'): bad.append(name)
            page.evaluate("() => { if (!pauseOverlay.classList.contains('hidden')) togglePause(); closeShop(); state.cardOffer = null; hideCardPicker(); state.paused = false; }")
        page.evaluate("() => { startGame('shift'); showToast('Рекорд побито!'); endGame(); }")
        if page.inner_text('#toastContainer'): bad.append('звіт')
        page.evaluate("startGame('career')")
        t.check('Напис про гру зникає, коли відкривається вікно', not bad, ', '.join(bad))
        page.evaluate("() => { stopCoach(); state.coins = 60; unlockShaft(1); }"); toast = page.evaluate("() => { const r = toastContainer.getBoundingClientRect(), c = canvas.getBoundingClientRect(); return [toastContainer.textContent, r.bottom <= c.top + floorToY(7)]; }")
        t.check('Напис угорі каже, скільки бракує на шахту, і не закриває нижніх поверхів', toast == ['На 2-гу шахту бракує 40 ₴', True], str(toast))
        page.evaluate("() => { state.coins = 900; unlockShaft(1); openShop('lifts'); }"); top = "id => Math.round(document.getElementById(id).getBoundingClientRect().top)"
        tabs = [page.evaluate(top, 'shopTabLifts')]; page.click('#shopTabUpgrades'); tabs.append(page.evaluate(top, 'shopTabLifts')); page.click('#shopTabLifts')
        plates = page.evaluate("[...document.querySelectorAll('#shopBody .plate')].map(e => [e.offsetHeight, e.querySelectorAll('p').length, e.querySelectorAll('.stat').length, e.querySelectorAll('.plate-pic').length])")
        t.check('Усі картки ліфтів у магазині однакові й без описів', len(plates) > 3 and all(x == [plates[0][0], 0, 3, 1] for x in plates), str(plates))
        t.check('Вкладки магазину не стрибають, а закрита шахта серед них не показується', tabs[0] == tabs[1] and page.locator('[data-shop-shaft]').count() == 2, str(tabs))
        page.evaluate("() => { closeShop(); state.shafts[1].locked = true; openShop('lifts'); }"); one = page.is_visible('#shopShaftTabs')
        page.evaluate("() => { closeShop(); state.shafts[1].locked = false; openShop('lifts'); }")
        t.check('Шахту вибирають, лише коли їх кілька', not one and page.is_visible('#shopShaftTabs'))
        page.evaluate('closeShop()'); fits = []
        for vp in (SMALL, {'width': 390, 'height': 664}):
            page.set_viewport_size(vp)
            # Найдовші тексти: та сама трійка карток щоразу, тому від випадкового коду нічого не залежить
            page.evaluate("() => { getCardOffer = () => ['inspection', 'polite', 'insurance']; }")
            for day, lost in [(week * 5, 2) for week in range(1, 10)]:
                page.evaluate("([day, lost]) => { state.cardOffer = null; hideCardPicker(); state.gameOver = false; state.paused = false; state.day = day; state.weekLost = lost; state.coins = 900; state.hearts = 4; state.timeElapsed = day * CAREER_DAY_DURATION - 0.01; updateGame(0.02); }", [day, lost])
                over = page.evaluate("eveningModal.scrollHeight - eveningModal.clientHeight")
                if over > 0: fits.append(f"{vp['width']}: тиждень {day // 5} +{over}")
        t.check('Підсумок тижня вміщується без прокручування', not fits, ', '.join(fits))
        page.evaluate("() => { state.cardOffer = null; hideCardPicker(); returnToMenu(); }"); page.wait_for_timeout(450); page.click('#btnStartLb'); page.wait_for_timeout(100)
        tabs = [page.evaluate(top, 'lbTabShift')]; page.click('#lbTabCareer'); page.wait_for_timeout(100); tabs.append(page.evaluate(top, 'lbTabShift')); invite = page.is_visible('#btnInviteFriend')
        page.evaluate("() => { navigator.share = undefined; window.__copied = ''; copyTextToClipboard = text => { window.__copied = text; }; }"); page.click('#btnInviteFriend'); page.wait_for_timeout(50); text = page.evaluate('window.__copied')
        t.check('Таблиця лідерів: вкладки не стрибають, а «Покликати друга» дає посилання на гру без випадкового коду', tabs[0] == tabs[1] and invite and 'index.html' in text and '#' not in text, f'{tabs} {text}')
        page.click('#btnCloseLeaderboard'); page.evaluate("openModeInfo('career')"); page.wait_for_timeout(450); page.click('#btnStartAlbum'); page.wait_for_timeout(450); page.evaluate('openResident(0)'); page.click('#residentCard .key-close')
        t.check('Картку мешканця закриває хрестик, а альбом лишається', not page.is_visible('#residentView') and page.is_visible('#albumModal') and not page.errors, str(page.errors))
        page.context.close()

        # --- Кнопки під шахтами: один дотик міняє ліфт, гра йде далі, випадкових купівель немає
        for old in list(browser.contexts): old.close()  # три десятки відкритих меню з анімацією гальмують браузер, а далі важать паузи між дотиками
        spot_of = '''i => { const r = document.querySelector(`[data-buy-next="${i}"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }'''
        page = new_page(); open_game(page); page.click('#btnStartShift')
        brands = 'state.shafts.map(s => s.brandId).join()'
        def give(coins): page.evaluate('c => { state.coins = c; updateHUD(); }', coins)
        def press(i): page.touchscreen.tap(*page.evaluate(spot_of, i))
        t.check('Під зачиненою шахтою кнопки немає', page.locator('[data-buy-next]:visible').count() == 1)
        give(109); press(0)
        t.check('Без грошей кнопка під шахтою не купує', page.evaluate('state.coins === 109 && state.shafts[0].brandId === "sovlift"'))
        page.wait_for_timeout(650); give(5000); press(0)
        t.check('Один дотик під шахтою ставить наступний ліфт, гра не зупиняється', page.evaluate('state.coins === 4890 && state.shafts[0].brandId === "huinyan" && !state.paused') and not page.is_visible('#shopModal'))
        press(0); press(0)
        t.check('Подвійний дотик купує лише один ліфт', page.evaluate('state.coins === 4890'), str(page.evaluate('state.coins')))
        page.wait_for_timeout(950); page.evaluate('updateHUD()'); press(0)
        t.check('За мить можна купити ще один клас', page.evaluate('state.shafts[0].brandId === "otis" && state.coins === 4890 - 393'), page.evaluate(brands))
        page.wait_for_timeout(950); page.evaluate('updateHUD()'); x, y = page.evaluate(spot_of, 0)
        edge = page.evaluate('() => canvas.getBoundingClientRect().bottom - 4')
        page.touchscreen.tap(x, edge); page.touchscreen.tap(x, edge + 30)
        t.check('Палець, що ковзнув із поля на кнопку, не купує', page.evaluate('state.shafts[0].brandId === "otis"'))
        page.wait_for_timeout(650); page.click('#btnPause'); page.evaluate('() => document.querySelector("[data-buy-next]").click()')
        t.check('На паузі кнопка під шахтою не купує', page.evaluate('state.shafts[0].brandId === "otis" && state.paused')); page.click('#btnResume')
        page.evaluate('() => { triggerBreakdown(state.shafts[0]); }'); page.wait_for_timeout(650); press(0)
        t.check('Новий ліфт замінює зламаний і їде далі', page.evaluate('state.shafts[0].brandId === "schindler" && state.shafts[0].state === "idle"'), page.evaluate(brands))
        page.evaluate('() => { state.coins = 9000; unlockShaft(1); shaftUnlockedAt = -Infinity; unlockShaft(2); installLift(1, "sovlift"); installLift(2, "sovlift"); for (let i = 0; i < 90; i++) updateGame(1 / 60); }'); page.wait_for_timeout(650)
        press(2); press(1)
        t.check('Кнопка міняє ліфт саме у своїй шахті, дві різні можна натиснути поспіль', page.evaluate(brands) == 'schindler,huinyan,huinyan', page.evaluate(brands))
        page.wait_for_timeout(950); page.evaluate("() => { installLift(0, 'kone'); updateHUD(); }")
        t.check('Під найкращим ліфтом купувати вже нічого', 'Найкращий' in page.inner_text('[data-buy-next="0"]') and page.is_disabled('[data-buy-next="0"]') and not page.errors, '; '.join(page.errors))
        page = new_page(viewport=SMALL); open_game(page); page.click('#btnStartShift'); page.evaluate("() => { for (const s of state.shafts) Object.assign(s, { locked: false, brandId: 'sovlift' }); placeShafts(); }"); give(5000); page.wait_for_timeout(650)  # «Їдемо» натиснуто над кнопками ліфтів, швидкий дотик слідом не купує
        for i in range(3): press(i)
        t.check('Три ліфти купуються трьома дотиками поспіль', page.evaluate(brands) == 'huinyan,huinyan,huinyan' and page.evaluate('!state.paused') and not page.errors, page.evaluate(brands))
        for vp in (SMALL, PHONE, {'width': 412, 'height': 915}):  # ремонт на першому поверсі, а палець потроху сповзає на кнопку
            slipped = []
            for step in (14, 28, 60):
                page = new_page(viewport=vp); open_game(page); page.click('#btnStartShift')
                give(5000); page.evaluate('() => { triggerBreakdown(state.shafts[0]); state.shafts[0].brokenClicksNeeded = 99; }')
                x, y = page.evaluate('() => { const r = canvas.getBoundingClientRect(), c = getCabCenter(0, 1); return [r.left + c.x, r.top + c.y]; }')
                for k in range(12): page.touchscreen.tap(x, min(y + step * k, vp['height'] - 20)); page.wait_for_timeout(60)
                if page.evaluate('state.coins') != 5000: slipped.append(f'крок {step}')
                page.context.close()
            t.check(f'Ремонт зі сповзанням пальця не купує ліфт ({vp["width"]}×{vp["height"]})', not slipped, ', '.join(slipped))
        page = new_page(); open_game(page); page.click('#btnStartShift'); give(5000)
        for _ in range(8): press(0); page.wait_for_timeout(220); page.evaluate('updateHUD()')
        t.check('Швидка серія дотиків по кнопці купує один ліфт', page.evaluate('state.coins') == 4890, str(page.evaluate('state.coins')))
        page.wait_for_timeout(650); give(300)
        for _ in range(4): press(0); page.wait_for_timeout(200)
        give(5000); press(0)
        t.check('Нетерплячі дотики до того, як вистачить грошей, купівлі не заважають', page.evaluate('state.shafts[0].brandId') == 'otis', page.evaluate(brands))
        # Далі важать частки секунди: сторінки попередніх перевірок закриваємо, бо вони забирають час у цієї
        for old_ctx in browser.contexts: old_ctx.close()
        for vp in (SMALL, {'width': 844, 'height': 390}, {'width': 640, 'height': 360}):
            page = new_page(viewport=vp); open_game(page); page.click('#btnStartShift')
            page.evaluate('() => { state.coins = 9000; for (const s of [1, 2]) { shaftUnlockedAt = -Infinity; unlockShaft(s); } for (let i = 0; i < 90; i++) updateGame(1 / 60); }')
            spots = [page.evaluate(spot_of, i) for i in range(3)]; page.evaluate('() => { window.__game = state; endGame(); }')
            for s in spots: page.touchscreen.tap(*s)
            t.check(f'Дотик у мить кінця зміни не натискає кнопок звіту ({vp["width"]}×{vp["height"]})', page.evaluate('state === window.__game') and page.is_visible('#gameOverModal') and not page.is_visible('#leaderboardModal'))
            for _ in range(4): page.wait_for_timeout(200); page.touchscreen.tap(*spots[1])
            t.check(f'Серія дотиків через кінець зміни звіту не чіпає ({vp["width"]}×{vp["height"]})', page.evaluate('state === window.__game') and page.is_visible('#gameOverModal') and not page.is_visible('#leaderboardModal'))
            page.wait_for_timeout(450); page.click('#btnEndMenu')
            t.check(f'За мить звіт слухається ({vp["width"]}×{vp["height"]})', page.is_visible('#startModal'))
            page.context.close()
        for vp in (SMALL, PHONE, {'width': 412, 'height': 915}, {'width': 640, 'height': 360}, {'width': 568, 'height': 320}, {'width': 1280, 'height': 720}):
            page = new_page(viewport=vp); open_game(page); page.click('#btnStartCareer'); page.evaluate('document.fonts.ready'); bad = []
            for n in range(3):
                if n: page.evaluate('n => { state.coins = 9999; shaftUnlockedAt = -Infinity; unlockShaft(n); for (let i = 0; i < 90; i++) updateGame(1 / 60); }', n)
                for tier in range(5):
                    bad += page.evaluate('''([n, tier]) => {
                      const bad = [], cv = canvas.getBoundingClientRect(), shown = [...document.querySelectorAll('#liftBar .key')].filter(b => b.offsetParent);
                      state.shafts.forEach(s => { if (!s.locked) s.brandId = ELEVATOR_BRANDS[tier].id; }); state.coins = tier % 2 ? 123456 : 12400; updateHUD();
                      if (shown.length !== n + 2) bad.push(`кнопок ${shown.length}`);
                      let edge = 0;
                      for (const b of shown) {
                        const r = b.getBoundingClientRect(), i = b.dataset.buyNext;
                        if (r.left < edge + 2 || r.right > innerWidth || r.bottom > innerHeight || r.width < 44 || r.height < 44) bad.push(`${n} ${i ?? 'гроші'}: ${Math.round(r.left)}-${Math.round(r.right)}, ${Math.round(r.height)}`);
                        edge = r.right;
                        if (i !== undefined && Math.abs(r.left + r.width / 2 - cv.left - getCabCenter(+i, 1).x) > 1) bad.push(`${i} не під шахтою`);
                        for (const el of b.querySelectorAll('.buy-name, .buy-price, .hud-label, #hudCashPill')) {
                          const range = document.createRange(); range.selectNodeContents(el); const q = range.getBoundingClientRect();
                          if (q.left < r.left + 2 || q.right > r.right - 2 || q.top < r.top + 2 || q.bottom > r.bottom - 5) bad.push(`${ELEVATOR_BRANDS[tier].id}: «${el.textContent}» не вміщується`);
                          if (el.id === 'hudCashPill' && q.height > 30) bad.push('гроші у два рядки');
                        }
                      }
                      if (layout.baseH < 4) bad.push(`фундамент ${layout.baseH}`);
                      return bad; }''', [n, tier])
            t.check(f'Кнопки стоять під своїми шахтами, написи вміщуються ({vp["width"]}×{vp["height"]})', not bad and not page.errors, ', '.join(bad[:6] + page.errors))
            page.context.close()

        # --- Ліга під'їзду: три телефони, один підроблений Firebase, дату підміняємо
        league_db, puts = {}, []
        def league_cloud(route):
            req = route.request; u = urlparse(req.url)
            head = {**cors, 'Access-Control-Allow-Methods': '*', 'Access-Control-Allow-Headers': '*'}
            if req.method == 'OPTIONS': return route.fulfill(status=200, headers=head)
            if req.method in ('PUT', 'POST'):
                rec = {**json.loads(req.post_data), 'ts': 1000 + len(league_db)}
                rec_id = u.path.split('/')[-1].replace('.json', '') if req.method == 'PUT' else f'-id{len(league_db)}'
                if rec_id[0] == 'L': puts.append(rec_id)
                league_db[rec_id] = rec
                return route.fulfill(json=rec, headers=head)
            q = {k: json.loads(v[0]) for k, v in parse_qs(u.query).items() if k in ('startAt', 'endAt', 'equalTo')}
            rows = {k: r for k, r in league_db.items() if q.get('startAt', q.get('equalTo', '')) <= r['seed'] <= q.get('endAt', q.get('equalTo', '~'))}
            route.fulfill(content_type='application/json', body=json.dumps(rows or None), headers=head)
        def league_phone(iso, nick, hash_='', viewport=SMALL):
            page = new_page(viewport=viewport); set_date(page, iso)
            page.route('**/js/config.js*', lambda r: r.fulfill(content_type='text/javascript', body=with_daily(config)))
            page.route('https://lifter.test/**', league_cloud)
            open_game(page, hash_); old_nick(page); page.fill('#nicknameInput', nick)
            page.evaluate('() => { copyTextToClipboard = text => { window.__copied = text; }; }')
            return page
        settle = 'async () => { await loadLeagueTable(0); renderLeaguePlate(); }'
        FRI, SUN, MON = '2026-12-25T10:00:00Z', '2026-12-27T10:00:00Z', '2026-12-28T10:00:00Z'
        def play(page, score):
            page.evaluate('() => { state.delivered = 150; state.cleanTrips = 50; }'); finish(page, score); page.evaluate(settle)
        olia = league_phone(FRI, 'Диспетчер 1234')
        t.check('Ліга: тиждень починається в понеділок, код таблиці не схожий на код зміни дня', olia.evaluate("""() => {
          const mon = getDailyDay(new Date('2026-12-21T10:00:00Z')), codes = Array.from({ length: 300 }, (_, i) => getLeaguePrefix('ABCDEF', mon + i * 7));
          return [0, 1, 6].every(i => getWeekStart(mon + i) === mon) && getWeekStart(mon + 7) === mon + 7 && codes.every(c => /^[A-Z][A-Z0-9]{4}$/.test(c)) && new Set(codes).size === 300; }"""))
        olia.click('#btnStartDaily'); play(olia, 5000)  # зіграно ще до ліги
        olia.click('#btnEndMenu'); olia.wait_for_timeout(450)
        olia.fill('#nicknameInput', 'Оля')  # нікнейм змінено вже після гри
        olia.click('#btnStartLeague'); olia.touchscreen.tap(180, 600)
        t.check('Ліга: другий дотик подвійного не створює її', olia.evaluate('loadLeague() === null'))
        olia.wait_for_timeout(450); olia.fill('#leagueNameInput', "Під'їзд <b>№2</b>"); olia.click('#btnLeagueCreate'); olia.evaluate(settle)
        invite = olia.evaluate('window.__copied'); link = invite.split('/index.html')[1]
        t.check('Ліга: запрошення має назву й посилання, яке не обірветься на апострофі', "«Під'їзд <b>№2</b>»" in invite and link.startswith('#liga=') and not re.search("['<>() ]", link) and '—' not in invite, invite)
        oleh = league_phone(FRI, 'Олег', link)
        t.check('Ліга: посилання кличе в лігу, а не на дуель', oleh.is_visible('#leagueInviteBanner') and not oleh.is_visible('#seedChallengeBanner') and "Під'їзд <b>№2</b>" in oleh.inner_text('#leagueInviteText'), oleh.inner_text('#leagueInviteText'))
        oleh.click('#btnStartDaily')
        t.check('Ліга: «Їдемо» за запрошенням вводить у лігу й починає зміну дня', oleh.evaluate('state.dailyDay > 0 && loadLeague().code') == link[6:12])
        play(oleh, 7000)
        t.check('Ліга: звіт показує місце', 'місце 1 з 2, відрив 2000' in oleh.inner_text('#endLeague'), oleh.inner_text('#endLeague'))
        oleh.click('#btnReplaySameSeed'); play(oleh, 6000)
        t.check('Ліга: гірший повтор у базу не йде', sum(r['score'] == 6000 for k, r in league_db.items() if k[0] == 'L') == 0)
        oleh.click('#btnPlayNewSeed'); play(oleh, 9999)
        t.check('Ліга: звичайний спринт не рахується', not oleh.is_visible('#endLeague') and all(r['score'] != 9999 for k, r in league_db.items() if k[0] == 'L') and oleh.inner_text('#btnEndLb') == 'Лідери')
        at(oleh, SUN); oleh.click('#btnStartDaily'); play(oleh, 1000)
        oleh.evaluate('returnToMenu()'); oleh.fill('#nicknameInput', 'Олег Великий'); oleh.evaluate('openLeague()'); oleh.evaluate(settle); oleh.wait_for_timeout(100)
        text = oleh.inner_text('#leagueList')
        t.check('Ліга: дні додаються, новий нікнейм не дає другого рядка', text.count('Олег') == 1 and 'Олег Великий (ти)' in text and '8000' in text and '5000' in text and 'фінал' in oleh.inner_text('#leagueWeek').lower(), text)
        if shots: oleh.screenshot(path=str(shots / '9-league.png'))
        t.check('Ліга: записи мають вигляд, який приймають правила бази', all(re.fullmatch(r'L[A-Za-z0-9]{19}', k) for k in puts) and all(re.fullmatch('[A-Z0-9]{6}', r['seed']) and r['mode'] == 'shift' for k, r in league_db.items() if k[0] == 'L'))
        t.check('Ліга: код ліги в базу не потрапляє', link[6:12] not in json.dumps(league_db))
        rows = olia.evaluate("async () => (await LeaderboardService.fetchRecords('shift')).map(r => [r.nickname, r.score, r.seed])")
        t.check('Ліга: її записів немає у спільній таблиці лідерів', all(r[1] > 0 and re.fullmatch('[0-9]{6}|[A-Z0-9]{4}', r[2]) for r in rows), str(rows))
        best = olia.evaluate("""() => { const w = getWeekStart(), p = 'QABCD', data = {};
          [100, 200, 300, 400, 500, 600, 700].forEach((score, i) => { data['Laaaaaaaaa' + '000000000' + i] = { nickname: 'А', mode: 'shift', seed: p + (i + 1), score, delivered: 90, cleanTrips: 1, day: 1, bestLift: '', ts: i }; });
          data.Lzzzzzzzzz0000000000 = { nickname: 'Б', mode: 'shift', seed: p + 1, score: 99999, delivered: 1, cleanTrips: 0, day: 1, bestLift: '', ts: 1 };
          data.L = null; return buildLeagueRows(data, p, w, w + 6).map(r => [r.nick, r.total]); }""")
        t.check('Ліга: у залік ідуть 5 найкращих днів, неможливий рахунок відкинуто', best == [['А', 2500]], str(best))
        at(olia, MON); olia.evaluate(settle)
        t.check('Ліга: у понеділок меню оголошує Диспетчера тижня', 'Диспетчер тижня: Олег Великий' in olia.inner_text('#btnStartLeague') and olia.is_visible('#leaguePlateNew'), olia.inner_text('#btnStartLeague'))
        olia.click('#btnStartLeague'); olia.evaluate(settle); olia.wait_for_timeout(450); text = olia.inner_text('#leagueModal')
        t.check('Ліга: новий тиждень починається з нуля, видно, хто ще не заходив', 'Олег Великий, 8000' in text and 'ще не заходили: Олег Великий' in text and '5000' not in text, text)
        olia.click('#btnCloseLeague'); olia.wait_for_timeout(450)
        t.check('Ліга: переглянутий підсумок більше не «Нове!»', not olia.is_visible('#leaguePlateNew'))
        olia.unroute('https://lifter.test/**'); olia.route('https://lifter.test/**', lambda r: r.abort())
        olia.click('#btnStartDaily'); play(olia, 3000)
        t.check("Ліга: без зв'язку звіт обіцяє надіслати результат пізніше", 'щойно буде' in olia.inner_text('#endLeague'), olia.inner_text('#endLeague'))
        olia.unroute('https://lifter.test/**'); olia.route('https://lifter.test/**', league_cloud); olia.evaluate(settle)
        t.check("Ліга: результат без зв'язку надходить згодом", sum(r['score'] == 3000 for k, r in league_db.items() if k[0] == 'L') == 1)
        olia.unroute('https://lifter.test/**'); olia.route('https://lifter.test/**', lambda r: r.fulfill(status=401, json={}, headers=cors) if r.request.method != 'OPTIONS' else league_cloud(r))
        olia.click('#btnReplaySameSeed'); play(olia, 4000)
        olia.unroute('https://lifter.test/**'); olia.route('https://lifter.test/**', league_cloud); olia.evaluate(settle)
        t.check('Ліга: після відмови бази результат не губиться', sum(r['score'] == 4000 for k, r in league_db.items() if k[0] == 'L') == 1)
        olia.evaluate("() => { returnToMenu(); state.gameOver = false; startDailyShift(); state.dailyDay -= 1; }"); play(olia, 2000)
        olia.wait_for_timeout(100)
        t.check('Ліга: зміна, дограна після півночі неділі, йде в минулий тиждень', 'минулий тиждень' in olia.inner_text('#endLeague') and olia.evaluate("getLeagueRows(loadLeague(), getWeekStart() - 7).find(r => r.nick === 'Оля').days[6]") == 2000, olia.inner_text('#endLeague'))
        at(oleh, MON); oleh.fill('#nicknameInput', 'Олежик'); oleh.evaluate('openLeague()'); oleh.evaluate(settle); oleh.wait_for_timeout(100); text = oleh.inner_text('#leagueList')
        t.check('Ліга: переможця з новим нікнеймом гра впізнає', '★ Олежик (ти)' in text and 'не заходили' not in text, text)
        twin = league_phone(MON, 'олежик', link); twin.click('#btnStartDaily'); play(twin, 12345); twin.click('#btnEndLb'); twin.evaluate(settle); twin.wait_for_timeout(100); text = twin.inner_text('#leagueList')
        t.check('Ліга: про двох гравців з одним нікнеймом є попередження', 'з двох пристроїв' in text and text.lower().count('олежик') == 2, text)
        crowd = '''() => { const w = getWeekStart(), l = loadLeague(), days = [15432, 0, 0, 0, 0, 0, 0];
          for (const week of [w, w - 7]) leagueWeeks[getLeaguePrefix(l.code, week)] = { at: performance.now(), rows: Array.from({ length: 15 }, (_, i) => ({ nick: `Гравець номер ${i}`, tags: [i ? `t${i}` : l.tag], days: i % 2 ? days : [0, ...days.slice(0, 6)], total: 65432 })) };
          renderLeagueTable(l, true); const list = document.getElementById('leagueList').getBoundingClientRect(), bad = [];
          for (const row of document.querySelectorAll('#leagueList .lb-row')) { const a = row.querySelector('.league-days').getBoundingClientRect(), b = row.querySelector('.lb-score').getBoundingClientRect(); if (a.right > b.left || b.right > innerWidth) bad.push('рахунок накладається'); }
          const last = document.getElementById('btnLeagueLeave'); last.scrollIntoView(); const r = last.getBoundingClientRect(); if (r.bottom > innerHeight + 9 || r.top < 0) bad.push('вихід не видно');
          if (list.height < 110) bad.push(`список ${Math.round(list.height)}`); return [...new Set(bad)]; }'''
        tight = []
        for w, h in ((360, 560), (360, 640), (390, 844), (412, 915), (740, 360), (667, 375), (1280, 720)):
            twin.set_viewport_size({'width': w, 'height': h}); tight += [f'{w}×{h}: {b}' for b in twin.evaluate(crowd)]
            if shots: twin.screenshot(path=str(shots / f'9-league-{w}x{h}.png'))
        t.check('Ліга: таблицю з 15 гравцями видно на всіх екранах', not tight, '; '.join(tight))
        olia.evaluate('() => { returnToMenu(); openLeague(); }'); olia.wait_for_timeout(450)
        olia.click('#btnLeagueLeave'); asked_first = olia.evaluate('Boolean(loadLeague())'); olia.wait_for_timeout(450); olia.click('#btnLeagueLeave')
        tag = olia.evaluate('readLeague().tag'); olia.evaluate("joinLeague(readLeague().code, 'Знову')")
        t.check('Ліга: хто повернувся, лишається тим самим гравцем', olia.evaluate('loadLeague().tag') == tag); olia.evaluate('saveLeague({ ...loadLeague(), left: true })')
        t.check('Ліга: вихід перепитує', asked_first and olia.evaluate('loadLeague() === null') and not olia.is_visible('#leagueModal'))
        for bad_hash in ('#liga=', '#liga=AB', '#liga=ABCDEF&name=%E0%A4%A', '#liga=ABCDEF&name=' + 'Я' * 200):
            olia.goto('about:blank'); olia.goto(url + bad_hash, wait_until='load')
        t.check('Ліга: пошкоджене посилання гру не ламає', len(olia.evaluate('leagueInvite.name')) == 24 and not olia.errors and not oleh.errors, '; '.join(olia.errors + oleh.errors))
        olia.evaluate("lsSet(LS_LEAGUE, '{\"code\":5}')"); olia.goto('about:blank'); olia.goto(url, wait_until='load')
        t.check('Ліга: пошкоджене збереження гру не ламає', olia.is_visible('#btnStartLeague') and not olia.errors, '; '.join(olia.errors))
        blocked = []
        for w, h in ((360, 560), (360, 640), (375, 667), (390, 844), (412, 915), (740, 360), (1280, 720)):
            page = new_page(viewport={'width': w, 'height': h}, daily=True); open_game(page)
            page.evaluate("""() => { saveLeague({ code: 'ZZZZZZ', name: 'Програмісти третього під', tag: 'abcdefghi', from: 0, here: '', sent: {}, seen: 0 }); refreshMenu();
              document.getElementById('dailyTop').classList.remove('hidden');
              document.getElementById('dailyTop').textContent = 'Рекорд дня: 18120, Олександр Довгий'; }""")
            page.evaluate('document.fonts.ready')
            hit = page.evaluate("""() => { const box = q => document.querySelector(q).getBoundingClientRect(), a = box('#btnStartLeague');
              return ['.menu-notice', '.menu-console'].filter(q => { const b = box(q); return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1; }).concat(a.bottom > innerHeight || a.height < 44 ? ['екран'] : []); }""")
            if hit: blocked.append(f'{w}×{h}: {", ".join(hit)}')
            page.context.close()
        t.check('Ліга: табличка в меню нічого не перекриває', not blocked, '; '.join(blocked))

        # --- Лічильник гравців: замість бази відповідає тест
        page = new_page(viewport=SMALL); open_game(page)
        t.check('Лічильник гравців: перевірки на своєму комп\'ютері нікого не рахують', page.evaluate('STATS_DB_URL') == '')
        stats_config = re.sub(r"const STATS_DB_URL = .*", "const STATS_DB_URL = 'https://lifter.test';", config)
        stats, sent = {}, []
        def fake_stats(route):
            req = route.request
            if req.method == 'PATCH':
                date, body = req.url.split('/stats/')[1].split('.json')[0], json.loads(req.post_data)
                sent.append(body)
                for m in body: stats.setdefault(date, {})[m] = stats.get(date, {}).get(m, 0) + 1
            route.fulfill(content_type='application/json', body=json.dumps(stats), headers={**cors, 'Access-Control-Allow-Methods': '*', 'Access-Control-Allow-Headers': '*'})
        def stats_page(iso, known=False, handler=fake_stats):
            page = new_page()
            page.route('**/js/config.js*', lambda r: r.fulfill(content_type='text/javascript', body=stats_config))
            page.route('https://lifter.test/**', handler)
            set_date(page, iso); open_game(page)
            if not known: page.evaluate('localStorage.clear()')
            return page
        def counted(page):
            page.evaluate('statsQueue'); return json.loads(json.dumps(stats))
        page = stats_page('2026-12-25T10:00:00Z')
        page.click('#btnStartShift'); page.click('#btnCoachClose'); first = counted(page)
        page.click('#btnPause'); page.click('#btnMenuFromPause'); page.click('#btnStartShift')
        t.check('Лічильник гравців: нова людина рахується один раз, навіть якщо починала двічі', first == counted(page) == {'2026-12-25': {'people': 1, 'fresh': 1}}, str(stats))
        finish(page, 500); once = counted(page)
        for _ in range(3): page.click('#btnReplaySameSeed'); finish(page, 600)
        t.check('Лічильник гравців: «дограли» й «ще раз» рахуються один раз за день', once['2026-12-25'].get('again') is None
                and counted(page) == {'2026-12-25': {'people': 1, 'fresh': 1, 'finished': 1, 'again': 1}}, str(stats))
        at(page, '2026-12-26T10:00:00Z'); page.click('#btnStartShift')
        t.check('Лічильник гравців: назавтра та сама людина рахується знову, але вже не як нова', counted(page)['2026-12-26'] == {'people': 1}, str(stats))
        stats.clear(); page = stats_page('2026-12-25T10:00:00Z', known=True); page.click('#btnStartCareer')
        page.evaluate('() => { state.timeElapsed = CAREER_DAY_DURATION - 0.01; updateGame(0.05); pickDayCard(state.cardOffer.find(id => state.coins >= getCardPrice(CARD_MAP[id], state.day))); }')
        t.check("Лічильник гравців: завершений день кар'єри - це дограна зміна, а давній гравець - не новий", counted(page) == {'2026-12-25': {'people': 1, 'finished': 1}}, str(stats))
        stats.clear(); page = stats_page('2026-12-25T21:58:00Z', handler=lambda r: r.abort())  # за дві хвилини до київської півночі
        page.click('#btnStartShift'); page.click('#btnCoachClose'); counted(page)
        set_date(page, '2026-12-25T22:01:00Z'); page.evaluate("getDailyDay = () => Date.UTC(2026, 11, 26) / 864e5")
        finish(page, 500); counted(page)
        page.unroute('https://lifter.test/**'); page.route('https://lifter.test/**', fake_stats)
        offline_ok = not stats; page.click('#btnPlayNewSeed')
        t.check("Лічильник гравців: без зв'язку й через північ нічого не губиться і не подвоюється", offline_ok and not page.errors
                and counted(page) == {'2026-12-25': {'people': 1, 'fresh': 1, 'finished': 1}, '2026-12-26': {'people': 1}}, str(stats))
        t.check('Лічильник гравців: у базу йде лише «плюс один», без нікнейму й інших даних', sent and all(
                m in ('people', 'fresh', 'finished', 'again') and v == {'.sv': {'increment': 1}} for body in sent for m, v in body.items()), str(sent))
        stats.clear(); page = stats_page('2026-12-25T10:00:00Z', known=True); broken = []
        for wait in ('5', '{"2026-12-25":5}', '"x"', 'null'):
            for done in ('[]', '["people"]'):
                page.evaluate("v => lsSet(LS_STATS, v)", f'{{"day":{page.evaluate("getDailyDay()")},"done":{done},"wait":{wait}}}')
                page.click('#btnStartShift'); finish(page, 500)
                if page.errors or not page.is_visible('#gameOverModal'): broken.append(wait + done)
                page.evaluate('returnToMenu()')
        t.check('Лічильник гравців: пошкоджена пам\'ять телефона не зупиняє гру', not broken, str(broken + page.errors[:1]))
        stats.clear(); page = stats_page('2026-12-25T10:00:00Z'); page.evaluate(put_old, old_saves); page.reload(wait_until='load'); page.click('#btnStartShift')
        t.check('Лічильник гравців: після скидання теж починає з нуля', counted(page) == {'2026-12-25': {'people': 1, 'fresh': 1}}, str(stats))
        # Сторінка для власника
        stats.update({'2026-12-25': {'people': 12, 'fresh': 9, 'finished': 6, 'again': 3}, '2026-12-24': {'people': 1204, 'fresh': 1100, 'finished': 640, 'again': 210}})
        page = new_page(viewport=SMALL); page.route('**/js/config.js*', lambda r: r.fulfill(content_type='text/javascript', body=stats_config))
        page.route('https://lifter.test/**', fake_stats); set_date(page, '2026-12-25T10:00:00Z')
        page.goto(url.replace('index.html', 'stats.html')); page.wait_for_selector('table')
        rows = [re.sub(r'\s+', ' ', r).strip() for r in page.locator('tbody tr').all_inner_texts()]
        t.check('Сторінка з числами показує дні й частки', rows == ['Сьогодні 12 9 75% 6 50% 3 50%', '24 грудня 1204 1100 91% 640 53% 210 33%'] and not page.errors, str(rows + page.errors))
        t.check('Сторінка з числами вміщується на екран 360 пікселів', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        if shots: page.screenshot(path=str(shots / '8-stats.png'), full_page=True)

        # --- Новорічний під'їзд: з'являється й зникає за датою, нічого не ламає
        bad, logs = [], []
        for iso, festive in (('2026-12-31T20:00:00Z', True), ('2027-01-14T20:00:00Z', True), ('2027-01-14T23:00:00Z', False), ('2026-11-30T12:00:00Z', False)):
            page = new_page(); set_date(page, iso)
            got = {}
            page.on('response', lambda r, got=got: got.update({r.url: r}) if '/img/look/' in r.url else None)
            open_game(page, '#shift=NY26'); page.wait_for_function('lookWaiting === 0', polling=50)
            if page.evaluate('newYear') != festive: bad.append(f'{iso}: свято {not festive}')
            if any('/ny/' in u for u in got) != festive: bad.append(f'{iso}: не ті картинки')
            if festive and any(re.search(r'look/(floor|basement|roof)', u) for u in got): bad.append(f'{iso}: зайві звичайні картинки')
            lost = [u for u, r in got.items() if r.status != 200] + page.evaluate('LOOK_NAMES.filter(n => !lookPics.has(n))')
            if lost: bad.append(f'{iso}: немає {lost[:3]}')
            size = sum((ROOT / urlparse(u).path.lstrip('/')).stat().st_size for u in got)
            if size > 1024 * 1024: bad.append(f'{iso}: на старті {size // 1024} КБ картинок')
            page.click('#btnStartShift'); logs.append(page.evaluate(RUN, {'seconds': 60, 'fps': 60, 'active': True}))
            # Кожна пора дня, блекаут, вимкнений рух: кадр малюється без помилок. У темряві гірлянди гаснуть
            page.evaluate("""() => { for (const sky of [0, 1, 2, 3]) for (const dark of [0, 1]) { shownSky = sky; blackoutLevel = dark; render(); } }""")
            if festive and page.evaluate("getGarlandPower(0, 0, { lamp: 1 }, 1) > 0.01 && blackoutLevel === 1"): bad.append(f'{iso}: гірлянди світять у блекаут')
            if festive:  # уночі порожній поверх лишається помітно темнішим за той, де чекають
                lit, empty = page.evaluate("""() => { shownSky = 3; blackoutLevel = 0; state.activeEvent = null; state.waitingByFloor.forEach(q => q.splice(0)); state.walkers.length = 0; state.shafts.forEach(s => { s.y = 8; s.trail = []; });
                  getCurrentPhase = () => ({ ...getPhaseAt('shift', 0), sky: 1 });
                  const red = level => { lampLevel[2] = level; lastRenderAt = performance.now() / 1000; render(); const k = canvas.width / layout.w, d = ctx.getImageData(35 * k, (layout.roofH + 6 * layout.floorH) * k, (layout.lobbyW - 40) * k, (layout.floorH - 8) * k).data;
                    let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i]; return sum / d.length * 4; };
                  return [red(1), red(0)]; }""")
                if lit < empty * 2: bad.append(f'{iso}: вогні ховають лампу, {lit:.0f} проти {empty:.0f}')
            bad += page.errors; page.context.close()
        t.check("Новорічний під'їзд з'являється й зникає за датою, картинок на старті до 1 МБ", not bad, '; '.join(bad))
        t.check('Прикраси не міняють пасажирів і подій', all(l == logs[0] for l in logs[1:]) and logs[0]['log'])

        # --- Вигляд і швидкодія зі справжнім циклом анімації
        for old in list(browser.contexts): old.close()  # забуті сторінки теж малюють і псують замір
        page = new_page(manual=False); set_date(page, '2026-12-31T12:00:00Z')  # зі святковими прикрасами кадр найважчий
        open_game(page, '#shift=ABCD')
        page.evaluate('document.fonts.ready')
        if shots: page.wait_for_timeout(700); page.screenshot(path=str(shots / '1-menu.png'))
        page.click('#btnStartShift')
        page.evaluate("""() => { state.shafts.forEach(s => { s.locked = false; }); placeShafts(); ['otis', 'schindler', 'kone'].forEach((b, i) => state.shafts[i].brandId = b);
          for (let i = 0; i < 60 * 24; i++) { if (i % 70 === 0) for (const s of state.shafts) if (s.state === 'idle' && !s.queue.length) {
            const next = s.passengers[0] ? s.passengers[0].toFloor : state.waitingByFloor.findIndex(q => q.length > 0); if (next > 0) dispatchShaftToFloor(s.index, next); }
            updateGame(1 / 60); } }""")
        # Міряємо справжні кадри гри. Якщо малювати їх поспіль без пауз, черга відеокарти переповнюється, чого в грі не буває
        ms, fps = page.evaluate("""() => new Promise(done => {
          const draw = render, from = performance.now(); let spent = 0, frames = 0;
          render = () => { const a = performance.now(); draw(); spent += performance.now() - a; frames++; };
          const tick = () => { const t = performance.now() - from; if (t < 2500) return requestAnimationFrame(tick); render = draw; done([spent / frames, frames / t * 1000]); };
          requestAnimationFrame(tick); })""")
        t.check(f'Малювання кадру вкладається у 8 мс ({ms:.1f} мс), гра йде плавно ({fps:.0f} кадрів/с)', ms < 8 and fps > 30)  # у пісочниці немає відеокарти
        if shots:
            page.wait_for_timeout(250); page.screenshot(path=str(shots / '2-game.png'))
            page.evaluate('() => { state.coins = 900; }'); page.click('#btnShop'); page.click('#shopTabLifts'); page.wait_for_timeout(300)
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
                x, y = page.evaluate("""f => { const s = state.shafts[0]; s.y = f === 8 ? 1 : 8; s.state = 'idle'; s.queue = [];
                  const r = canvas.getBoundingClientRect(), c = getCabCenter(0, f);
                  return [r.left + c.x * r.width / layout.w, r.top + c.y * r.height / layout.h]; }""", floor)
                page.touchscreen.tap(x, y)
                got = page.evaluate('state.shafts[0].queue[0] ?? null')
                if got != floor: missed.append(f'{floor} -> {got}')
            t.check(f'Дотик потрапляє на той поверх, який видно ({vp["width"]}×{vp["height"]})', not missed, ', '.join(missed))
            page.context.close()
        # Повна черга в аврал: портрети не налазять одне на одного й на шахту, номер великий, обличчя трьох настроїв різні
        for vp in (SMALL, PHONE, {'width': 412, 'height': 915}, {'width': 844, 'height': 390}):
            page = new_page(viewport=vp); open_game(page); page.click('#btnStartShift'); page.evaluate('[...RARE_ARCH_KEYS, ...SUPER_ARCH_KEYS, ...LATE_ARCH_KEYS].forEach(loadRareLook); loadCareerLook()')
            page.wait_for_function('lookWaiting === 0 && [...RARE_ARCH_KEYS, ...SUPER_ARCH_KEYS, ...LATE_ARCH_KEYS, ...Object.keys(CAREER_NEIGHBOURS)].every(a => lookPics.has(`${a}-face`))', polling=100)
            bad = page.evaluate("""() => {
              if (typeof getQueueTiles === 'undefined') return ['портретів немає'];
              const bad = [], archs = Object.keys(ARCHETYPES), left = [1, 0.4, 0.1];
              state.shafts.forEach(s => { s.locked = false; s.brandId = 'sovlift'; }); placeShafts(); state.walkers = []; state.walkingIds.clear();
              for (let f = 1; f <= NUM_FLOORS; f++) state.waitingByFloor[f] = Array.from({ length: f > 6 ? 7 : f }, (_, i) => {
                const arch = archs[(f * 3 + i) % archs.length], maxPatience = ARCHETYPES[arch].patience;
                return { id: 9000 + f * 10 + i, arch, isVip: arch === 'vip', fromFloor: f, toFloor: 1 + (f + i) % NUM_FLOORS, patience: maxPatience * left[(f + i) % 3], maxPatience, bobPhase: i };
              });
              for (let n = 1; n <= 7; n++) { // сьомий - рідкісний сусід, він заходить і в повну чергу
                const t = getQueueTiles(n), xs = Array.from({ length: n }, (_, i) => t.x(i));
                if (xs[n - 1] < 0 || xs[0] + t.w > getShaftX(0)) bad.push(`${n}: виходить за хол`);
                if (xs.some((x, i) => i && x + t.w >= xs[i - 1])) bad.push(`${n}: портрети накладаються`);
                if (t.w < (n > 6 ? 13 : 16) || t.top < 0 || t.top + t.h > layout.floorH - SLAB_H) bad.push(`${n}: розмір ${t.w}×${t.h}`);
              }
              const pics = [0, 1, 2].map(mood => queueTileSprite({ arch: 'manager' }, mood, 30, 50, false).toDataURL());
              if (new Set(pics).size < 3) bad.push('настрої однакові');
              for (const a of archs) if (!lookPics.has(`${a}-face`)) bad.push(`немає обличчя: ${a}`);
              // Хто заходить з вулиці, зупиняється там, де з'явиться його портрет
              state.waitingByFloor[1] = []; state.walkers = []; state.walkingIds.clear();
              for (let i = 0; i < 6; i++) spawnPassenger({ fromFloor: 1, toFloor: 5, arch: 'manager', bobPhase: 0 });
              state.walkers.forEach((wk, i) => { const t = getQueueTiles(i + 1); if (Math.abs(wk.targetX - t.x(i) - t.w / 2) > 4) bad.push(`${i + 1}: людина стає не там, де портрет`); });
              state.walkers = []; state.walkingIds.clear();
              // Без картинки й з новим типом пасажира гра малює далі
              ARCHETYPES.test = { ...ARCHETYPES.manager, weight: 3, rare: true };
              state.waitingByFloor[1][0].arch = 'test'; render(); delete ARCHETYPES.test; state.waitingByFloor[1][0].arch = 'manager'; render();
              return bad;
            }""")
            t.check(f'Черга до семи людей: обличчя й номери видно ({vp["width"]}×{vp["height"]})', not bad and not page.errors, ', '.join(bad + page.errors))
            if shots: page.screenshot(path=str(shots / f'8-queue-{vp["width"]}.png'))
            page.context.close()
        # Люди в кабіні: обличчя не ховаються за табло, стулками й одне за одним, а жести відповідають тому, що відбувається
        page = new_page(); open_game(page); page.click('#btnStartShift'); page.evaluate('[...RARE_ARCH_KEYS, ...SUPER_ARCH_KEYS, ...LATE_ARCH_KEYS].forEach(loadRareLook); loadCareerLook()')
        try: page.wait_for_function('Object.keys(ARCHETYPES).every(a => lookPics.has(`${a}-cab`))', polling=100)
        except Exception: pass  # яких саме картинок немає, скаже перевірка нижче
        bad = page.evaluate('''() => {
          if (typeof getCabFrame === 'undefined') return ['люди в кабіні не реагують'];
          const bad = [], frames = Object.keys(CAB_FRAMES).length;
          for (const a of Object.keys(ARCHETYPES)) { const pic = lookPics.get(`${a}-cab`); if (!pic || pic.width !== CAB_CELL * frames || pic.height !== CAB_CELL) bad.push(`картинка ${a}`); }
          const seen = (patience, opts) => { const s = new Set(); for (let id = 1; id < 30; id++) for (let t = 0; t < 30; t += 0.2) s.add(getCabFrame({ id, arch: 'manager', patience, maxPatience: 10, bobPhase: id }, t, opts)); return [...s].sort().join(); };
          const want = (name, got, list) => { if (got !== list) bad.push(`${name}: ${got}`); };
          want('спокійні', seen(9), 'idle,look,phone1,phone2,yawn1,yawn2');
          want('нервують', seen(4), 'look,watch');
          want('зляться', seen(1), 'angry1,angry2');
          want('приїхали вчасно', seen(9, { arrivesIn: 0.5 }), 'joy1,joy2');
          want('приїхали запізно', seen(1, { arrivesIn: 0.5 }), 'angry1,angry2');
          want('блекаут', seen(9, { dark: true }), 'phone1,phone2');
          want('блекаут біля свого поверху', seen(9, { dark: true, arrivesIn: 0.5 }), 'phone1,phone2');
          want('без руху', seen(1, { still: true }), 'angry1');
          for (const [w, h] of [[63, 47], [70, 70], [118, 70], [150, 70]]) for (const windowed of [false, true]) for (let n = 1; n <= CAB_MAX_SHOWN; n++) {
            const { meter, spots } = getCabSpots(n, w, h, windowed), name = `${n} у кабіні ${w}×${h}${windowed ? ' з віконцями' : ''}`;
            if (spots.length !== n || spots.some(s => s.x < meter * 0.1 || s.x > w - meter * 0.1)) bad.push(`${name}: за стінкою`);
            if (windowed && spots.some(s => Math.abs(s.x / w - (s.x < w / 2 ? 0.25 : 0.75)) > 0.18)) bad.push(`${name}: не у віконці`);
            if (!windowed && n < 5 && spots.some(s => Math.abs(s.x - w / 2) < 3)) bad.push(`${name}: за щілиною між стулками`);
            for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) if (Math.hypot(spots[i].x - spots[j].x, (spots[i].drop - spots[j].drop) * meter) < (windowed && n > 4 ? 5 : 8)) bad.push(`${name}: обличчя одне за одним`);
          }
          const s = state.shafts[0]; s.passengers = [0, 1, 2].map(i => ({ id: 7100 + i, arch: ['vip', 'sofa', 'manager'][i], fromFloor: 1, toFloor: 5, patience: 9, maxPatience: 10, bobPhase: i }));
          const before = JSON.stringify([s, state.score, state.coins]); render(); if (JSON.stringify([s, state.score, state.coins]) !== before) bad.push('малювання міняє гру');
          lookPics.delete('vip-cab'); ARCHETYPES.test = { ...ARCHETYPES.manager }; s.passengers[2].arch = 'test'; render(); delete ARCHETYPES.test; // без картинки гра малює далі
          return bad;
        }''')
        t.check('Люди в кабіні: обличчя видно, радіють, позіхають, дивляться в телефон', not bad and not page.errors, ', '.join(bad + page.errors))
        page.context.close()
        # Кожна картка вміщується на екран, а її коротка назва - у смугу статусу
        for vp in (SMALL, PHONE, {'width': 412, 'height': 915}):
            page = new_page(viewport=vp); open_game(page); page.click('#btnStartCareer'); page.evaluate('document.fonts.ready')
            bad = page.evaluate("""() => {
              const bad = [], groups = CARD_GROUPS.map(g => g.cards.map(c => c.id));
              for (let i = 0; i < 5; i++) {
                state.cardOffer = groups.map(g => g[i % g.length]);
                for (const [day, coins] of [[20, 123456], [20, 0], [11, 0]]) { // перед 11-м днем найдовше пояснення
                  state.day = day; state.coins = coins; showCardPicker(true);
                  for (const el of document.querySelectorAll('#cardsModal button, #cardsTitle')) {
                    const r = el.getBoundingClientRect();
                    if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight || el.scrollWidth > el.clientWidth + 1) bad.push(`${el.dataset.dayCard || el.id} ${Math.round(r.top)}-${Math.round(r.bottom)}`);
                  }
                }
              }
              state.cardOffer = null; hideCardPicker(); state.timeElapsed = 60;
              for (const id of Object.keys(CARD_MAP)) { // найдовший рядок новин: виклик, усі серця й страховка
                state.card = id; state.shield = getCardFx('shield'); state.duel = { nick: 'Оля', score: 12000 }; updateHUD(true); updateInfoStrip();
                const title = document.getElementById('infoStripTitle'), bar = document.getElementById('infoStripRight').getBoundingClientRect(), hearts = document.getElementById('hudHeartsPill').getBoundingClientRect();
                if (title.scrollWidth > title.clientWidth + 1 || bar.right > hearts.left || hearts.right > innerWidth) bad.push(`виклик: ${title.textContent} ${title.scrollWidth}>${title.clientWidth}`);
                state.duel = null; state.shield = 0;
              }
              state.shield = 2; state.score = 123456; state.day = 12; updateHUD(true); // подія поруч з усіма серцями, день поруч із великим рахунком
              for (const ev of OSBB_EVENTS) {
                startOsbbEvent({ ...ev, startsAt: state.timeElapsed, endsAt: state.timeElapsed + 15 });
                const title = document.getElementById('infoStripTitle');
                if (title.scrollWidth > title.clientWidth + 1) bad.push(`подія: ${title.textContent}`);
                clearActiveEvent();
              }
              for (const id of Object.keys(CARD_MAP)) { // табло паузи: картка дня
                state.card = id; togglePause(); const note = document.getElementById('pauseNote');
                if (!note.textContent.includes('Сьогодні') || note.scrollWidth > note.clientWidth + 1) bad.push(`пауза: ${note.textContent}`);
                togglePause();
              }
              if (document.getElementById('hudScorePill').getBoundingClientRect().left - document.getElementById('hudTimePill').getBoundingClientRect().right < 6) bad.push('день торкається рахунку');
              state.shield = 0; state.score = 0; state.day = 1; state.popups = []; updateHUD(true);
              return bad;
            }""")
            t.check(f'Картки дня, ціль виклику й серця видно повністю ({vp["width"]}×{vp["height"]})', not bad, ', '.join(bad))
            if shots:
                page.evaluate("() => { state.day = 10; state.coins = 2400; state.hearts = 3; state.timeElapsed = 10 * CAREER_DAY_DURATION - 0.01; state.paused = false; state.card = null; state.shield = 0; updateGame(0.05); }")
                page.wait_for_timeout(300); page.screenshot(path=str(shots / f'5-evening-{vp["width"]}.png'))
                page.wait_for_timeout(400); page.click('#btnNextDay'); page.wait_for_timeout(300); page.screenshot(path=str(shots / f'5-cards-{vp["width"]}.png'))
                page.evaluate("() => { pickDayCard(state.cardOffer[1]); state.duel = { nick: 'Оля', score: 12000 }; updateHUD(true); updateInfoStrip(); render(); }")
                page.screenshot(path=str(shots / f'6-card-duel-{vp["width"]}.png'), clip={'x': 0, 'y': 0, 'width': vp['width'], 'height': 110})
            page.context.close()
        for vp in (SMALL, PHONE, {'width': 412, 'height': 915}, {'width': 1280, 'height': 720}, {'width': 740, 'height': 360}):
            page = new_page(viewport=vp); open_game(page)
            page.evaluate('''() => { const ids = RESIDENTS.map(r => r.id); lsSet(LS_ALBUM, JSON.stringify({ rides: Object.fromEntries(RESIDENTS.map(r => [r.id, r.need - 1 || 1])), photos: ids.filter((_, i) => i % 3 !== 1), seen: [] })); openAlbum(); }''')
            page.evaluate('document.fonts.ready'); page.wait_for_load_state('networkidle')
            bad = page.evaluate('''() => {
              const bad = [], grid = document.getElementById('albumGrid'), box = grid.getBoundingClientRect();
              if (grid.scrollWidth > grid.clientWidth) bad.push('дошка ширша за екран');
              if ([...document.querySelectorAll('#albumGrid img')].some(i => !i.naturalWidth)) bad.push('немає фото');
              for (const el of document.querySelectorAll('.album-name, #albumHint, #albumCount, .album-help, #btnAlbumCareer')) if (el.scrollWidth > el.clientWidth + 1) bad.push(`обрізано: ${el.textContent}`);
              grid.scrollTop = 1e5; if (document.querySelector('#albumGrid').lastElementChild.getBoundingClientRect().bottom > box.bottom) bad.push('останню картку не видно');
              const foot = document.querySelector('.album-foot').getBoundingClientRect(); if (foot.bottom > innerHeight + 0.5 || foot.width < 300) bad.push('нижня панель');
              for (let i = 0; i < RESIDENTS.length; i++) { openResident(i); const r = document.getElementById('residentCard').getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) bad.push(`${RESIDENTS[i].title}: ${Math.round(r.top)}-${Math.round(r.bottom)}`); }
              closeResident(); grid.scrollTop = 0; return bad; }''')
            t.check(f'Альбом видно повністю ({vp["width"]}×{vp["height"]})', not bad, ', '.join(bad))
            if shots: page.screenshot(path=str(shots / f'8-album-{vp["width"]}.png'))
            page.context.close()
        for vp in (SMALL, PHONE, {'width': 412, 'height': 915}, {'width': 1280, 'height': 720}):
            covered = []
            for mode in ('Shift', 'Hardcore', 'Career'):
                page = new_page(viewport=vp); open_game(page); start(page, mode)
                page.evaluate('document.fonts.ready'); page.wait_for_timeout(200)
                covered += page.evaluate(COVERED, mode)
                if mode != 'Hardcore': covered += page.evaluate('''() => { state.activeEvent = null; const el = document.getElementById('infoStripTitle');
                  return SHIFT_PHASES.filter(p => { state.timeElapsed = p.end - 1; updateInfoStrip(); return el.scrollWidth > el.clientWidth; }).map(p => 'назву обрізано: ' + p.name); }''')
                page.context.close()
            t.check(f'Гроші, рахунок, час, серця й кнопки видно повністю ({vp["width"]}×{vp["height"]})', not covered, ', '.join(covered))
        browser.close()

    bad = [n for n, ok in t.rows if not ok]
    print(f'\nПройдено {len(t.rows) - len(bad)} з {len(t.rows)}')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
