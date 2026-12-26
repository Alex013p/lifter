"""Чим люди різняться: статура, поза, хода, вираз обличчя. Сам одяг і речі - people.py, таблиця A.
Поза - функція від тіла c: рука сягає до точки на ньому, тому та сама поза пасує й худому, і товстому."""
import math, numpy as np
from human import *

U='expression/units/caucasian/'
def both(name,k): return {U+name.replace('*',s):k for s in('left','right')}
def lr(name,k): return {name.replace('*',s):k for s in 'lr'}

# ---------- Статура: цілі моделі поверх віку й ваги ----------
def belly(k): return {'stomach/stomach-pregnant-incr':k,'stomach/stomach-tone-decr':.5*k,'torso/torso-scale-depth-incr':.25*k}
def chubby(k): return {'head/head-fat-incr':.9*k,'neck/neck-double-incr':.9*k,**lr('cheek/*-cheek-volume-incr',.8*k),**lr('arms/*-upperarm-fat-incr',.6*k),**lr('legs/*-upperleg-fat-incr',.7*k),'hip/hip-scale-horiz-incr':.5*k,'torso/torso-scale-horiz-incr':.3*k}
def skinny(k): return {'head/head-fat-decr':.8*k,**lr('cheek/*-cheek-volume-decr',.8*k),**lr('cheek/*-cheek-bones-incr',.4*k),'torso/torso-scale-horiz-decr':.45*k,'torso/torso-scale-depth-decr':.4*k,'hip/hip-scale-horiz-decr':.4*k,**lr('arms/*-upperarm-fat-decr',.6*k),**lr('legs/*-upperleg-fat-decr',.6*k),'neck/neck-scale-horiz-decr':.4*k}
def strong(k): return {'torso/torso-vshape-incr':.9*k,'torso/torso-muscle-pectoral-incr':.8*k,'torso/torso-muscle-dorsi-incr':.8*k,'torso/measure-shoulder-dist-incr':.6*k,**lr('arms/*-upperarm-muscle-incr',k),**lr('arms/*-upperarm-shoulder-muscle-incr',.8*k),**lr('arms/*-lowerarm-muscle-incr',.7*k),'neck/neck-scale-horiz-incr':.6*k,'chin/chin-width-incr':.6*k}
def bust(k,age,weight='max'): return {f'breast/female-{a}-averagemuscle-{weight}weight-maxcup-averagefirmness':x*k for a,x in {'young':{'young':1},'old':{'old':1},'mid':{'young':.55,'old':.45}}[age].items()}
def tall(k): return {'legs/upperlegs-height-incr':.6*k,'legs/lowerlegs-height-incr':.6*k,'torso/torso-scale-vert-incr':.3*k}

# ---------- Тіло, по якому міряємо, куди тягнеться рука ----------
class Body:
    def __init__(s,v0):
        s.h=heads(v0); idx=sorted({i for f in FACES['helper-tights'] for i in f})
        armw=sum(WM[:,ORDER.index(b)] for b in ORDER if b.startswith(('upperarm','lowerarm','wrist','metacarpal','finger','shoulder01','clavicle')))
        s.t=v0[[i for i in idx if armw[i]<.4]]; h=s.h
        s.hip=h['upperleg01.L'][1]; s.waist=s.hip+1.15; s.shy=h['upperarm01.L'][1]; s.shx=h['upperarm01.L'][0]; s.neck=h['neck01'][1]; s.head=h['head'][1]
        b=v0[[i for f in FACES['body'] for i in f]]; s.top=b[:,1].max(); hd=b[b[:,1]>s.head+.7]; s.hw=np.abs(hd[:,0]).max(); s.eye=v0[FACES['helper-l-eye'][0][0]][1]
    def near(s,y,x=None): q=s.t[np.abs(s.t[:,1]-y)<.4]; return q if x is None else q[np.abs(q[:,0]-x)<.45]
    def side(s,y): return s.near(y)[:,0].max()
    def front(s,y,x=0.): return s.near(y,x)[:,2].max()
    def back(s,y): return s.near(y)[:,2].min()

# ---------- Пальці ----------
_H=heads(VS)
def _axes(side): # куди дивляться пальці, долоня й мізинець
    u=lambda q: q/np.linalg.norm(q); f=u(_H['finger3-1.'+side]-_H['wrist.'+side]); m=u(_H['finger5-1.'+side]-_H['finger2-1.'+side])
    n=u(np.cross(m,f)*(1 if side=='L' else -1)); return f,n,u(m-(m@f)*f)
AXES={q:_axes(q) for q in 'LR'}
def fingers(side,kind='rest'):
    f,n,m=AXES[side]; ax=np.cross(f,n); sg=-1 if side=='L' else 1; P={}
    amount={'rest':(22,28,16),'open':(-4,2,2),'fist':(84,100,62),'point':(84,100,62),'grip':(62,78,45),'flat':(8,10,6)}[kind]
    tight=kind in('fist','point','grip')
    for i in(2,3,4,5):
        a=(0,3,2) if kind=='point' and i==2 else amount; d=_H[f'finger{i}-2.{side}']-_H[f'finger{i}-1.{side}']
        side_in=align(d,f+n*(d@n)/np.linalg.norm(d)) if tight else np.eye(3) # у кулаці пальці притиснуті один до одного
        R=rot(ax,a[0]+(4*(i-2) if kind=='rest' else 0))@side_in; P[f'finger{i}-1.{side}']=lambda *_,R=R: R
        for j in(2,3): P[f'finger{i}-{j}.{side}']=[(ax,a[j-1])]
    if tight: # великий палець лягає поверх решти
        R=align(_H['finger1-2.'+side]-_H['finger1-1.'+side],f*.62+n*.75+m*.15); P[f'finger1-1.{side}']=lambda *_: R
        P[f'finger1-2.{side}']=[(np.cross(f,m),48)]; P[f'finger1-3.{side}']=[(np.cross(f,m),30)]
    else: P[f'finger1-1.{side}']=[(Y,sg*{'open':-8,'flat':8}.get(kind,22))]
    return P

