# Звідки картинки в img/look

Під'їзд, кабіни й пасажирів описано кодом і прораховано в Blender. Гра цих скриптів не використовує, їй потрібні лише готові файли `img/look/*.webp`.

| Файл | Що робить |
|---|---|
| `human.py` | Людина з відкритої моделі: статура, поза |
| `poses.py` | Чим люди різняться: статура (`belly`, `chubby`, `skinny`, `strong`, `bust`, `tall`), власна поза, злість, хода й вираз обличчя кожного - таблиця `WHO`. Рука сама дотягується до точки на тілі (`reach`), тож поза пасує й худому, і товстому |
| `props.py` | Речі й дрібний одяг нових мешканців: капелюхи, борода, відро, фікус, футляр. Кожен називає свої в полі `props` таблиці `A` |
| `people.py` | Одяг, зачіски й речі пасажирів і рідкісних сусідів: таблиця `A` |
| `figures.py` | Кадри пасажирів: у власній позі, годинник, злий, шість кроків. Окремо світло справа |
| `faces.py` | Портрети для черги: голова й плечі, три настрої (спокійний, нервує, злий) |
| `cabin.py` | Люди в кабіні по пояс: 11 кадрів, від позіхання до радості. Пози й вирази - таблиця `ACTS` |
| `rooms.py` | Коридори восьми поверхів: рівне світло й окремі шари лампи, ліфта, низького та високого сонця |
| `lifts.py` | Кабіни, рами й двері п'яти ліфтів, шахта, підвал, приямок |
| `newyear.py` | Новорічні прикраси: ті самі коридори й підвал з ялинкою, вінками й гірляндами, ялинка на даху |
| `album.py` | Світлини для альбому мешканців |
| `report.py` | Під'їзд із прочиненою кабіною для картинки «Протокол зміни» |
| `*-menu.webp` | Кур'єр і будівельник для кнопок меню: їхні світлини з альбому, вирізані до пояса (`pack.py`) |
| `pack.py` | Зменшує все й складає в `img/look` |

## Як перерахувати

```bash
python3 -m venv .cache/look/env && .cache/look/env/bin/pip install bpy pillow
pip download anny==0.6.2 --no-deps -d .cache/look && unzip -q .cache/look/anny-*.whl -d .cache/look
cd tools/look
P=../../.cache/look/env/bin/python
$P figures.py manager,grandma,student,courier,fashionista,builder,vip   # близько 2 хвилин
$P faces.py manager,grandma,student,courier,fashionista,builder,vip,osbbhead,sofa,dogwalker,plumber,robe  # близько 2 хвилин
$P cabin.py manager,grandma,student,courier,fashionista,builder,vip,osbbhead,sofa,dogwalker,plumber,robe  # близько 4 хвилин
$P figures.py osbbhead,sofa,dogwalker,plumber,robe                       # рідкісні сусіди
$P album.py manager,grandma,student,courier,fashionista,builder,vip,osbbhead,sofa,dogwalker,plumber,robe
$P rooms.py 1,2,3,4,5,6,7,8 amb,lamp,side,low,high 24                    # близько 4 хвилин
$P lifts.py sovlift,huinyan,otis,schindler,kone,shaft,base              # близько хвилини
$P newyear.py 1,2,3,4,5,6,7,8,base,roof amb,lamp,side,low,high,gl0,gl1 24  # близько 8 хвилин, потрібно після зміни rooms.py
$P report.py                                                            # близько хвилини
$P pack.py
```

Можна рахувати лише те, що змінилося: `$P figures.py vip sig,mad1`. `pack.py` бере лише те, що прораховано, решту картинок не чіпає.

Модель людини - MakeHuman / MPFB2, ліцензія CC0: її можна вільно використовувати й змінювати. Решту сцени зроблено для цієї гри.
