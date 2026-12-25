"""Під'їзд увечері для картинки «Протокол зміни»: прочинена порожня кабіна ліворуч, стіна під репліку праворуч.
Мешканця в кабіну ставить гра (js/protocol.js), тому людей тут немає."""
from rooms import *
import os
from lifts import brushed, glow
from paths import WORK

OUT = WORK + 'out/'
os.makedirs(OUT, exist_ok=True)

W, CH, CD = 1.62, 2.3, 1.35  # ширина й висота дверей, глибина кабіни, метри
VIEW_W, VIEW_X, VIEW_Z = 5.0, 1.32, 1.2  # скільки метрів у кадрі завширшки й куди зсунуто його середину
PX_W, PX_H = 1080, 700

def scene():
    reset(); x0, x1 = -W/2, W/2
    paint = plaster('paint', (.13, .27, .28), .38, .06); up = plaster('up', (.60, .57, .50), .85, .05)
    fl = tiles('floor', (.36, .35, .34), (.42, .41, .39), .30, .16, (.2, .2, .2))
    st = brushed('st', (.70, .70, .72), .26); wd = wood('lam', (.56, .34, .17), .38)
    for a, b in ((-4, x0-.07), (x1+.07, 7)):  # стіни: унизу фарба, вище побілка
        box(paint, a, b, 0, .25, 0, 1.5); box(up, a, b, .004, .25, 1.5, 5)
        box(plain('band', (.75, .62, .30), .5), a, b, -.003, .1, 1.49, 1.515)
    box(up, x0-.07, x1+.07, .004, .25, CH-.05, 5); box(fl, -4, 7, -6, 0, -.2, 0)
    for a, b, c, d in ((x0-.09, x0, 0, CH-.05), (x1, x1+.09, 0, CH-.05), (x0-.09, x1+.09, CH-.14, CH-.02)): box(st, a, b, -.03, .26, c, d, .006)
    box(wd, x0-.05, x1+.05, CD, CD+.05, 0, CH); box(wd, x0-.05, x0, .2, CD, 0, CH); box(wd, x1, x1+.05, .2, CD, 0, CH)
    box(plain('lino', (.24, .15, .11), .5), x0, x1, 0, CD, -.05, .004); box(plain('ce', (.80, .74, .62), .7), x0, x1, .2, CD, CH-.1, CH)
    box(st, x0+.02, x1-.02, CD-.06, CD-.03, .92, .96, .01)  # поручень
    box(glow('lp', (1, .84, .56), 7), -.45, .45, .45, .85, CH-.12, CH-.09)
    l = area('l', (0, .65, CH-.14), (0, .65, 0), 64, .9, (1, .80, .52)); l2 = area('l2', (0, .12, CH-.2), (0, .5, 1.0), 20, .8, (1, .82, .56))
    l.visible_glossy = l2.visible_glossy = False
    box(st, x0, x0+.10, .10, .14, 0, CH-.13); box(st, x1-.10, x1, .10, .14, 0, CH-.13)
    box(st, x1+.30, x1+.44, -.012, 0, 1.0, 1.32, .006)  # кнопка виклику
    cyl(glow('bt', (1, .55, .15), 6), (x1+.37, -.018, 1.21), .026, .012, (math.pi/2, 0, 0)); cyl(st, (x1+.37, -.018, 1.09), .026, .012, (math.pi/2, 0, 0))
    f = area('fill', (0, -1.5, 2.0), (0, .4, 1.1), 15, 1.0, (1, .80, .56)); f.visible_glossy = False
    world(.05, (.45, .60, 1)); area('cool', (-3.2, -3.5, 4), (0, 0, 1.2), 46, 2, (.45, .62, 1))

def shoot(samples=64):
    s, co = setup(PX_W, PX_H, 1, samples); s.render.film_transparent = False; s.cycles.max_bounces = 7
    cam, dist, eye = co.data, 6.2, 1.45
    cam.type = 'PERSP'; cam.sensor_fit = 'HORIZONTAL'; cam.sensor_width = 36; cam.lens = 36*dist/VIEW_W
    co.location = (0, -dist, eye); co.rotation_euler = (math.pi/2, 0, 0)
    cam.shift_x = VIEW_X/VIEW_W; cam.shift_y = (VIEW_Z-eye)/VIEW_W
    s.render.filepath = os.path.join(OUT, 'report-lift.png'); bpy.ops.render.render(write_still=True)

scene(); shoot()