# ---------- Руки. s - бік, решта як для лівої ----------
def hang(c,s): sg=1 if s=='L' else -1; return {f'upperarm01.{s}':[(Z,-40*sg)],f'lowerarm01.{s}':[(X,8),(Z,-3*sg)],**fingers(s)}
def on_hip(c,s): y=c.waist+.25; return {**reach(s,('spine05',c.side(y)+.12,y,.42),(1,.15,-.25),(-.45,-.6,.6),(-.75,-.1,-.7)),**fingers(s,'flat')}
def behind(c,s): y=c.hip+.75; return {**reach(s,('spine05',.35,y,c.back(y)-.25),(1,.1,-.5),(-1,-.25,-.1),(0,0,-1)),**fingers(s)}
def pocket(c,s): y=c.hip+.95; return {**reach(s,('spine05',1.05,y,c.front(y,1.05)-.15),(1,-.1,-.35),(-.8,-.4,.1),(0,0,-1)),**fingers(s)}
def clasp(c,s): y=c.waist-.2; return {**reach(s,('spine05',.42 if s=='L' else .30,y+(.12 if s=='L' else 0),c.front(y)+(.62 if s=='L' else .42)),(1,-.2,-.2),(-1,-.55,.1),(0,-.35,-1)),**fingers(s)}
def to_ear(c,s): return {**reach(s,('head',c.hw+.42,c.eye-1.15,.35),(.75,-1,.45),(-.12,1,.05),(-1,-.1,.1)),**fingers(s,'grip')}
def finger_up(c,s): return {**reach(s,('spine01',c.shx+.75,c.shy+.75,1.9),(.7,-1,-.1),(0,1,.05),(-.5,0,1)),**fingers(s,'point')}
def wave(c,s): return {**reach(s,('spine01',c.shx+1.15,c.neck+1.0,.8),(.8,-1,-.1),(.25,1,0),(-.15,0,1)),**fingers(s,'open')}
def scratch(c,s): return {**reach(s,('head',c.hw+.35,c.top-.55,-.55),(1,.35,-.25),(-.75,.35,-.25),(-.45,-.8,.1)),**fingers(s)}
def strap(c,s): y=c.shy-.75; return {**reach(s,('spine01',1.05,y,c.front(y,1.)+.30),(1,-.9,-.1),(-.35,1,.0),(.1,0,-1)),**fingers(s,'fist')}
def run_fwd(c,s): return {**reach(s,('spine01',c.shx-.35,c.shy-1.15,2.25),(.5,-1,-.4),(-.2,.6,.6),(-1,0,0)),**fingers(s,'fist')}
def run_back(c,s): return {**reach(s,('spine05',c.shx+.75,c.waist+.25,-1.0),(.35,.25,-1),(0,-.4,1),(-1,0,0)),**fingers(s,'fist')}
def shoulder_tool(c,s): return {**reach(s,('spine01',c.shx-.35,c.shy-.95,c.front(c.shy-.9,1.)+.75),(.8,-1,-.1),(-.6,.6,-.3),(-.6,-.2,-1)),**fingers(s,'grip')}
def under_arm(c,s): y=c.waist+.1; return {**reach(s,('spine05',c.side(y)+.55,y,.95),(.6,-.1,-1),(-.25,-.45,1),(-1,.1,0)),**fingers(s,'flat')}
def fist_up(c,s): return {**reach(s,('spine01',c.shx+.75,c.head+.55,1.7),(1,-.9,-.1),(-.1,1,.1),(-.5,0,1)),**fingers(s,'fist')}
def fist_mid(c,s): return {**reach(s,('spine01',c.shx+.6,c.head-.45,2.1),(1,-.9,-.1),(-.1,.8,.45),(-.5,0,1)),**fingers(s,'fist')}
def shrug(c,s): return {**reach(s,('spine01',c.shx+1.15,c.shy-.85,1.75),(.35,-1,-.5),(.45,.1,.9),(0,1,.15)),**fingers(s,'open')}
def face_palm(c,s): return {**reach(s,('head',.85,c.eye-1.0,2.15),(.8,-1,.3),(-.35,1,-.25),(-.1,-.15,-1)),**fingers(s,'flat')}
def on_heart(c,s): y=c.shy-1.05; return {**reach(s,('spine01',.75,y,c.front(y,.5)+.30),(1,-.6,.1),(-1,.35,.1),(0,0,-1)),**fingers(s,'flat')}
def hold(c,s): y=c.shy-1.75; return {**reach(s,('spine01',c.shx-.45,y,max(c.front(y),c.front(y,1.))+1.25),(.8,-1,-.4),(-.35,.25,1),(-1,0,-.2)),**fingers(s,'grip')}
def shade_eyes(c,s): return {**reach(s,('head',c.hw+.55,c.eye+.42,1.35),(1,-.5,.2),(-1,.1,.35),(0,-1,.1)),**fingers(s,'flat')}
def on_knee(c,s): h=c.h['lowerleg01.L']; return {**reach(s,('lowerleg01.'+s,h[0]+.30,h[1]+1.15,1.05),(1,.3,-.5),(-.35,-.8,.5),(-.3,-.5,-.8)),**fingers(s)}
def hush(c,s): return {**reach(s,('head',.62,c.eye-2.15,2.05),(.8,-1,.2),(-.28,1,-.12),(-1,-.2,-.4)),**fingers(s,'point')}
def hug_low(c,s): y=c.waist+(.55 if s=='L' else .25); return {**reach(s,('spine05',.35,y,c.front(y)+1.45),(1,-.2,-.2),(-1,.1,.1),(0,.1,-1)),**fingers(s,'flat')}
def hug_pot(c,s): y=c.waist+.75; return {**reach(s,('spine05',1.10,y,c.front(y)+1.55),(1,-.3,-.3),(-.75,0,.65),(-.7,0,-.7)),**fingers(s,'flat')}
def this_big(c,s): return {**reach(s,('spine01',c.shx+1.35,c.shy-1.25,1.9),(.5,-1,-.5),(-.05,.25,1),(-1,0,0)),**fingers(s,'open')}
def posy(c,s): y=c.waist+.75; return {**reach(s,('spine05',.35 if s=='R' else .15,y+(0 if s=='R' else -.12),c.front(y)+(.85 if s=='R' else 1.0)),(1,-.35,-.2),(-.9,.1,.4),(-.2,.1,-1)),**fingers(s,'grip')}
def raise_tool(c,s): return {**reach(s,('spine01',c.shx+.9,c.shy+.35,1.7),(.7,-1,-.1),(-.3,.8,.5),(-1,0,.2)),**fingers(s,'grip')}
def hug_side(c,s): return {**reach(s,('spine01',c.shx+2.2,c.shy-.55,.75),(.4,-1,.3),(-.9,.45,-.1),(-.1,0,-1)),**fingers(s,'flat')}
def thumb_up(c,s): return {**reach(s,('spine01',c.shx+.75,c.shy-.85,2.9),(.5,-1,-.3),(-.55,.1,.9),(-.8,0,-.5)),**{**fingers(s,'fist'),**{b:m for b,m in fingers(s,'open').items() if b.startswith('finger1')}}}
def salute(c,s): return {**reach(s,('head',c.hw+1.60,c.eye-.10,.75),(1,-.35,0),(-.62,.74,-.05),(-.35,-.35,.85)),**fingers(s,'flat')}
def hold_visor(c,s): return {**reach(s,('head',c.hw+.75,c.eye+1.05,1.75),(1,-.3,.1),(-.8,.35,.3),(-.2,-.4,-.9)),**fingers(s,'flat')}
def on_cheek(c,s): return {**reach(s,('head',c.hw+.20,c.eye-1.45,1.15),(.8,-1,.2),(-.05,1,-.10),(-1,0,-.1)),**fingers(s,'flat')}
def sing_out(c,s): return {**reach(s,('spine01',c.shx+3.2,c.shy+.55,1.9),(.2,-1,-.2),(.85,.45,.35),(0,.9,.5)),**fingers(s,'open')}
def dance_up(c,s): return {**reach(s,('head',c.hw+1.5,c.eye+1.5,.6),(1,-.2,0),(-.35,1,.1),(-.4,.1,1)),**fingers(s,'open')}
def hold_front(c,s): y=c.shy-2.0; return {**reach(s,('spine01',c.shx+.30,y,c.front(y)+2.0),(.8,-1,-.2),(-.25,.5,1),(-1,.1,-.2)),**fingers(s,'grip')}
def far_stick(c,s): return {**reach(s,('spine01',c.shx+1.5,c.shy-.1,3.0),(.4,-1,0),(-.1,.4,1),(-1,0,0)),**fingers(s,'grip')}
def peace(c,s): return {**reach(s,('head',c.hw+1.75,c.eye-.9,.9),(.7,-1,0),(-.1,1,.12),(0,-.1,1)),**{**fingers(s,'fist'),**{b:m for b,m in fingers(s,'flat').items() if b.startswith(('finger2','finger3'))}}}
def under_boxes(c,s): y=c.waist-.15; return {**reach(s,('spine05',1.25,y,c.front(y)+1.8),(1,-.2,-.5),(-.35,0,.9),(-.1,1,0)),**fingers(s,'flat')}
def point_pen(c,s): return {**reach(s,('spine01',c.shx-.35,c.shy-1.15,2.7),(1,-.6,-.1),(-.9,-.1,.5),(-.2,-.8,-.6)),**fingers(s,'grip')}
def crossed(c):
    y=c.waist+1.0; f=max(c.front(q,x) for q in(y,y+.5) for x in(0,.6)); up=lambda s,d,o: reach(s,('spine03',-.75,y+d,f+o),(1,-.55,.15),(-1,.25,-.35),(0,-.1,-1))
    return {**up('L',.45,.62),**up('R',.05,.38),**fingers('L','flat'),**fingers('R','flat')}
