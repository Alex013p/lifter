#!/usr/bin/env python3
"""Перевірка гри на рушії Safari (WebKit): головний шлях гравця, хардкор, далі пів хвилини випадкових дотиків.

Один раз у хмарі:   apt-get update && apt-get install -y webkit2gtk-driver xvfb gstreamer1.0-libav
Запуск з кореня:    python3 .claude/skills/playtest/scripts/webkit.py [--shots ТЕКА] [--seconds 30]

Це той самий рушій, що в iPhone, але збірка для Linux: помилки коду, вигляд і звуковий рушій він показує,
а дзвінки, вирізи екрана, «Поділитися», жести й швидкість iPhone - ні. Код виходу 0 - усе пройдено.
"""
import argparse, base64, json, os, random, subprocess, sys, threading, time, urllib.request
import http.server
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
W, H = 390, 664  # вікно MiniBrowser вужчим за 447 не буває, тому гра живе в рамці
CATCH = b"<script>window.__errs = []; addEventListener('error', e => __errs.push(e.message + ' ' + (e.filename || '') + ':' + e.lineno), true); addEventListener('unhandledrejection', e => __errs.push(String(e.reason)));</script>"
BINARY = Path('/usr/lib') / f'{os.uname().machine}-linux-gnu/webkit2gtk-4.1/MiniBrowser'

# Чого не має бути ніколи, хоч би куди тиснули
WRONG = """const bad = [];
  if (![state.coins, state.score, state.timeElapsed].every(v => Number.isFinite(v) && v >= 0)) bad.push('числа');
  if (state.shafts.some(s => !hasLift(s) && s.passengers.length)) bad.push('люди в порожній шахті');
  if (state.shafts.some(s => s.y < 1 || s.y > NUM_FLOORS)) bad.push('ліфт поза будинком');
  if (hasShop() && state.shafts.some(s => hasLift(s) && getShaftWeight(s) > BRAND_MAP[s.brandId].weightCap)) bad.push('кабіна понад міру'); // у хардкорі ліфт міняють на менший разом із людьми
  const open = ['shopModal', 'pauseOverlay', 'eveningModal', 'cardsModal', 'tutorialOverlay'].some(id => !document.getElementById(id).classList.contains('hidden'));
  if (!state.isDemo && state.running && state.paused !== open) bad.push(open ? 'гра йде під вікном' : 'пауза без вікна');
  return bad;"""


class Server(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a): super().__init__(*a, directory=str(ROOT))
    def log_message(self, *a): pass
    def do_GET(self):
        path = self.path.split('?')[0]
        if path == '/frame': body = f'<body style="margin:0"><iframe src="/index.html" allow="autoplay" style="border:0;width:{W}px;height:{H}px"></iframe>'.encode()
        elif path == '/index.html': body = (ROOT / 'index.html').read_bytes().replace(b'<head>', b'<head>' + CATCH, 1)
        else: return super().do_GET()
        self.send_response(200); self.send_header('Content-Type', 'text/html; charset=utf-8'); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)


class Browser:
    http = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def __init__(self, port):
        self.base = f'http://127.0.0.1:{port}/session'
        self.base += '/' + self.ask('', {'capabilities': {'alwaysMatch': {'webkitgtk:browserOptions': {'binary': str(BINARY), 'args': ['--automation']}}}})['sessionId']
        self.ask('/window/rect', {'width': 447, 'height': 900})

    def ask(self, path, data=None, method=None):
        req = urllib.request.Request(self.base + path, method=method or ('POST' if data is not None else 'GET'),
                                     data=None if data is None else json.dumps(data).encode(), headers={'Content-Type': 'application/json'})
        return json.load(self.http.open(req, timeout=60))['value']

    def open(self, url):
        self.ask('/frame', {'id': None}); self.ask('/url', {'url': url}); self.ask('/frame', {'id': 0})
        self.wait("typeof state !== 'undefined' && state && !document.body.classList.contains('is-loading')")

    def js(self, code): return self.ask('/execute/sync', {'script': code, 'args': []})
    def get(self, expr): return self.js(f'return {expr}')

    def wait(self, expr, seconds=15):
        until = time.time() + seconds
        while time.time() < until:
            if self.get(expr): return True
            time.sleep(0.1)
        return False

    def tap(self, x, y):
        self.ask('/actions', {'actions': [{'type': 'pointer', 'id': 'finger', 'actions': [
            {'type': 'pointerMove', 'duration': 0, 'x': int(x), 'y': int(y)}, {'type': 'pointerDown', 'button': 0}, {'type': 'pause', 'duration': 30}, {'type': 'pointerUp', 'button': 0}]}]})

    def type(self, text):
        """Друкує там, де стоїть курсор. \ue007 - «Готово» на клавіатурі."""
        self.ask('/actions', {'actions': [{'type': 'key', 'id': 'keys', 'actions': [{'type': t, 'value': c} for c in text for t in ('keyDown', 'keyUp')]}]})
        time.sleep(0.4)

    def click(self, sel):
        """Дотик як у гравця. Щойно відкриті вікна дотиків не чують, тому спершу чекаємо."""
        time.sleep(0.8)
        self.tap(*self.js(f'const r = document.querySelector({json.dumps(sel)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]'))
        time.sleep(0.4)


