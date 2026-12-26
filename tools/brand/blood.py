#!/usr/bin/env python3
"""«Кров» для вікна хардкору: малює патьоки, ляпку й котячі сліди та вписує їх у css/panel.css.

Запуск: python3 tools/brand/blood.py
Картинки лежать просто в стилях, тому з'являються відразу, без завантаження. Руками їх не правити:
зміни числа тут і запусти ще раз. Як вони рухаються, описано поруч у css/panel.css.
"""
import math
import random
import re
from pathlib import Path

CSS = Path(__file__).resolve().parents[2] / 'css/panel.css'
RED, DARK, SHINE = '#c4182b', '#8e0f1e', '#e5475a'

# Патьоки згори: центр, півширина, де закінчується. Картинка ширша за телефон, видно її середину
TOP = [(20, 9, 66), (52, 6, 42), (84, 10, 62), (117, 6, 50), (147, 9, 70), (178, 6, 40), (206, 9, 62), (238, 7, 46), (270, 11, 60), (301, 6, 42), (330, 9, 63),
       (359, 6, 38), (389, 10, 58), (420, 6, 44), (448, 9, 80), (477, 6, 44), (505, 10, 88), (536, 6, 46), (564, 9, 70), (595, 6, 40), (623, 7, 56)]
BEHIND_TITLE = range(40, 280)  # тут назва вікна й рекорд: білий блік читався б як літера, тому він червоний
TAB = [(9, 5, 15), (28, 5, 24), (47, 4, 12), (66, 4.5, 14), (86, 4, 11), (105, 4.5, 14), (124, 4, 11), (143, 5.5, 25), (163, 4.5, 16)]  # посередині короткі, щоб не закрити слово
STEPS = [(14, 27, 80), (42, 13, 96), (70, 27, 82), (98, 13, 98)]  # сліди: де й куди повернуто


def nums(*values):
    """Числа для SVG: один знак після крапки, без зайвих нулів."""
    return ' '.join(f'{round(v, 1) + 0:g}' for v in values)


def drip(r, end, top):
    """Патьок униз від висоти top. Довгий має на кінці краплю, ширшу за нього самого."""
    if end - top < r * 4.4:
        return f'V{nums(end - r)}a{nums(r, r)} 0 0 0 {nums(2 * r, 0)}'
    b = r * 0.3
    return (f'V{nums(end - r * 4.4)}c0 {nums(r * 1.4, -b, r * 1.5, -b, r * 3.1)}a{nums(r + b, r + b)} 0 0 0 {nums(2 * (r + b), 0)}'
            f'c0 {nums(-r * 1.6, -b, -r * 1.7, -b, -r * 3.1)}')


def curtain(drips, width, base):
    """Смуга з патьоками. Між ними дуги, а крайня дуга спільна, тому смугу можна повторювати поруч."""
    start, stop = drips[0][0] - drips[0][1], drips[-1][0] + drips[-1][1]
    edge = (start + width - stop) / 2
    path, x, half = f'M0 0V{nums(base)}A{nums(edge, edge)} 0 0 1 {nums(start, base + edge)}', start, edge
    for cx, r, end in drips:
        if cx - r > x:
            half = (cx - r - x) / 2
            path += f'V{nums(base + half)}a{nums(half, half)} 0 0 1 {nums(2 * half, 0)}'
        path += drip(r, end, base + half)
        x = cx + r
    return path + f'V{nums(base + edge)}A{nums(edge, edge)} 0 0 1 {nums(width, base)}V0z'


def shine(drips, color='#fff', opacity=.55):
    lines = ''.join(f"<path d='M{nums(cx - r * .55, end - r * 2.3)}V{nums(end - r * .9)}' stroke-width='{nums(max(1.6, r * .32))}'/>" for cx, r, end in drips)
    return f"<g fill='none' stroke='{color}' stroke-linecap='round' opacity='{opacity}'>{lines}</g>"