def watch_arm(c,s): y=c.shy-1.15; return {**reach(s,('spine01',-.15,y,max(c.front(y),c.front(y,.6))+1.0),(1,-.45,.1),(-1,.1,.05),(0,-.8,-.7)),**fingers(s)}

# ---------- Ноги й спина ----------
def legs(l,r,kl=0,kr=0,fl=0,fr=0): return {'upperleg01.L':l,'upperleg01.R':r,'lowerleg01.L':[(X,kl)],'lowerleg01.R':[(X,kr)],'foot.L':[(X,-kl*.3+fl)],'foot.R':[(X,-kr*.3+fr)]}
EASY=legs([(Z,-4),(X,-7)],[(Z,8)],9)                       # вага на одній нозі
WIDE=legs([(Z,7),(Y,14)],[(Z,-7),(Y,-14)])                  # ноги широко, носки нарізно
SHUT=legs([(Z,-9)],[(Z,9)])                                 # ноги разом
def bent(z=0,x=0,head=0): return {'spine05':[(X,x*.3),(Z,z*.4)],'spine03':[(X,x*.4),(Z,z*.6)],'spine01':[(X,x*.45)],'neck01':[(X,-x*.25)],'head':[(X,head)]}

# ---------- Вирази ----------
GRIN={U+'mouth-corner-puller':1.1,U+'mouth-part-later':1.0,U+'mouth-upward-retraction':.45,**both('eye-*-slit',.25)}
SMILE={U+'mouth-corner-puller':.85,U+'mouth-part-later':.25}

