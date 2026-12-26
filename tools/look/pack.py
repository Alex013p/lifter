"""Збирає прораховані картинки у файли гри: img/look/*.webp"""
from PIL import Image, ImageChops, ImageFilter, ImageEnhance
import os, glob, sys
from paths import WORK, ROOT_DIR
S=WORK+'out/'; O=ROOT_DIR+'img/look/'; os.makedirs(O,exist_ok=True)
os.makedirs(O+'ny',exist_ok=True)  # новорічні картинки: newyear.py
def halo(im,r):
    """М'яке сяйво навколо лампочок гірлянди"""
    bright=im.point(lambda v:max(0,v-110)*2); return ImageChops.screen(im,bright.filter(ImageFilter.GaussianBlur(r)))
K=['sig','watch','mad1']+[f'walk{i}' for i in range(6)]
PEOPLE='manager grandma student courier fashionista builder vip osbbhead sofa dogwalker plumber robe schoolgirl runner gardener doctor coder dad ficus mushroomer bassist fisher bride cook cat astronaut santa flamingo knight newcomer inspector dispatcher blogger architect opera liftman'.split()
# Чого не прораховано, те лишається у грі таким, як було
for a in PEOPLE:
    if not os.path.exists(f'{S}people/{a}-sig-m.png'): continue
    cw,ch=88,132  # 1.32 x 2.0 м
    for l in 'ms':
        at=Image.new('RGBA',(cw*9,ch))
        for i,k in enumerate(K): at.paste(Image.open(f'{S}people/{a}-{k}-{l}.png').resize((cw,ch),Image.LANCZOS),(i*cw,0))
        if l=='m': at=Image.merge('RGBA',[*ImageEnhance.Contrast(at.convert('RGB').point(lambda v:min(255,int(255*(v/255)**.9*1.05)))).enhance(1.04).split(),at.getchannel('A')]); at=at.filter(ImageFilter.UnsharpMask(.8,45,1))
        at.save(f'{O}{a}-{"body" if l=="m" else "rim"}.webp',quality=86 if l=='m' else 70,alpha_quality=100 if l=='m' else 65,method=6)
for a in PEOPLE:
    if not os.path.exists(f'{S}faces/{a}-calm.png'): continue
    at=Image.new('RGBA',(96*3,100))  # портрети для черги: спокійний, нервує, злий
    for i,k in enumerate(('calm','worry','angry')): at.paste(Image.open(f'{S}faces/{a}-{k}.png').resize((96,100),Image.LANCZOS),(i*96,0))
    at=Image.merge('RGBA',[*ImageEnhance.Contrast(at.convert('RGB').point(lambda v:min(255,int(255*(v/255)**.85*1.06)))).enhance(1.08).split(),at.getchannel('A')]).filter(ImageFilter.UnsharpMask(1,60,1))
    at.save(f'{O}{a}-face.webp',quality=86,method=6)
ACTS='idle look phone1 phone2 yawn1 yawn2 joy1 joy2 watch angry1 angry2'.split()
for a in PEOPLE:
    if not os.path.exists(f'{S}cabin/{a}-idle.png'): continue
    at=Image.new('RGBA',(104*len(ACTS),104))  # у кабіні: 1.04 x 1.04 м, очі на висоті 0.74 м від низу кадру
    for i,k in enumerate(ACTS): at.paste(Image.open(f'{S}cabin/{a}-{k}.png').resize((104,104),Image.LANCZOS),(i*104,0))
    at=Image.merge('RGBA',[*ImageEnhance.Contrast(at.convert('RGB').point(lambda v:min(255,int(255*(v/255)**.85*1.06)))).enhance(1.06).split(),at.getchannel('A')]).filter(ImageFilter.UnsharpMask(.8,55,1))
    at.save(f'{O}{a}-cab.webp',quality=82,method=6)
for a in PEOPLE:
    p=f'{S}album/{a}.png'
    if not os.path.exists(p): continue
    im=Image.open(p); im=im.resize((round(im.width*.6),round(im.height*.6)),Image.LANCZOS)
    Image.merge('RGBA',[*ImageEnhance.Contrast(im.convert('RGB').point(lambda v:min(255,int(255*(v/255)**.9*1.05)))).enhance(1.04).split(),im.getchannel('A')]).save(f'{O}{a}-photo.webp',quality=80,method=6)