def splat(cx, cy, r, seed):
    """Ляпка: нерівна калюжка, довгі бризки з краплею на кінці й окремі краплі поруч."""
    rnd, points = random.Random(seed), []
    angle = rnd.uniform(0, 1)
    end, since = angle + 2 * math.pi - .25, 9
    while angle < end:
        if since >= 1 and rnd.random() < .62:
            far, w = r * rnd.uniform(1.5, 2.15), r * rnd.uniform(.1, .17)
            ray = ((r * 1.08, 1.25), (far * .82, .62), (far * .95, 1.1), (far * 1.04, 0), (far * .95, -1.1), (far * .82, -.62), (r * 1.08, -1.25))
            points += [(angle - w * side / dist, dist) for dist, side in ray]
            since, angle = 0, angle + .42
        else:
            points.append((angle, r * rnd.uniform(.9, 1.12)))
            since, angle = since + 1, angle + rnd.uniform(.3, .42)
    xy = [(cx + d * math.cos(a), cy + d * math.sin(a)) for a, d in points]
    path = f'M{nums(*xy[0])}'
    for i in range(len(xy)):
        p0, p1, p2, p3 = (xy[(i + k) % len(xy)] for k in (-1, 0, 1, 2))
        path += 'C' + nums(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, *p2)
    drops = ''
    for _ in range(6):
        a, d, q = rnd.uniform(0, 2 * math.pi), r * rnd.uniform(1.6, 2.25), r * rnd.uniform(.07, .17)
        drops += f"<circle cx='{nums(cx + d * math.cos(a))}' cy='{nums(cy + d * math.sin(a))}' r='{nums(q)}'/>"
    return f"<path d='{path}z'/>{drops}"


def edge_drip(r, end):
    return f"<path fill='{DARK}' d='M{nums(7 - r)} 0{drip(r, end, 0)}V0z'/>{shine([(7, r, end)], SHINE, .5)}"


def paws():
    toes = ''.join(f"<ellipse cx='{x}' cy='{y}' rx='2.3' ry='3.3' transform='rotate({turn} {x} {y})'/>" for x, y, turn in ((-7, 0, -24), (-2.7, -4, 0), (2.7, -4, 0), (7, 0, 24)))
    paw = f"<g id='p'><path d='M0 1.2c3 0 6.6 3.4 6.6 6.4 0 2.6-2.4 3-4 2.5-1.6-.5-3.6-.5-5.2 0-1.6.5-4 .1-4-2.5C-6.6 4.6-3 1.2 0 1.2z'/>{toes}</g>"
    return f"<defs>{paw}</defs><g fill='{RED}'>" + ''.join(f"<use href='#p' transform='translate({x} {y}) rotate({turn})'/>" for x, y, turn in STEPS) + '</g>'


def top():
    path = curtain(TOP, 640, 13)
    return (f"<linearGradient id='g' x2='0' y2='1'><stop stop-color='{DARK}'/><stop offset='1' stop-color='{RED}'/></linearGradient>"
            f"<path opacity='.35' transform='translate(2 4)' d='{path}'/><path fill='url(#g)' d='{path}'/>"
            + shine([d for d in TOP if d[0] not in BEHIND_TITLE]) + shine([d for d in TOP if d[0] in BEHIND_TITLE], SHINE, .8))


IMAGES = {
    'top': (640, 100, top()),
    'left': (16, 240, edge_drip(5, 236)),
    'right': (16, 180, edge_drip(4.5, 172)),
    'splat': (200, 200, f"<g fill='{DARK}'>{splat(100, 100, 42, 11)}</g>"),
    # Ця картинка повторюється, тому верхній піксель порожній: інакше під час руху він просвічує смужкою знизу
    'tab': (172, 27, f"<g transform='translate(0 1)'><path fill='{RED}' d='{curtain(TAB, 172, 3)}'/>{shine(TAB, opacity=.6)}</g>"),
    'paws': (112, 40, paws()),
}

if __name__ == '__main__':
    lines = ''
    for name, (w, h, body) in IMAGES.items():
        svg = f"<svg xmlns='http://www.w3.org/2000/svg' width='{w}' height='{h}' viewBox='0 0 {w} {h}'>{body}</svg>"
        lines += f'  --blood-{name}: url("data:image/svg+xml,{svg.replace("#", "%23")}");\n'
    css = CSS.read_text(encoding='utf8')
    new, count = re.subn(r'(?:  --blood-\w+: url\(".*"\);\n)+', lambda _: lines, css)
    assert count == 1, 'У css/panel.css має бути одне місце з --blood-...'
    CSS.write_text(new, encoding='utf8')
    print(f'css/panel.css: {len(lines)} символів у {len(IMAGES)} картинках')