# ---------- Кожен мешканець. Поза, поки спокійний; що робить, коли злий ----------
# pose, mad - функції від тіла; calm - (вираз, брови); tilt - нахил голови на портреті; gait - хода
WHO={
 'grandma':dict(pose=lambda c:{**SHUT,**bent(0,20,-2),**clasp(c,'L'),**clasp(c,'R'),'head':[(X,-6),(Y,14),(Z,-5)]},
   mad=lambda c,up:{**SHUT,**bent(0,14,-4),**hang(c,'R'),**(fist_up if up else fist_mid)(c,'L')},
   calm=({**both('eye-*-slit',.9),U+'eyebrows-left-up':1,U+'eyebrows-right-down':.6,U+'mouth-corner-puller':.4,U+'mouth-compression':.5},.1),tilt=[(Y,10),(X,4),(Z,-5)],gait=dict(step=.55,lean=17,arm=.35,width=4)),
 'courier':dict(pose=lambda c:{**legs([(Z,-6),(X,-34)],[(Z,6),(X,16)],38,26,0,22),**bent(0,15,-9),**run_fwd(c,'L'),**run_back(c,'R')},
   mad=lambda c,up:{**WIDE,**bent(0,5),**(shrug(c,'L')|shrug(c,'R') if up else hang(c,'L')|shrug(c,'R'))},
   calm=({U+'mouth-open':.55,U+'mouth-corner-puller':.7,**both('eyebrows-*-up',.8),**both('eye-*-opened-up',.4)},-.3),tilt=[(Y,-6),(X,-5)],gait=dict(step=1.3,lean=13,arm=1.35,width=0)),
 'manager':dict(pose=lambda c:{**EASY,**bent(3,13,4),**to_ear(c,'L'),**hang(c,'R'),'head':[(X,8),(Z,-12)]},ear=1,
   mad=lambda c,up:{**EASY,**bent(0,4),**hang(c,'R'),**(shrug if up else hang)(c,'L')},
   calm=({**both('eye-*-slit',.7),U+'eyebrows-left-up':.7,U+'mouth-corner-puller':.45,U+'mouth-retraction':.5},.25),tilt=[(X,7),(Z,-7)],gait=dict(step=.9,lean=9,arm=.7,width=0)),
 'student':dict(pose=lambda c:{**legs([(Z,-9),(X,-5)],[(Z,5)],12),**bent(-4,19,6),**pocket(c,'L'),**pocket(c,'R'),'head':[(X,12),(Z,13)]},nohands=1,
   mad=lambda c,up:{**EASY,**bent(0,12,4),**hang(c,'R'),**face_palm(c,'L'),'head':[(X,10 if up else 4),(Z,-4)]},
   calm=({**both('eye-*-closure',.62),U+'mouth-open':.18,U+'mouth-corner-puller':.45,**both('eyebrows-*-up',.3)},.15),tilt=[(X,9),(Z,12)],gait=dict(step=.8,lean=15,arm=0,width=0,pocket=1)),
 'fashionista':dict(pose=lambda c:{'root':[(Z,5)],**legs([(Z,-17),(X,-13)],[(Z,-2)],14),'spine05':[(Z,-6)],'spine03':[(Z,-6)],'spine01':[(X,-5)],**on_hip(c,'R'),**hang(c,'L'),'head':[(X,-9),(Z,8),(Y,10)]},hand='L',
   mad=lambda c,up:{'root':[(Z,4)],**legs([(Z,-14),(X,-8)],[(Z,-2)],9),'spine03':[(Z,-6)],**on_hip(c,'R'),**(finger_up if up else on_hip)(c,'L')},
   calm=({U+'mouth-pursing':.9,U+'mouth-protusion':.7,**both('eye-*-slit',.7),U+'eyebrows-left-up':1,U+'eyebrows-right-up':.5},-.2),tilt=[(X,-7),(Z,8),(Y,6)],gait=dict(step=.95,lean=-3,arm=.8,width=-6,sway=7)),
 'builder':dict(pose=lambda c:{**WIDE,**bent(0,-5,3),**on_hip(c,'L'),**on_hip(c,'R')},floor=1,
   mad=lambda c,up:{**WIDE,**bent(0,2),**crossed(c)},
   calm=({**GRIN,U+'mouth-corner-puller':1.4,**both('eyebrows-*-up',.5)},-.1),tilt=[(X,-5),(Z,4)],gait=dict(step=.85,lean=-4,arm=.8,width=9,sway=7)),
 'vip':dict(pose=lambda c:{**legs([(Z,-1),(Y,6)],[(Z,1),(Y,-6)]),**bent(0,-5,3),**behind(c,'L'),**behind(c,'R'),'head':[(X,-3)]},
   mad=lambda c,up:{**WIDE,**bent(0,-2),**crossed(c)},
   calm=({U+'mouth-compression':.5,U+'mouth-retraction':-.2},0),tilt=[(X,-5)],gait=dict(step=1.0,lean=-4,arm=.45,width=0)),
 'osbbhead':dict(pose=lambda c:{**EASY,**bent(0,-5,3),**under_arm(c,'R'),**finger_up(c,'L'),'head':[(X,-3),(Z,-6),(Y,8)]},lay='arm',
   mad=lambda c,up:{**WIDE,**bent(0,4),**hang(c,'R'),**(finger_up if up else on_hip)(c,'L')},
   calm=({**both('eyebrows-*-up',1),U+'mouth-corner-puller':.5,U+'mouth-pursing':.35,U+'mouth-compression':.3},.3),tilt=[(X,-3),(Z,-6),(Y,5)],gait=dict(step=.9,lean=-4,arm=.9,width=-2,sway=5)),
 'sofa':dict(pose=lambda c:{**legs([(Z,5),(X,-20)],[(Z,-5),(X,-14)],32,24),**bent(0,20,-4),**strap(c,'L'),**strap(c,'R')},
   mad=lambda c,up:{**WIDE,**bent(0,10,-6),**strap(c,'R'),**(fist_up if up else fist_mid)(c,'L')},
   calm=({U+'mouth-corner-puller':.6,U+'mouth-part-later':.55,U+'mouth-retraction':1.1,U+'mouth-upward-retraction':.9,**both('eye-*-slit',1.0),**both('eyebrows-*-inner-up',.7),**lr('cheek/*-cheek-volume-incr',.5)},-.3),tilt=[(X,6)],gait=dict(step=.7,lean=16,arm=0,width=6,straps=1)),
 'dogwalker':dict(pose=lambda c:{**EASY,**bent(3,-3),**hang(c,'R'),**wave(c,'L'),'head':[(X,-3),(Z,7),(Y,-6)]},
   mad=lambda c,up:{**EASY,**bent(0,3),**hang(c,'R'),**(shrug if up else on_hip)(c,'L')},
   calm=({**GRIN,U+'mouth-open':.2,**both('eyebrows-*-up',.7)},-.3),tilt=[(X,-3),(Z,7)],gait=dict(step=1.05,lean=2,arm=.9,width=0)),
 'plumber':dict(pose=lambda c:{**WIDE,**bent(-2,-6,3),**shoulder_tool(c,'R'),**on_hip(c,'L'),'head':[(X,-2),(Z,7),(Y,6)]},lay='shoulder',
   mad=lambda c,up:{**WIDE,**bent(0,5),**hang(c,'R'),**(fist_up if up else fist_mid)(c,'L')},
   calm=({U+'eye-right-closure':1,U+'eyebrows-right-down':.5,U+'eyebrows-left-up':.9,U+'mouth-corner-puller':1.0,U+'mouth-part-later':.4},-.1),tilt=[(X,-2),(Z,8)],gait=dict(step=.85,lean=-4,arm=.7,width=8,sway=6)),
 'schoolgirl':dict(pose=lambda c:{**legs([(Z,2),(Y,-16)],[(Z,-2),(Y,16)]),**bent(0,13,-8),**strap(c,'L'),**strap(c,'R'),'head':[(X,-8),(Z,7),(Y,-5)]},
   mad=lambda c,up:{**SHUT,**bent(0,9),**strap(c,'R'),**(shrug if up else on_hip)(c,'L')},
   calm=({**SMILE,**both('eye-*-opened-up',.5),**both('eyebrows-*-up',.6)},-.2),tilt=[(X,-4),(Z,7)],gait=dict(step=.8,lean=12,arm=0,width=2,straps=1)),
 'runner':dict(pose=lambda c:{'root':[(X,4)],**legs([(Z,6),(X,-34)],[(Z,-6),(X,-34)],40,40,0,0),'spine05':[(X,22)],'spine03':[(X,18)],'spine01':[(X,12)],'neck01':[(X,-18)],'head':[(X,-20),(Z,4)],**on_knee(c,'L'),**on_knee(c,'R')},
   mad=lambda c,up:{**WIDE,**bent(0,4),**on_hip(c,'R'),**(shrug if up else on_hip)(c,'L')},
   calm=({U+'mouth-open':.7,U+'mouth-corner-puller':.8,U+'mouth-part-later':.5,**both('eye-*-slit',.5),**both('eyebrows-*-inner-up',.4)},-.2),tilt=[(X,-7),(Z,5)],gait=dict(step=1.25,lean=9,arm=1.3,width=0)),
 'gardener':dict(pose=lambda c:{**legs([(Z,2),(X,-10)],[(Z,-1),(X,-6)],18,12),**bent(-5,17,0),**hang(c,'R'),**on_hip(c,'L'),'head':[(X,-6),(Z,-6),(Y,-8)]},
   mad=lambda c,up:{**WIDE,**bent(0,14,-4),**hang(c,'R'),**(fist_up if up else fist_mid)(c,'L')},
   calm=({**GRIN,U+'mouth-part-later':.5,**both('eye-*-slit',.8)},0),tilt=[(X,-2),(Z,-6)],gait=dict(step=.65,lean=15,arm=.6,width=5)),
 'doctor':dict(pose=lambda c:{**legs([(Z,-8)],[(Z,7)]),**bent(4,-2,0),**hold(c,'R'),**pocket(c,'L'),'head':[(X,-7),(Z,-13)]},
   mad=lambda c,up:{**EASY,**bent(0,3),**hold(c,'R'),**(face_palm if up else on_hip)(c,'L')},
   calm=({**both('eye-*-closure',1),U+'mouth-corner-puller':.55,**both('eyebrows-*-up',.7)},0),tilt=[(X,-3),(Z,-11)],gait=dict(step=.75,lean=4,arm=.5,width=0,hold=1)),
 'coder':dict(pose=lambda c:{**legs([(Z,-2),(Y,8)],[(Z,1),(Y,-10)]),**bent(0,6,-2),**hold(c,'R'),**shade_eyes(c,'L'),'head':[(X,-4),(Y,10)]},
   mad=lambda c,up:{**WIDE,**bent(0,8),**hold(c,'R'),**(shrug if up else hang)(c,'L')},
   calm=({**both('eye-*-slit',1.1),U+'mouth-corner-puller':.7,U+'mouth-upward-retraction':.4,U+'mouth-part-later':.3},.2),tilt=[(X,2),(Z,5)],gait=dict(step=.6,lean=8,arm=.4,width=6,sway=4,hold=1)),
 'dad':dict(pose=lambda c:{**EASY,**bent(3,-6,4),**hug_low(c,'R'),**hush(c,'L'),'head':[(X,9),(Z,-5)]},
   mad=lambda c,up:{**EASY,**bent(0,-2),**hug_low(c,'R'),**(shrug(c,'L') if up else hush(c,'L'))},
   calm=({U+'mouth-pursing':.7,U+'mouth-corner-puller':.35,**both('eyebrows-*-up',.9)},-.2),tilt=[(X,5),(Z,-5)],gait=dict(step=.65,lean=-4,arm=.4,width=2,hug=1)),
 'ficus':dict(pose=lambda c:{**WIDE,**bent(0,-9,4),**hug_pot(c,'L'),**hug_pot(c,'R'),'head':[(X,2),(Z,9),(Y,-14)]},
   mad=lambda c,up:{**WIDE,**bent(0,-6),**hug_pot(c,'R'),**(shrug if up else hug_pot)(c,'L')},
   calm=({U+'mouth-corner-puller':.9,U+'mouth-part-later':.4,**both('eye-*-opened-up',.5),**both('eyebrows-*-up',.8)},-.2),tilt=[(X,-3),(Z,8)],gait=dict(step=.6,lean=-7,arm=0,width=6,pot=1)),
 'mushroomer':dict(pose=lambda c:{**legs([(Z,-6),(X,-12)],[(Z,3),(X,-6)],22,16),**bent(3,17,-4),**hang(c,'R'),**hush(c,'L'),'head':[(X,-3),(Y,-34),(Z,4)]},
   mad=lambda c,up:{**WIDE,**bent(0,10,-4),**hang(c,'R'),**(finger_up if up else on_hip)(c,'L')},
   calm=({U+'mouth-corner-puller':.8,U+'mouth-compression':.4,**both('eye-*-slit',.7),U+'eyebrows-left-up':1,U+'eyebrows-right-down':.4},.2),tilt=[(X,2),(Y,-16),(Z,4)],gait=dict(step=.8,lean=16,arm=.5,width=0)),
 'bassist':dict(pose=lambda c:{**legs([(Z,-6)],[(Z,-2),(X,-8)],0,14),**bent(-6,0,0),**hug_side(c,'L'),**on_heart(c,'R'),'head':[(X,-8),(Z,-14)]},
   mad=lambda c,up:{**EASY,**bent(0,2),**hug_side(c,'L'),**(fist_up if up else on_hip)(c,'R')},
   calm=({**both('eye-*-closure',.9),U+'mouth-corner-puller':.8,**both('eyebrows-*-inner-up',.5),**both('eyebrows-*-up',.5)},-.2),tilt=[(X,-5),(Z,-11)],gait=dict(step=.9,lean=3,arm=.4,width=0,hugside=1)),
 'fisher':dict(pose=lambda c:{**WIDE,**bent(0,-8,4),**this_big(c,'L'),**this_big(c,'R'),'head':[(X,-3),(Z,5)]},
   mad=lambda c,up:{**WIDE,**bent(0,2),**crossed(c)},
   calm=({**GRIN,U+'mouth-open':.45,**both('eyebrows-*-up',1),**both('eye-*-opened-up',.7),**both('eye-*-slit',-.25)},-.3),tilt=[(X,-4),(Z,5)],gait=dict(step=.8,lean=-5,arm=.8,width=9,sway=6)),
 'bride':dict(pose=lambda c:{**EASY,**bent(-3,-4,0),**posy(c,'R'),**shade_eyes(c,'L'),'head':[(X,-8),(Y,-22),(Z,4)]},
   mad=lambda c,up:{**EASY,**bent(0,3),**posy(c,'R'),**(shrug if up else on_hip)(c,'L')},
   calm=({**SMILE,**both('eyebrows-*-up',.9),**both('eye-*-opened-up',.3)},-.1),tilt=[(X,-4),(Y,-12),(Z,5)],gait=dict(step=.7,lean=-2,arm=.6,width=0,posy=1)),
 'cook':dict(pose=lambda c:{**WIDE,**bent(4,-8,4),**raise_tool(c,'R'),**on_hip(c,'L'),'head':[(X,-4),(Z,-6)]},
   mad=lambda c,up:{**WIDE,**bent(0,4),**raise_tool(c,'R'),**(fist_up if up else on_hip)(c,'L')},
   calm=({**GRIN,U+'mouth-open':.5,U+'mouth-corner-puller':1.4,**both('eyebrows-*-up',.8)},-.1),tilt=[(X,-4),(Z,-5)],gait=dict(step=.75,lean=-5,arm=.7,width=11,sway=8)),
 'cat':dict(pose=lambda c:{},mad=lambda c,up:{},calm=({},0),tilt=[(X,-4),(Z,6)],gait=dict(step=1,lean=0,arm=0,width=0)),
 'astronaut':dict(pose=lambda c:{**WIDE,**bent(0,-6,3),**thumb_up(c,'L'),**on_hip(c,'R'),'head':[(X,-6),(Z,4)]},
   mad=lambda c,up:{**WIDE,**bent(0,3),**on_hip(c,'R'),**(shrug if up else on_hip)(c,'L')},
   calm=({**GRIN,**both('eyebrows-*-up',.7)},-.2),tilt=[(X,-4),(Z,4)],gait=dict(step=1.0,lean=-3,arm=.7,width=9,sway=5)),
 'santa':dict(pose=lambda c:{**WIDE,**bent(-4,12,-3),**shoulder_tool(c,'R'),**hang(c,'L'),'head':[(X,6),(Z,7)]},
   mad=lambda c,up:{**WIDE,**bent(0,6),**shoulder_tool(c,'R'),**(face_palm if up else on_hip)(c,'L')},
   calm=({**both('eye-*-closure',.55),**both('eyebrows-*-inner-up',.6),U+'mouth-corner-puller':.3},-.4),tilt=[(X,6),(Z,7)],gait=dict(step=.6,lean=15,arm=.4,width=9,sway=7)),
 'flamingo':dict(pose=lambda c:{'root':[(Z,-7)],**legs([(Z,4),(X,-26)],[(Z,2)],44,0),**bent(12,-4,14),**dance_up(c,'L'),**sing_out(c,'R'),'head':[(X,-5),(Z,-12)]},
   mad=lambda c,up:{**WIDE,**bent(4,0,4),**(fist_up if up else shrug)(c,'L'),**shrug(c,'R')},
   calm=({**GRIN,U+'mouth-open':.45,U+'mouth-corner-puller':1.3,**both('eyebrows-*-up',.8)},-.2),tilt=[(X,-5),(Z,-9)],gait=dict(step=.85,lean=-3,arm=1.3,width=0,sway=14)),
 'knight':dict(pose=lambda c:{**WIDE,**bent(-4,-5,4),**hold_visor(c,'L'),**on_hip(c,'R'),'head':[(X,3),(Z,-5)]},
   mad=lambda c,up:{**WIDE,**bent(0,3),**on_hip(c,'R'),**(fist_up if up else fist_mid)(c,'L')},
   calm=({U+'mouth-corner-puller':.8,U+'mouth-part-later':.3,U+'eyebrows-left-up':1,**both('eye-*-slit',.2)},0),tilt=[(X,2),(Z,-5)],gait=dict(step=.75,lean=2,arm=.7,width=12,sway=9)),
 'newcomer':dict(pose=lambda c:{**WIDE,**bent(12,-6,8),**under_boxes(c,'L'),**under_boxes(c,'R'),'neck01':[(Z,16)],'head':[(X,2),(Z,14),(Y,8)]},
   mad=lambda c,up:{**WIDE,**bent(10,-5,6),**under_boxes(c,'R'),**under_boxes(c,'L'),'neck01':[(Z,12)]},
   calm=({U+'mouth-corner-puller':.6,U+'mouth-part-later':.8,**both('eyebrows-*-inner-up',.9),**both('eye-*-opened-up',.6)},-.5),tilt=[(X,0),(Z,-12)],gait=dict(step=.6,lean=-7,arm=0,width=6,boxes=1)),
 'inspector':dict(pose=lambda c:{**SHUT,**bent(-3,-2,0),**hold_front(c,'L'),**point_pen(c,'R'),'head':[(X,12),(Z,-5),(Y,8)]},
   mad=lambda c,up:{**EASY,**bent(0,2),**hold_front(c,'L'),**(finger_up if up else on_hip)(c,'R')},
   calm=({**both('eye-*-slit',.6),U+'mouth-pursing':.6,U+'mouth-compression':.5,U+'eyebrows-right-up':1},.2),tilt=[(X,9),(Z,-5)],gait=dict(step=.75,lean=2,arm=.5,width=-3,board=1)),
 'dispatcher':dict(pose=lambda c:{**legs([(Z,5),(Y,-14)],[(Z,-5),(Y,14)]),**bent(0,-6,4),**on_cheek(c,'L'),**on_cheek(c,'R'),'head':[(X,-9),(Z,7)]},
   mad=lambda c,up:{**EASY,**bent(0,2),**on_hip(c,'R'),**(shrug if up else on_hip)(c,'L')},
   calm=({**GRIN,U+'mouth-open':.55,**both('eyebrows-*-up',1),**both('eye-*-opened-up',.9),**both('eye-*-slit',-.3)},-.4),tilt=[(X,-7),(Z,8)],gait=dict(step=.7,lean=-3,arm=.9,width=3,sway=7)),
 'blogger':dict(pose=lambda c:{**legs([(Z,-9),(X,-14)],[(Z,5)],26,0),**bent(9,-6,-6),**far_stick(c,'L'),**peace(c,'R'),'head':[(X,-6),(Z,12),(Y,16)]},
   mad=lambda c,up:{**EASY,**bent(3,2),**far_stick(c,'L'),**(shrug if up else on_hip)(c,'R')},
   calm=({U+'mouth-pursing':1,U+'mouth-protusion':.8,U+'eye-left-closure':1,**both('eyebrows-*-up',.6)},-.2),tilt=[(X,-5),(Z,12),(Y,6)],gait=dict(step=.95,lean=-2,arm=.8,width=-5,sway=6,stick=1)),
 'architect':dict(pose=lambda c:{**legs([(Z,-2),(X,-8)],[(Z,2)],14,0),**bent(4,15,0),**hold_front(c,'L'),**hold_front(c,'R'),'head':[(X,10),(Z,17)]},
   mad=lambda c,up:{**EASY,**bent(0,8),**hold_front(c,'R'),**hold_front(c,'L')},
   calm=({**both('eye-*-slit',.7),U+'mouth-pursing':.5,U+'eyebrows-left-up':1.1,U+'eyebrows-right-down':.4},.1),tilt=[(X,8),(Z,15)],gait=dict(step=.8,lean=13,arm=0,width=0,sheet=1)),
 'opera':dict(pose=lambda c:{**EASY,**bent(-3,-9,4),**on_heart(c,'R'),**sing_out(c,'L'),'head':[(X,-15),(Z,-7)]},
   mad=lambda c,up:{**EASY,**bent(0,-3),**on_heart(c,'R'),**(face_palm if up else on_hip)(c,'L')},
   calm=({U+'mouth-open':1.2,U+'mouth-corner-puller':.4,**both('eye-*-closure',1),**both('eyebrows-*-up',1)},-.4),tilt=[(X,-12),(Z,-7)],gait=dict(step=.7,lean=-5,arm=.6,width=0,sway=5)),
 'liftman':dict(pose=lambda c:{**SHUT,**bent(0,-6,4),**salute(c,'L'),**hang(c,'R'),'head':[(X,-5),(Z,3)]},
   mad=lambda c,up:{**SHUT,**bent(0,-2),**hang(c,'R'),**(finger_up if up else on_hip)(c,'L')},
   calm=({**SMILE,**both('eye-*-slit',.6),**both('eyebrows-*-up',.4)},-.1),tilt=[(X,-4),(Z,3)],gait=dict(step=.95,lean=-3,arm=.9,width=0)),
 'robe':dict(pose=lambda c:{**legs([(Z,-13),(X,-4),(Y,-16)],[(Z,11),(Y,14)],12,4),**bent(-3,11,2),**scratch(c,'L'),**hang(c,'R'),'head':[(X,5),(Z,-9),(Y,-12)]},
   mad=lambda c,up:{**SHUT,**bent(0,8),**hang(c,'R'),**(shrug if up else hang)(c,'L')},
   calm=({U+'mouth-corner-puller':.7,U+'mouth-retraction':.5,U+'mouth-part-later':.6,**both('eyebrows-*-inner-up',.75),U+'eyebrows-left-up':.5},-.5),tilt=[(X,4),(Z,-8)],gait=dict(step=.6,lean=9,arm=.5,width=3)),
}

