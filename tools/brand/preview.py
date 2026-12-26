#!/usr/bin/env python3
"""Картинка для посилання в чатах: справжній кадр гри й назва.

Запуск з кореня репозиторію: python3 tools/brand/preview.py
Результат - img/preview.jpg, 1200x630. Потрібні пакети playwright і pillow.
"""
import io

from PIL import Image

from browser import ROOT, open_site

# Звичайний, не святковий день, щоб картинка годилася цілий рік
FIXED_DAY = """const RealDate = Date, shift = RealDate.UTC(2026, 9, 14, 9) - RealDate.now();
  window.Date = class extends RealDate { constructor(...a) { a.length ? super(...a) : super(RealDate.now() + shift); } static now() { return RealDate.now() + shift; } };
  window.requestAnimationFrame = cb => { window.__frame = cb; return 1; };"""

# Справжня зміна, у якій ліфти 40 секунд стоять: набираються черги, а далі розсаджуємо людей по кабінах
SCENE = """() => {
  lsSet(LS_NICK, 'Ліфтер'); lsSet(LS_PLAYED, '1'); lsSet(LS_TUT, '1');
  document.getElementById('nicknameInput').value = 'Ліфтер';
  startGame('shift', { seed: 'LIFT' });
  document.querySelectorAll('#hudPanel, #liftBar').forEach(e => e.style.display = 'none');
  window.dispatchEvent(new Event('resize'));
  state.breakdownRngs = state.breakdownRngs.map(() => () => 1);
  state.shafts.forEach((s, i) => { s.locked = false; s.brandId = ['otis', 'schindler', 'kone'][i]; });
  for (let i = 0; i < 40 * 60; i++) { state.shafts.forEach(s => { s.state = 'idle'; }); updateGame(1 / 60); }
  const crowd = [1, 2, 3, 4].flatMap(f => state.waitingByFloor[f].splice(0));
  const people = ['student', 'manager', 'grandma', 'courier', 'vip', 'builder', 'student'].map((arch, i) => ({ ...crowd[i % crowd.length], arch, isVip: arch === 'vip', id: 900 + i, bobPhase: i * 0.7, toFloor: 8 }));
  state.waitingByFloor.forEach(queue => {
    queue.splice(4);
    queue.forEach((p, i) => { p.patience = p.maxPatience * [0.9, 0.35, 0.7, 0.12][(i + queue.length) % 4]; });
  });
  state.shafts.forEach((s, i) => {
    s.passengers = people.splice(0, 3 - i % 2); s.y = [5.6, 7.7, 4.7][i]; s.state = 'moving'; s.targetFloor = [8, 5, 7][i];
    s.passengers.forEach(p => { p.patience = p.maxPatience * 0.8; });
  });
  selectedShaftIdx = -1;
  state.timeElapsed = 100;
  state.popups = []; state.particles = []; document.getElementById('toastContainer').innerHTML = '';
}"""
FRAME = '() => { for (let i = 0; i < 4; i++) __frame(performance.now()); }'


def main():
    with open_site() as (browser, origin):
        page = browser.new_page(viewport={'width': 420, 'height': 640}, device_scale_factor=2)
        page.add_init_script(FIXED_DAY)
        page.goto(f'{origin}/index.html', wait_until='networkidle')
        page.evaluate(SCENE)
        for _ in range(6):  # картинки пасажирів вантажаться, коли вперше знадобилися
            page.evaluate(FRAME)
            page.wait_for_timeout(700)
        game = page.locator('#gameCanvas').screenshot()
        card = browser.new_page(viewport={'width': 1200, 'height': 630})
        card.route('**/game.png', lambda route: route.fulfill(body=game, content_type='image/png'))
        card.goto(f'{origin}/tools/brand/preview.html', wait_until='networkidle')
        card.evaluate('document.fonts.ready')
        shot = Image.open(io.BytesIO(card.screenshot())).convert('RGB')
    shot.save(ROOT / 'img/preview.jpg', quality=88, progressive=True)


if __name__ == '__main__':
    main()