def play(b, check, shot, url):
    b.open(url); check('Гра відкривається', b.get('state.isDemo')); shot('nickname')
    b.click('#btnTrailer'); check('Трейлер грає', b.wait('trailerVideo.currentTime > 1')); shot('trailer'); b.click('#btnCloseTrailer'); check('Трейлер закрито', b.get('!isTrailerOpen() && trailerVideo.paused'))
    b.click('#btnNickGo'); check('Без нікнейма двері зачинено, курсор на табло', b.get("startModal.classList.contains('no-nick') && document.activeElement === nickAskInput"))
    b.type('Оля'); shot('nickname-typed'); b.type('\ue007'); check('Нікнейм відчиняє двері до меню', b.get("!startModal.classList.contains('no-nick') && playerNickname === 'Оля'")); shot('menu')
    b.click('#btnStartShift'); check('«Спринт» пояснює режим', b.get("shownMode === 'shift'"))
    b.click('#btnModeGo'); check('Гра починається', b.get("state.mode === 'shift' && !state.isDemo"))
    check('Звук увімкнувся від дотику', b.wait("sfx.ctx && sfx.ctx.state === 'running'"))
    for _ in range(60):  # тиснемо туди, куди показує урок
        if not b.get('Boolean(coach.lesson)'): break
        spot = b.get('coach.target && [getShaftX(coach.target.shaftIdx) + getShaftW(coach.target.shaftIdx) / 2, floorToY(coach.target.floor) + canvas.getBoundingClientRect().top]')
        if spot: b.tap(*spot)
        time.sleep(0.4)
    check('Урок пройдено дотиками', b.get('state.delivered > 0 && !coach.lesson')); shot('game')
    b.js('state.coins = 500; updateHUD(true)')
    b.tap(b.get('getShaftX(1)') + 10, 300); check('Шахту відкрито дотиком', b.wait('!state.shafts[1].locked && !shaftSlide'))
    b.click('[data-buy-next="1"]'); check('Ліфт куплено кнопкою під шахтою', b.get("state.shafts[1].brandId === 'sovlift'"))
    b.click('#btnShop'); shot('shop'); b.click('#btnCloseShop'); b.click('#btnPause'); shot('pause'); b.click('#btnResume')
    check('Після магазину й паузи гра йде', not b.get('state.paused'))
    b.js('state.timeElapsed = SHIFT_DURATION - 1'); check('Звіт із картинкою', b.wait('state.gameOver && Boolean(lastEndSummary.picture)')); time.sleep(0.5); shot('report')
    b.click('#btnEndMenu'); b.click('#btnStartCareer'); b.click('#btnModeGo')
    b.js('state.timeElapsed = CAREER_DAY_DURATION - 0.5'); check("День кар'єри закінчується вечором", b.wait('Boolean(state.cardOffer) && isEveningOpen()')); time.sleep(0.8); shot('evening')
    b.click('#btnNextDay'); check('Після вечора - картки', b.get("!document.getElementById('cardsModal').classList.contains('hidden')")); time.sleep(0.8); shot('cards')
    b.click('[data-day-card]:not([disabled])'); check('Картку вибрано', b.get('Boolean(state.card) && !state.paused'))
    b.open(url); b.click('#btnStartCareer'); shot('career'); b.click('#btnModeGo'); check("Кар'єра продовжується після перезавантаження", b.get('state.day === 2 && Boolean(state.cardOffer)'))
    b.click('#btnMenuFromCards'); b.click('#btnStartCareer'); b.click('#btnStartAlbum'); shot('album'); b.click('#btnCloseAlbum'); b.click('#btnModeClose')
    b.click('#btnStartShift'); b.click('#modeKinds [data-kind=hardcore]'); shot('mode-hardcore'); b.click('#btnModeGo')
    check('Хардкор починається з найкращих ліфтів', b.get("state.mode === 'hardcore' && state.shafts.map(s => s.brandId).join() === HARDCORE.lifts.join()"))
    b.js('state.mischiefPlan = MISCHIEFS; state.timeElapsed = 225; state.shafts.forEach((s, i) => dispatchShaftToFloor(i, 8))'); check('Усі капості діють разом', b.wait('state.mischiefs.length === MISCHIEFS.length && state.catJumps > 0')); shot('hardcore')
    b.js("state.shafts.forEach(s => { s.brandId = 'sovlift'; }); state.waitingByFloor.forEach(q => q.forEach(p => { p.patience = 0.01; }))")
    check('Остання скарга закінчує хардкор', b.wait('state.gameOver && Boolean(lastEndSummary.picture)')); time.sleep(1.5); shot('hardcore-report'); b.click('#btnEndMenu')