# ---------- Хода: шість кадрів ----------
def walk(c,who,i,item):
    g={'step':1,'lean':3,'arm':1,'width':0,'sway':0,**WHO[who]['gait']}; a=2*math.pi*i/6; s=math.sin(a)
    def leg(ph): sw=math.sin(ph); lift=max(0,math.cos(ph)); return (-24*sw-6*lift)*g['step'], 6+48*lift*(.55+.45*g['step'])
    l,kl=leg(a); r,kr=leg(a+math.pi); w=9-g['width']; ar=24*s*g['arm']; sw=g['sway']*math.cos(a)
    P={**legs([(Z,-w),(X,l)],[(Z,w),(X,r)],kl,kr),'spine05':[(Z,sw*.6)],'spine03':[(X,g['lean']*.5),(Y,5*s),(Z,-sw)],'spine01':[(X,g['lean']*.5)],'head':[(X,-2-g['lean']*.55)],**fingers('L'),**fingers('R')}
    if g.get('pocket'): return {**P,**pocket(c,'L'),**pocket(c,'R')}
    if g.get('straps'): return {**P,**strap(c,'L'),**strap(c,'R')}
    if g.get('boxes'): return {**P,**under_boxes(c,'L'),**under_boxes(c,'R')}
    if g.get('pot'): return {**P,**hug_pot(c,'L'),**hug_pot(c,'R')}
    P.update({'upperarm01.L':[(Z,-39),(X,ar)],'lowerarm01.L':[(X,-4-10*g['arm'])],'upperarm01.R':[(Z,40),(X,-6)] if item else [(Z,39),(X,-ar)],'lowerarm01.R':[(X,16)] if item else [(X,-4-10*g['arm'])]})
    if g.get('hug'): P.update(hug_low(c,'R'))
    if g.get('posy'): P.update(posy(c,'R'))
    if g.get('hugside'): P.update(hug_side(c,'L'))
    if g.get('hold'): P.update(hold(c,'R'))
    if g.get('board'): P.update(hold_front(c,'L'))
    if g.get('stick'): P.update(far_stick(c,'L'))
    if g.get('sheet'): P.update(hold_front(c,'L')); P.update(hold_front(c,'R'))
    return P

# kind: sig - власна поза, idle - руки вниз (портрет), mad0 і mad1 - злий, watch - дивиться на годинник, walk0..5 - хода
def person_pose(who,kind,v0,item):
    c=Body(v0); w=WHO[who]
    if kind=='sig': return w['pose'](c)
    if kind[:3]=='mad': return {'head':[(X,-6),(Z,5)],**w['mad'](c,kind=='mad1')}
    if kind=='idle': return {**EASY,**hang(c,'L'),**hang(c,'R'),'head':[(Y,8),(X,3)]}
    if kind=='watch': return {**EASY,**hang(c,'R'),**watch_arm(c,'L'),'neck01':[(X,8)],'head':[(X,18),(Y,8)]}
    return walk(c,who,int(kind[4:]),item)