for a in('courier','builder'): # кнопки меню: ті самі світлини, вирізані до пояса
    if not os.path.exists(f'{S}album/{a}.png'): continue
    im=Image.open(f'{S}album/{a}.png'); x0,y0,x1,_=im.getbbox(); im=im.crop((x0,y0,x1,y0+285)); im=im.crop((im.getbbox()[0],0,im.getbbox()[2],285)); im=im.resize((round(im.width*270/285),270),Image.LANCZOS)
    Image.merge('RGBA',[*ImageEnhance.Contrast(im.convert('RGB').point(lambda v:min(255,int(255*(v/255)**.9*1.05)))).enhance(1.04).split(),im.getchannel('A')]).save(f'{O}{a}-menu.webp',quality=82,method=6)
for f,(src,dst) in((f,d) for f in range(1,9) for d in(('rooms',''),('newyear','ny/'))):
    for l in('amb','lamp','side','low','high','gl0','gl1'):
        p=f'{S}{src}/{f}-{l}.png'
        if not os.path.exists(p): continue
        im=Image.open(p).convert('RGB')
        if l=='amb': im=ImageEnhance.Color(im.point(lambda v:min(255,int(255*(v/255)**.86*1.04)))).enhance(1.12)
        if l!='amb': im=im.resize((im.width*3//4,im.height*3//4),Image.LANCZOS)
        if l[:2]=='gl': im=halo(im,2.2)
        im.save(f'{O}{dst}floor{f}-{l}.webp',quality=80 if l=='amb' else 62,method=6)
for b in 'sovlift huinyan otis schindler kone'.split():
    if not os.path.exists(f'{S}lifts/{b}-door.png'): continue
    for i in range(3):
        if not os.path.exists(f'{S}lifts/{b}-in{i}.png'): continue
        Image.open(f'{S}lifts/{b}-in{i}.png').convert('RGB').save(f'{O}{b}-in{i}.webp',quality=80,method=6)
        Image.open(f'{S}lifts/{b}-fr{i}.png').save(f'{O}{b}-frame{i}.webp',quality=82,method=6)
    Image.open(f'{S}lifts/{b}-door.png').save(f'{O}{b}-door.webp',quality=84,method=6)
for n in('shaft','basement','pit'):
    if not os.path.exists(f'{S}lifts/{n}.png'): continue
    im=Image.open(f'{S}lifts/{n}.png').convert('RGB')
    if n=='pit': im=im.point(lambda v:min(255,int(255*(v/255)**.72*1.12)))
    im.save(f'{O}{n}.webp',quality=76,method=6)
if os.path.exists(f'{S}lifts/ny-basement.png'): Image.open(f'{S}lifts/ny-basement.png').convert('RGB').save(f'{O}ny/basement.webp',quality=76,method=6)
if os.path.exists(f'{S}newyear/roof-amb.png'):
    im=Image.open(f'{S}newyear/roof-amb.png').resize((120,180),Image.LANCZOS)
    Image.merge('RGBA',[*im.convert('RGB').point(lambda v:min(255,int(255*(v/255)**.8*1.1))).split(),im.getchannel('A')]).save(f'{O}ny/roof.webp',quality=82,method=6)
    for l in('gl0','gl1'):
        im=Image.open(f'{S}newyear/roof-{l}.png').resize((120,180),Image.LANCZOS); bg=Image.new('RGB',im.size); bg.paste(im,(0,0),im); halo(bg,3).save(f'{O}ny/roof-{l}.webp',quality=66,method=6)
if os.path.exists(f'{S}report-lift.png'): Image.open(f'{S}report-lift.png').convert('RGB').crop((0,0,1080,690)).save(f'{O}report-lift.webp',quality=78,method=6)
fs=glob.glob(O+'**/*.webp',recursive=True); print(len(fs),sum(map(os.path.getsize,fs))//1024,'KB')