def poke(b, check, seconds):
    rnd, found, until, n = random.Random(7), set(), time.time() + seconds, 0
    while time.time() < until:
        n, what = n + 1, rnd.random()
        if what < 0.75: b.tap(rnd.randint(1, W - 2), rnd.randint(1, H - 2))
        elif what < 0.92: b.js('if (!state.isDemo) for (let i = 0; i < 360; i++) updateGame(1 / 60)')
        else: b.js('if (!state.isDemo) state.coins += 300')
        found.update(b.js(WRONG))
    check(f'Випадкові дотики нічого не ламають ({n} дій)', not found, ', '.join(found))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--shots'); ap.add_argument('--seconds', type=int, default=30); args = ap.parse_args()
    if not BINARY.exists(): sys.exit('Немає WebKit: apt-get update && apt-get install -y webkit2gtk-driver xvfb gstreamer1.0-libav')
    rows = []
    def check(name, ok, info=''): rows.append(bool(ok)); print(('✓ ' if ok else '✗ ') + name + (f'  [{info}]' if info and not ok else ''), flush=True)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Server); threading.Thread(target=srv.serve_forever, daemon=True).start()
    display, port = f':{90 + os.getpid() % 900}', 20000 + os.getpid() % 20000
    env = {**os.environ, 'DISPLAY': display, 'WEBKIT_DISABLE_COMPOSITING_MODE': '1', 'WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS': '1'}
    quiet = {'stdout': subprocess.DEVNULL, 'stderr': subprocess.DEVNULL}
    screen = subprocess.Popen(['Xvfb', display, '-screen', '0', '1000x1000x24'], **quiet); time.sleep(1)
    driver = subprocess.Popen(['WebKitWebDriver', f'--port={port}'], env=env, **quiet); time.sleep(1)
    try:
        b = Browser(port)
        def shot(name):
            if args.shots: Path(args.shots).mkdir(parents=True, exist_ok=True); (Path(args.shots) / f'webkit-{name}.png').write_bytes(base64.b64decode(b.ask('/screenshot')))
        play(b, check, shot, f'http://127.0.0.1:{srv.server_address[1]}/frame')
        poke(b, check, args.seconds)
        errs = b.get('__errs'); check('Без помилок у Safari', not errs, '; '.join(errs[:3]))
        b.ask('', method='DELETE')
    finally: driver.terminate(); screen.terminate()
    print(f'\nПройдено {sum(rows)} з {len(rows)}'); return 0 if all(rows) else 1


if __name__ == '__main__': sys.exit(main())
