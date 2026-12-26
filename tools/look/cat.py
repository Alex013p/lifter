"""Кіт Батон: єдиний мешканець, що не людина. Сидить стовпчиком, ходить на чотирьох. Обличчя в нього теж нервує й сердиться."""
import math, numpy as np, bpy
from mathutils import Matrix
from human import rot
import people as Q

def cat(kind,face,brow,moves,phone):
    walk=kind[:4]=='walk'; ph=2*math.pi*int(kind[4:])/6 if walk else 0; face=face or {}; f=lambda n: max([v for t,v in face.items() if n in t] or [0])
    fur=Q.mat('rud',(.93,.53,.20),.75,bump=.7,scale=60,sheen=.4,vary=.12); pale=Q.mat('rudw',(.98,.88,.74),.75,bump=.6,scale=60,sheen=.4); dk=Q.mat('rudd',(.70,.33,.11),.8,bump=.6,scale=60,sheen=.3)
    black=Q.mat('cblk',(.03,.025,.03),.2,coat=.5); pink=Q.mat('cpink',(.90,.50,.48),.5); eye=Q.mat('ceye',(.78,.82,.25),.12,coat=.6); mouthm=Q.mat('cmouth',(.42,.10,.10),.6); white=Q.mat('cw',(.97,.96,.94),.4)
    # голова повертається разом із рухами людини: X - кивок, Y - поворот, Z - нахил
    hc=np.array((0,-.40,.50) if walk else (0,-.05,.60)); R=np.eye(3)
    for ax,dg in (moves or {}).get('head',[]): R=rot((ax[0],-ax[2],ax[1]),dg*.6)@R
    if walk: R=rot((1,0,0),0)@R
    H=lambda x,y,z: hc+R@np.array((x,y,z)); E=lambda *r: tuple((Matrix(R.tolist())@Matrix.Rotation(r[2] if len(r)>2 else 0,3,'Z')@Matrix.Rotation(r[1] if len(r)>1 else 0,3,'Y')@Matrix.Rotation(r[0] if r else 0,3,'X')).to_euler())
    def blob(m,parts):
        mb=bpy.data.metaballs.new('cat'+m.name); mb.resolution=mb.render_resolution=.012; mb.threshold=.1; ob=Q.link(bpy.data.objects.new('cat'+m.name,mb)); mb.materials.append(m); ob.parent=Q.ROOT
        for p,r in parts: e=mb.elements.new(); e.co=tuple(p); e.radius=r*1.45; e.stiffness=1.2
    ball=lambda m,p,s,r=(0,0,0): Q.prim('uv_sphere',m,tuple(p),s if hasattr(s,'__len__') else (s,)*3,r)
    headb=[(H(0,0,0),.125),(H(.055,-.035,-.035),.080),(H(-.055,-.035,-.035),.080),(H(0,.01,.045),.095)]
    if walk:
        body=[((0,y,.30+.012*math.sin(y*8+ph)),.150-.02*abs(y-.05)) for y in np.linspace(-.20,.28,7)]+[((0,-.30,.40),.115)]
        body+=[((0,.05,.20),.15)] # черевце майже до підлоги
        for i,(x,y) in enumerate(((.085,-.20),(-.085,-.20),(.095,.24),(-.095,.24))):
            q=.075*math.sin(ph+(0 if i in(0,3) else math.pi)); up=.02*max(0,math.cos(ph+(0 if i in(0,3) else math.pi))); body+=[((x,y,.17),.070),((x,y-q*.5,.10+up),.050)]; ball(pale,(x,y-q-.02,.035+up),(.045,.060,.036))
        blob(fur,body+headb); w=.05*math.sin(ph); Q.tube([(0,.34,.34),(w*.4,.46,.42),(w,.50,.58),(w*1.6,.46,.72),(w*2,.50,.78)],.036,fur); ball(dk,(w*2,.50,.79),.040)
        for i in range(4): y=-.10+i*.12; Q.tube([(-.155,y,.33),(-.09,y,.435),(0,y,.462),(.09,y,.435),(.155,y,.33)],.012,dk)
    else:
        up=1 if kind=='mad1' or 'upperarm01.L' in (moves or {}) or 'upperarm01.R' in (moves or {}) else 0
        body=[((0,.03,.17),.190),((0,.01,.28),.170),((0,-.01,.38),.130),((0,-.03,.47),.100),((.135,-.02,.10),.105),((-.135,-.02,.10),.105)]
        for s in(-1,1):
            if up and (s==1 or phone):
                a=(.09*s if phone else .20,-.20,.40 if phone else .60); body+=[((s*.10,-.09,.40),.060)]+[(tuple(np.array((s*.10,-.09,.40))*(1-u)+(np.array(a)+(0,.01,-.025))*u),.048) for u in(.3,.55,.8,1)]; ball(pale,a,(.042,.042,.045))
            else: body+=[((s*.065,-.13,.30),.062),((s*.065,-.155,.18),.050),((s*.065,-.165,.09),.045)]; ball(pale,(s*.065,-.185,.035),(.046,.060,.036))
            ball(pale,(s*.165,-.12,.035),(.050,.085,.038))
        blob(fur,body+headb); ball(pale,(0,-.085,.32),(.095,.085,.150)); Q.tube([(.10,.17,.07),(.26,.14,.06),(.34,-.02,.05),(.27,-.17,.045),(.20,-.21,.045)],.036,fur); ball(dk,(.195,-.212,.045),.039)
        if phone: Q.prim('cube',Q.mat('phone',(.05,.05,.06),.3,coat=.5),(0,-.225,.42),(.040,.006,.078),(-.35,0,0),bevel=.005)
        Q.prim('torus',Q.mat('ccol',(.16,.38,.70),.4),(0,-.03,.475),(1,1,1),(.18,0,0),major_radius=.108,minor_radius=.014); ball(Q.mat('gold',(.95,.70,.22),.18,1),(0,-.150,.445),.022)
    angry=brow>.8; worry=brow<=-.8 and f('mouth-open')<1; yawn=f('mouth-open')>1; joy=f('mouth-corner-puller')>1.2 and f('mouth-open')>.2; cry=yawn or (angry and f('mouth-open')>.3) or kind=='mad1' and angry
    for s in(-1,1):
        fold=.95 if angry else .55 if worry else 0; o=H(s*(.082+.030*fold),.02,.115-.030*fold); Q.prim('cone',fur,o,(1,.55,1),E(-.10,s*(.30+fold)),radius1=.055,radius2=.010,depth=.105,vertices=24); Q.prim('cone',pink,o+R@np.array((0,-.012,-.006)),(1,.5,1),E(-.10,s*(.30+fold)),radius1=.036,radius2=.006,depth=.080,vertices=24)
        e=H(s*.056,-.118,.022)
        if joy or yawn: Q.tube([H(s*.030,-.146,.018),H(s*.045,-.150,.040),H(s*.066,-.143,.040),H(s*.084,-.126,.018)],.0055,black)
        else:
            o=ball(eye,e,(.034,.020,.034),E()); o.name='eye'; ball(black,H(s*.054,-.1365,.020),(.012 if worry else .0065,.004,.022),E())
            lid=.036 if worry else .010 if angry else .017; ball(fur,H(s*.057,-.119,.022+lid),(.040,.027,.026),E(0,s*(-.55 if angry else .30 if worry else -.12)))
        ball(pale,H(s*.027,-.150,-.048),(.036,.030,.028),E())
        for i in range(3): Q.tube([H(s*.045,-.165,-.045+.010*i),H(s*.11,-.17,-.055+.022*i),H(s*.175,-.15,-.070+.036*i)],.0016,white)
        for i in(0,): Q.tube([H(s*.050,-.055,.115),H(s*.046,-.098,.090),H(s*.040,-.120,.070)],.009,dk)
    if joy or yawn: q=ball(black,H(0,-.05,.02),.001); q.name='eye'
    Q.tube([H(0,-.05,.130),H(0,-.100,.098),H(0,-.126,.072)],.009,dk); ball(pink,H(0,-.182,-.026),(.014,.009,.010),E())
    if cry or (joy and f('mouth-open')>.4):
        g=.045 if yawn else .034; ball(mouthm,H(0,-.150,-.085),(.032,.026,g),E()); ball(pink,H(0,-.158,-.100),(.018,.020,.012),E())
        for s in(-1,1): Q.prim('cone',white,H(s*.017,-.170,-.070),(1,1,1),E(math.pi),radius1=.006,radius2=.001,depth=.022,vertices=12)
    else:
        d=-.012 if angry or worry else .006
        for s in(-1,1): Q.tube([H(0,-.180,-.040),H(s*.010,-.180,-.058),H(s*.026,-.176,-.060),H(s*.042,-.166,-.054+d)],.0032,black)
