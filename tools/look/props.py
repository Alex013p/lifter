"""Речі й дрібний одяг нових мешканців. Кожна функція бере k - усе, що people.build знає про тіло: кістки, висоти, руку з річчю.
Імена функцій пишемо в таблиці A (people.py), поле props."""
import math, numpy as np, bpy, bmesh
from mathutils import Vector
import people as Q

def rnd(seed): return np.random.default_rng(seed)
def aim(d): return Vector(d).normalized().to_track_quat('Z','Y').to_euler()
def rod(k,m,a,b,r,**o): a,b=np.array(a,float),np.array(b,float); return Q.prim('cylinder',m,(a+b)/2,(1,1,1),aim(b-a),radius=r,depth=float(np.linalg.norm(b-a)),vertices=o.pop('n',20),**o)
def dome(k,m,c,s,cut=-.02,thick=.02,rot=None):
    o=Q.prim('uv_sphere',m,c,s,rot or k.hrot,segments=48,ring_count=24); bm=bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm,geom=[q for q in bm.verts if q.co.z<cut],context='VERTS'); bm.to_mesh(o.data); bm.free(); o.modifiers.new('s','SOLIDIFY').thickness=thick; return o
def head(k,x,dy,z): return k.bone('head',(x,k.ey_+dy,z))
def hand(k,s): m=k.h['metacarpal3.'+s]; return np.array(k.bone('wrist.'+s,m))
def chest(k,x,y,off=0): return np.array(k.bone('spine01',(x,y,k.c.front(y,x)+off)))

# ---------- Голова ----------
def straw_hat(k):
    m=Q.mat('straw',(.86,.70,.38),.8,bump=.9,scale=60,vary=.15); c=head(k,0,.88,k.cz)
    Q.prim('cylinder',m,c,(.205,.225,.006),(k.hrot[0]-.10,k.hrot[1],k.hrot[2]),bevel=.003,vertices=48); dome(k,m,c,(.100,.122,.105)); Q.prim('torus',Q.mat('ribbon',(.45,.20,.14),.6),np.array(c)+(0,0,.018),(1,1.2,1),k.hrot,major_radius=.101,minor_radius=.010)
def bucket_hat(k):
    m=Q.mat('bhat',k.a['hatcol'],.85,bump=.4,scale=30); c=np.array(head(k,0,.86,k.cz)); dome(k,m,c,(.100,.122,.080))
    Q.prim('cone',m,c+(0,0,-.012),(1,1.15,1),k.hrot,radius1=.158,radius2=.098,depth=.055,vertices=48)
def toque(k):
    m=Q.mat('toque',(.96,.96,.94),.8,bump=.3,scale=12); c=np.array(head(k,0,.72,k.cz)); up=np.array(head(k,0,1.72,k.cz))-c; up/=np.linalg.norm(up)
    Q.prim('cylinder',m,c+up*.045,(1,1.18,1),k.hrot,radius=.098,depth=.10,vertices=48,bevel=.004)
    for i in range(9): t=i*2*math.pi/8; r=.075 if i<8 else 0; Q.prim('uv_sphere',m,c+up*(.135 if i<8 else .16)+np.array((math.cos(t)*r,math.sin(t)*r*1.15,0)),(.058,.062,.058))
def headband(k):
    m=Q.mat('band',k.a['bandcol'],.8,bump=.3,scale=40); Q.prim('torus',m,head(k,0,.50,k.cz+.05),(1,1.28,2.6),(k.hrot[0]-.10,k.hrot[1],k.hrot[2]),major_radius=.086,minor_radius=.0095)
def beard(k): # місця рахуємо на спокійному обличчі, щоб борода не з'їдала губ, коли рот відкрито
    r=Q.shape(k.a['t']); ey=(r[Q.FACES['helper-l-eye'][0][0]][1]+r[Q.FACES['helper-r-eye'][0][0]][1])/2; y,x,z=r[:,1]-ey,np.abs(r[:,0]),r[:,2]; lo=k.a.get('beardlo',1.0)
    c=(y>-1.30)&(z>k.midz+.05)&(y<np.where(x>.62,-.02,np.where(x>.36,-.60+(x-.36)*1.2,-.38)))&~((x<.31)&(y<-.43)&(y>-.79))&(np.abs(r[:,0])<.95)
    Q.mesh('beard',k.B(.05+.20*lo*np.clip((-.72-y)/.35,0,1)),k.sel(Q.FACES['body'],c),Q.mat('beard',k.a['beard'],.8,bump=1,scale=60,stretch=(1,1,.3),vary=.25),2,solid=.004,disp=.012,dscale=.03)
def braids(k):
    m=Q.mat('hair',k.a['long'],.42,bump=1,scale=45,stretch=(1,1,.08),sheen=.2,vary=.25); bow=Q.mat('bow',(.86,.16,.24),.5,sheen=.3)
    for s in(-1,1):
        p=[np.array(head(k,s*1.0,-.15,k.midz)),np.array(head(k,s*1.45,-.75,k.midz+.1)),np.array(head(k,s*1.50,-1.75,k.midz+.35))]
        for i in range(9): t=i/8; q=p[0]*(1-t)**2+2*p[1]*t*(1-t)+p[2]*t*t; Q.prim('uv_sphere',m,q,(.026-.010*t,)*2+(.024,))
        q=p[0]*.0+p[2]; [Q.prim('cone',bow,q+np.array((d*.022,0,.004)),(1,.6,1),(0,d*math.pi/2,0),radius1=.004,radius2=.022,depth=.04,vertices=16) for d in(-1,1)]
def bun(k):
    m=Q.mat('hair',k.a['long'],.42,bump=1,scale=45,sheen=.2,vary=.25); Q.prim('uv_sphere',m,head(k,.15,1.15,k.midz-.75),(.052,.050,.048))
def veil(k):
    m=Q.mat('veil',(.97,.97,1),.6,sheen=.4); c=head(k,0,.75,k.cz-.35)
    vs=[];fs=[];n=13
    for j in range(9):
        t=j/8; r=.075+.17*t; o=np.array(c)+(0,.03+.10*t,-.95*t**1.1)
        for i in range(n): a=math.pi*(i/(n-1)); w=1+.10*math.sin(i*2.3+j*.4)*t; vs.append(o+np.array((math.cos(a)*r*w,math.sin(a)*r*.8*w,0)))
    fs=[(j*n+i,j*n+i+1,(j+1)*n+i+1,(j+1)*n+i) for j in range(8) for i in range(n-1)]
    Q.mesh('veil',np.array(vs),fs,m,2,solid=.004)
    for i in range(7): t=math.pi*(i/6); Q.prim('uv_sphere',Q.mat('fl',(1,.96,.94),.5),head(k,math.cos(t)*.72,.95,k.cz+.35*math.sin(t)),(.017,)*3)
def bowtie(k):
    m=Q.mat('bow',(.03,.03,.04),.35,sheen=.3); p=chest(k,0,k.nky-.12,.16)
    for s in(-1,1): Q.prim('cone',m,p+np.array((s*.022,0,0)),(1,.5,1),(0,s*math.pi/2,0),radius1=.006,radius2=.026,depth=.045,vertices=16)
def stethoscope(k):
    m=Q.mat('steth',(.10,.12,.16),.35,coat=.4); pts=[k.bone('spine01',(x,yy,z)) for x,yy,z in((-.62,k.shy-1.7,k.c.front(k.shy-1.7,.6)+.34),(-.72,k.shy-.4,k.c.front(k.shy-.4,.6)+.36),(-.72,k.shy+.55,-.1),(0,k.shy+.75,-.95),(.72,k.shy+.55,-.1),(.72,k.shy-.4,k.c.front(k.shy-.4,.6)+.36),(.60,k.shy-2.1,k.c.front(k.shy-2.1,.6)+.36))]
    Q.tube(pts,.0085,m); Q.prim('cylinder',Q.mat('st',(.8,.8,.82),.25,1),pts[-1],(.024,.024,.010),(math.pi/2,0,0),vertices=24)
def white_collar(k):
    m=Q.mat('collar',(.96,.96,.95),.7)
    for s in(-1,1): Q.prim('cube',m,k.bone('spine01',(s*.30,k.nky+.02,k.c.front(k.nky-.1,.3)+.16)),(.030,.006,.020),(-.7,s*.45,s*.15),bevel=.006)

# ---------- У руці ----------
def bucket(k): # відро кабачків
    c=k.hd+np.array((0,0,-.25)); m=Q.mat('zinc',(.62,.68,.72),.35,.8,bump=.1); Q.prim('cone',m,c,(1,1,1),radius1=.095,radius2=.130,depth=.22,vertices=40); Q.prim('torus',m,c+(0,0,.11),(1,1,1),major_radius=.130,minor_radius=.007)
    Q.tube([c+(0,-.128,.10),c+(0,-.10,.235),c+(0,0,.262),c+(0,.10,.235),c+(0,.128,.10)],.005,m)
    r=rnd(4); gs=[Q.mat('zu1',(.30,.50,.16),.4,bump=.3,scale=30,vary=.3),Q.mat('zu2',(.62,.70,.28),.4,vary=.2)]
    for i in range(6): t=i*1.05; Q.prim('uv_sphere',gs[i%2],c+np.array((math.cos(t)*.055,math.sin(t)*.060,.13+.02*(i%3))),(.036,.036,.115),(r.uniform(-.45,.45),r.uniform(-.45,.45),0))
def cup(k):
    p=hand(k,k.hs)+np.array((0,-.030,.045)); Q.prim('cone',Q.mat('cup',(.95,.94,.90),.6),p,(1,1,1),radius1=.030,radius2=.040,depth=.115,vertices=32); Q.prim('cone',Q.mat('sleeve',(.50,.32,.20),.8),p,(1,1,1),radius1=.0345,radius2=.0385,depth=.05,vertices=32); Q.prim('cylinder',Q.mat('lid',(.12,.10,.10),.4),p+(0,0,.061),(.043,.043,.008),vertices=32)
def mug(k):
    p=hand(k,k.hs)+np.array((0,-.030,.040)); m=Q.mat('mug',(.90,.36,.20),.3,coat=.4); Q.prim('cylinder',m,p,(.040,.040,.048),vertices=32,bevel=.005); Q.prim('cylinder',Q.mat('cof',(.16,.08,.04),.3),p+(0,0,.0485),(.034,.034,.001),vertices=32); Q.prim('torus',m,p+(.045,0,0),(1,1,1),(math.pi/2,0,0),major_radius=.024,minor_radius=.007)
def mushrooms(k): # кошик грибів
    c=k.hd+np.array((-.03,-.07,-.25)); m=Q.mat('wick',(.60,.42,.22),.8,bump=1,scale=40,stretch=(1,1,3),vary=.3); Q.prim('uv_sphere',m,c+(0,0,0),(.115,.165,.085)); Q.prim('torus',m,c+(0,0,.025),(.80,1.12,1),major_radius=.145,minor_radius=.013)
    Q.tube([c+(0,-.155,.02),c+(.01,-.10,.18),c+(.03,.07,.255),c+(.01,.14,.17),c+(0,.155,.02)],.009,m)
    r=rnd(3); st=Q.mat('stem',(.93,.88,.76),.7); caps=[Q.mat('cap1',(.45,.22,.10),.45,vary=.2),Q.mat('cap2',(.62,.34,.14),.45,vary=.2),Q.mat('cap3',(.80,.42,.12),.5)]
    for i in range(9): q=c+np.array((r.uniform(-.06,.06),(i-4)*.030,.075+r.uniform(0,.030))); rod(k,st,q-(0,0,.05),q,.014); dome(k,caps[i%3],q,(.036,.036,.032),0,.1,(r.uniform(-.5,.5),r.uniform(-.5,.5),0))
def ladle(k):
    m=Q.mat('steel',(.80,.81,.83),.2,1); p=hand(k,'R'); u=np.array((-.15,-.10,1.)); u/=np.linalg.norm(u); rod(k,m,p-u*.07,p+u*.24,.008); Q.prim('uv_sphere',m,p+u*.265+np.array((0,-.030,0)),(.050,.050,.036))
def bouquet(k):
    p=hand(k,'R')+np.array((.02,-.05,.06)); g=Q.mat('leaf',(.26,.48,.20),.6); cs=[Q.mat('fl1',(.96,.93,.90),.6),Q.mat('fl2',(.94,.62,.66),.6),Q.mat('fl3',(.86,.30,.42),.6)]
    rod(k,g,p-(0,0,.15),p,.022)
    for i in range(26):
        t=i*2.4; q=math.sqrt(i/26)*.105; z=.075*(1-(q/.115)**2); o=p+np.array((math.cos(t)*q,math.sin(t)*q*.8,z)); Q.prim('uv_sphere',cs[i%3],o,(.027,.027,.024))
    for i in range(8): t=i*.785; Q.prim('uv_sphere',g,p+np.array((math.cos(t)*.115,math.sin(t)*.09,-.01)),(.038,.022,.010),(0,.4,t))
def rod_back(k): # вудка за спиною
    m=Q.mat('fr',(.16,.17,.20),.35,coat=.4); b=np.array(k.bone('spine02',(-1.1,k.shy-3.4,-1.7))); t=np.array(k.bone('spine02',(-2.3,k.shy+3.4,-1.7))); rod(k,m,b,t,.010); Q.prim('cylinder',Q.mat('reel',(.75,.20,.15),.3,.5),b+(t-b)*.22+np.array((0,.03,0)),(.036,.036,.022),(0,math.pi/2,0),vertices=24)
    Q.prim('uv_sphere',Q.mat('float',(.92,.25,.15),.3),t-(t-b)*.10+np.array((0,-.02,0)),(.018,.018,.028))

# ---------- Велике ----------
def plant(k):
    p=np.array(chest(k,0,k.waist+1.0,.30))+np.array((0,-.135,-.02))
    pot=Q.mat('pot',(.72,.36,.22),.7,bump=.2,scale=20); Q.prim('cone',pot,p+(0,0,-.02),(1,1,1),radius1=.095,radius2=.140,depth=.24,vertices=40); Q.prim('torus',pot,p+(0,0,.10),(1,1,1),major_radius=.140,minor_radius=.013); Q.prim('cylinder',Q.mat('soil',(.14,.09,.06),.95),p+(0,0,.095),(.13,.13,.004),vertices=32)
    tr=Q.mat('trunk',(.42,.30,.20),.8,bump=.6,scale=30); r=rnd(5); lf=[Q.mat('lf1',(.14,.34,.13),.3,coat=.3),Q.mat('lf2',(.20,.44,.16),.3,coat=.3)]; hd=np.array(head(k,0,-.1,0))
    for q in((.10,0,.80),(.05,-.05,.55),(.26,.02,.52)): Q.tube([p+(0,0,.09),p+np.array(q)*(.4,.4,.45),p+np.array(q)],.011,tr)
    for i in range(74):
        z=r.uniform(.22,.92); t=r.uniform(0,2*math.pi); rr=r.uniform(.07,.20)*(1.15-abs(z-.55)*.9); o=p+np.array((.06+math.cos(t)*rr,math.sin(t)*rr*.75,z))
        d=o-hd # обличчя відкрите, хоч як повернути людину: за ним стежать, щоб угадати настрій
        if d[1]<.12 and -.20<d[2]<.17 and any(abs(d[0]*math.cos(q)-d[1]*math.sin(q))<.165 for q in(0,.2,.36,.5)): continue
        Q.prim('uv_sphere',lf[i%2],o,(.060,.028,.006),(r.uniform(-.6,.6),r.uniform(-.2,.9),t))
def baby(k): # немовля в перев'язі
    y=k.shy-1.55; f=np.array(chest(k,0,y,.35)); w=Q.mat('sling',(.95,.80,.45),.9,bump=.1,scale=5,sheen=.2); Q.prim('uv_sphere',w,f+(0,-.045,-.03),(.115,.095,.135))
    for s in(-1,1): Q.tube([k.bone('spine01',(s*.55,y+.2,k.c.front(y,.5)+.45)),k.bone('spine01',(s*.95,k.shy-.2,k.c.front(k.shy-.3,.9)+.32)),k.bone('spine01',(s*.95,k.shy+.40,-.1)),k.bone('spine01',(s*.75,k.shy-.8,-1.2))],.026,w)
    h=f+(.02,-.085,.135); Q.prim('uv_sphere',Q.mat('skin2',(.93,.74,.64),.5,sss=.1),h,(.060,.062,.064)); dome(k,Q.mat('bh',(.95,.78,.84),.9,bump=.6,scale=40),h+(0,.004,.008),(.066,.068,.068),.05,.05,(.25,0,0)); Q.prim('uv_sphere',Q.mat('bh',(.95,.78,.84),.9,bump=.6,scale=40),h+(0,.01,.080),(.016,)*3)
    d=Q.mat('lash',(.25,.16,.12),.6)
    for s in(-1,1): Q.tube([h+(s*.034,-.053,.004),h+(s*.024,-.061,-.001),h+(s*.012,-.062,.003)],.0024,d)
    Q.prim('uv_sphere',Q.mat('lip',(.80,.42,.42),.5),h+(0,-.061,-.024),(.009,.005,.005))
def double_bass(k): # стоїть поруч і вищий за власника, а на ходу їде за спиною
    s=1/k.a.get('h',1); walk=k.kind[:4]=='walk'; w=Q.mat('bass',(.66,.33,.12),.28,coat=.6,bump=.12,scale=9,stretch=(1,1,.2),vary=.25); d=Q.mat('ebony',(.07,.05,.05),.35,coat=.3); st=Q.mat('string',(.92,.88,.76),.3,.6)
    out=[(.00,.03),(.02,.15),(.07,.215),(.16,.25),(.27,.245),(.36,.205),(.43,.150),(.50,.125),(.57,.145),(.62,.180),(.70,.195),(.79,.180),(.86,.130),(.91,.060),(.93,.028)]
    t=np.linspace(0,len(out)-1,97); x,z=(np.convolve(np.pad(np.interp(t,range(len(out)),[q[i] for q in out]),6,'edge'),np.ones(13)/13,'valid') for i in(1,0)); ring=[(a,b) for a,b in zip(x,z)]+[(-a,b) for a,b in zip(x[::-1],z[::-1])]
    if walk: o=np.array((.02,.34,k.floor+.36*s)); turn=np.array(((0,1,0),(-1,0,0),(0,0,1.)))
    else: o=np.array((.42,.04,k.floor+(.10 if k.moves is None else .25)*s)); turn=np.eye(3) # у кабіні видно лише по пояс, тому піднімаємо, щоб упізнати
    lean=Q.rot((1,0,0),0) if not walk else Q.rot((1,0,0),-9); P=lambda a,b,c: o+lean@turn@(np.array((a,b,c))*s)
    n=len(ring)
    for m,e,y0,y1 in((w,1,-.075,.075),(d,1.035,-.060,-.052),(d,1.035,.052,.060)): # корпус і темні канти
        vs=[P(a*e,y,.46+(b-.46)*(1+(e-1)*.6)) for y in(y0,y1) for a,b in ring]; o_=Q.mesh('bass',np.array(vs),[list(range(n))[::-1],list(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],m,0,smooth=False); b=o_.modifiers.new('b','BEVEL'); b.width=.012 if e==1 else .003; b.segments=3; b.limit_method='ANGLE'
    T=lambda pts,r,m: Q.tube([P(*q) for q in pts],r*s,m)
    for q in(-1,1): # ефи
        T([(q*.085,-.079,.46),(q*.070,-.081,.42),(q*.088,-.081,.36),(q*.108,-.081,.30),(q*.092,-.079,.27)],.0065,d)
    T([(0,-.095,.80),(0,-.100,1.05),(0,-.075,1.42)],.024,d); T([(0,-.055,.88),(0,-.050,1.15),(0,-.045,1.45)],.026,w) # гриф
    T([(-.055,-.085,.345),(0,-.115,.375),(.055,-.085,.345)],.010,w); T([(0,-.088,.30),(0,-.092,.20),(0,-.082,.10)],.022,d) # підставка й підструнник
    for q in(-.021,-.007,.007,.021): T([(q*.8,-.100,.28),(q*1.2,-.128,.375),(q,-.126,.90),(q*.7,-.100,1.44)],.0024,st)
    T([(0,-.055,1.42),(0,-.045,1.50),(0,-.030,1.57),(0,-.050,1.63),(0,-.095,1.635),(0,-.108,1.60),(0,-.085,1.580)],.021,w) # завиток
    for i,zz in enumerate((1.47,1.505,1.54,1.575)): q=1 if i%2 else -1; T([(0,-.045,zz),(q*.075,-.045,zz)],.0055,d); Q.prim('uv_sphere',d,P(q*.085,-.045,zz),(.018*s,.008*s,.014*s))
    if not walk: T([(0,0,.02),(0,0,-.095)],.007,st)
    else: Q.tube([P(.0,-.09,.78),k.bone('spine01',(k.c.shx*.7,k.shy+.40,-.1)),chest(k,k.c.shx*.35,k.shy-1.2,.36),chest(k,-k.c.shx*.5,k.shy-3.0,.36)],.014,Q.mat('strap',(.10,.09,.09),.7))
def apron(k):
    c=(k.y>k.kneey+1.6)&(k.y<k.shy-1.1)&~(k.arm)&(k.v0[:,2]>k.h['spine03'][2]+.05)&((np.abs(k.x0)<.95)|(k.y<k.waist+.8)); Q.mesh('apron',k.B(.36),k.sel(k.T,c),Q.mat('apron',k.a['apron'],.85,bump=.5,scale=8),2,solid=.006,disp=.008,dscale=.12)
    for s in(-1,1): Q.tube([chest(k,s*.85,k.shy-1.25,.40),k.bone('spine01',(s*.62,k.nky-.1,.75)),k.bone('spine01',(0,k.nky+.12,-.75))],.008,Q.mat('apron',k.a['apron'],.85,bump=.5,scale=8))
def gown(k): # пишна спідниця до підлоги
    g_=k.a.get('gown',(.97,.96,.95)); m=Q.mat('gown',g_,.75,bump=.5,scale=5,stretch=(1,1,.3),sheen=.3); yt=k.waist+(.75 if 'gown' in k.a else .35); t=np.array(k.bone('root',(0,yt,(k.c.front(yt)+k.c.back(yt))/2))); r0=(k.c.side(yt)+.22)/10; d0=(k.c.front(yt)-k.c.back(yt))/20+.024
    n=48; vs=[]; H=t[2]-k.floor-.01
    for j in range(12):
        u=j/11; w=u**.62; rx=r0+(.34-r0)*w; ry=d0+(.32-d0)*w
        for i in range(n): a=2*math.pi*i/n; f=1+.055*u*math.sin(a*9+1.5*u); vs.append((t[0]*(1-u)+math.cos(a)*rx*f,t[1]*(1-u)+math.sin(a)*ry*f,t[2]-H*u))
    Q.mesh('gown',np.array(vs),[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for j in range(11) for i in range(n)],m,1,solid=.006)
    Q.prim('torus',Q.mat('sash',(.90,.82,.80) if 'gown' not in k.a else (.95,.70,.22),.4,sheen=.4),t+(0,0,-.004),(r0*10.2,d0*10.4,1.6),major_radius=.1,minor_radius=.010)

# ---------- Суперрідкісні й пізні ----------
def ball(k,m,p,s,rot=(0,0,0)): return Q.prim('uv_sphere',m,p,s if hasattr(s,'__len__') else (s,)*3,rot)
def space_helmet(k): # відкритий шолом: видно обличчя
    w=Q.mat('sp',(.95,.95,.96),.3,coat=.4); c=head(k,0,.15,k.cz-.05); o=Q.prim('uv_sphere',w,c,(.155,.168,.165),k.hrot,segments=160,ring_count=100)
    bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm,geom=[q for q in bm.verts if (q.co.y<-.45 and q.co.x**2/.62+(q.co.z+.02)**2/.60<1) or q.co.z<-.86],context='VERTS'); bm.to_mesh(o.data); bm.free(); o.modifiers.new('s','SOLIDIFY').thickness=.06
    g=Q.mat('gold',(.95,.70,.22),.18,1); Q.tube([head(k,math.cos(t)*1.24,.15+math.sin(t)*1.28,k.cz+.72-.18*abs(math.sin(t))) for t in np.linspace(0,2*math.pi,25)],.012,g)
    Q.prim('torus',Q.mat('ring',(.55,.58,.62),.3,.8),k.bone('neck01',(0,k.nky+.10,.05)),(1,1,1),major_radius=.115,minor_radius=.020)
def life_pack(k):
    c=np.array(k.bone('spine02',(0,k.shy-1.2,-2.2))); w=Q.mat('sp',(.95,.95,.96),.3,coat=.4); Q.prim('cube',w,c,(.20,.10,.30),bevel=.05); Q.prim('cube',Q.mat('pan',(.30,.34,.40),.4),chest(k,0,k.shy-2.0,.42),(.075,.022,.050),bevel=.01)
    for i,col in enumerate(((.90,.20,.15),(.95,.75,.2),(.25,.65,.9))): ball(k,Q.mat(f'b{i}',col,.3),chest(k,-.45+i*.45,k.shy-1.85,.66),(.012,.008,.012))
    for s in(-1,1): Q.tube([chest(k,s*.6,k.shy-2.1,.40),chest(k,s*1.0,k.shy-3.0,.62),k.bone('spine02',(s*1.6,k.shy-3.2,-.4)),k.bone('spine02',(s*1.3,k.shy-2.2,-1.5))],.014,Q.mat('hose',(.85,.45,.15),.5))
def patch(k): Q.prim('cube',Q.mat('fb',(.20,.45,.85),.6),chest(k,.95,k.shy-.75,.30),(.028,.006,.010)); Q.prim('cube',Q.mat('fy',(.98,.82,.18),.6),chest(k,.95,k.shy-.95,.30),(.028,.006,.010))
def santa_hat(k):
    r=Q.mat('sred',(.78,.09,.10),.85,bump=.3,scale=20,sheen=.4); w=Q.mat('fluff',(.97,.96,.94),.95,bump=1,scale=40,sheen=.5); c=np.array(head(k,0,.86,k.cz)); dome(k,r,c,(.098,.120,.115))
    Q.prim('torus',w,c+(0,0,-.004),(1,1.22,1.1),k.hrot,major_radius=.094,minor_radius=.024); q=[c+(0,.02,.08),c+(.05,.03,.17),c+(.13,.03,.15),c+(.17,.02,.04)]
    for i in range(12): t=i/11; j=min(2,int(t*3)); u=t*3-j; ball(k,r,q[j]*(1-u)+q[j+1]*u,.062*(1-.68*t))
    ball(k,w,q[3]+(0.005,0,-.03),.034)
def fur_trim(k):
    w=Q.mat('fluff',(.97,.96,.94),.95,bump=1,scale=40,sheen=.5); b=(k.y>k.crotch+.35)&(k.y<k.crotch+1.55)&~k.arm; Q.mesh('trim',k.B(.42),k.sel(k.T,b),w,2,solid=.012)
    d=k.wt('lowerarm'); wr=k.wt('wrist'); f=(np.abs(k.x0)<.34)&(k.v0[:,2]>.3)&(k.y>k.crotch+.6)&(k.y<k.nky+.1)&~k.arm; Q.mesh('trimF',k.B(.36),k.sel(k.T,f),w,2,solid=.010)
    Q.mesh('belt',k.B(.44),k.sel(k.T,(np.abs(k.y-(k.waist+.25))<.34)&~k.arm),Q.mat('sbelt',(.07,.06,.06),.4,coat=.3),1,solid=.010); Q.prim('cube',Q.mat('gold',(.95,.70,.22),.18,1),chest(k,0,k.waist+.25,.62),(.040,.012,.034),bevel=.006)
    for s in('L','R'): h=k.h['wrist.'+s]; ball(k,w,k.bone('lowerarm02.'+s,h),(.060,.060,.045))
def sack(k): # мішок за спиною
    m=Q.mat('sack',(.62,.44,.26),.9,bump=.7,scale=16,vary=.12); c=np.array(k.bone('spine02',(-1.7,k.shy-1.3,-2.9))); ball(k,m,c,(.24,.20,.31)); ball(k,m,c+(.03,0,.24),(.13,.12,.14)); p=hand(k,'R'); Q.tube([c+(.03,0,.34),(c+(.03,0,.42)+p)/2,p],.030,m); Q.prim('torus',Q.mat('rope',(.85,.72,.45),.8),c+(.03,-.01,.355),(1,1,1),major_radius=.050,minor_radius=.012)
def flamingo(k):
    m=Q.mat('fl',(1,.42,.60),.25,coat=.6); w=np.array(k.bone('root',(0,k.waist-.55,.15))); r=(k.c.side(k.waist-.4)+.9)/10+.05
    Q.prim('torus',m,w,(1,1,1),major_radius=r,minor_radius=.095); n=w+np.array((.10,-r-.02,.04))
    Q.tube([n,n+(.02,-.07,.12),n+(.02,-.02,.24),n+(.00,.0,.33),n+(-.02,-.07,.385),n+(-.03,-.12,.37)],.036,m); hh=n+np.array((-.03,-.105,.365)); ball(k,m,hh,(.050,.060,.050)); Q.prim('cone',Q.mat('beak',(.98,.90,.82),.3),hh+(-.005,-.068,-.012),(1,1,1),aim((0,-1,-.35)),radius1=.026,radius2=.014,depth=.05); Q.prim('cone',Q.mat('bk2',(.06,.05,.06),.3),hh+(-.008,-.105,-.034),(1,1,1),aim((0,-.7,-1)),radius1=.017,radius2=.004,depth=.045)
    for s in(-1,1): ball(k,Q.mat('ew',(1,1,1),.3),hh+(s*.036,-.028,.012),.016); ball(k,Q.mat('eb',(.03,.03,.03),.2),hh+(s*.045,-.038,.012),.009); ball(k,m,w+np.array((s*(r+.05),.02,.08)),(.035,.13,.075),(.35,0,0))
def armour(k):
    a=Q.mat('steel2',(.70,.73,.78),.22,1); d=Q.mat('steel3',(.45,.48,.54),.28,1); T=k.T; c=(k.y>k.waist-.1)&(k.y<k.nky-.05)&~(k.wt('upperarm','lowerarm','wrist','metacarpal','finger')>.25); Q.mesh('plate',k.B(.40),k.sel(T,c),a,2,solid=.014)
    c=(k.y>k.crotch+.5)&(k.y<k.waist+.1)&~k.arm; Q.mesh('fauld',k.B(.34),k.sel(T,c),d,2,solid=.012)
    for i in range(3): Q.mesh(f'ring{i}',k.B(.46-.02*i),k.sel(T,(np.abs(k.y-(k.waist-.25-.62*i))<.22)&~k.arm),a,1,solid=.010)
    for s in('L','R'):
        g=1 if s=='L' else -1; q=k.h['upperarm01.'+s]; o=ball(k,a,k.bone('upperarm01.'+s,q+np.array((g*.32,.10,.05))),(.110,.110,.100)); ball(k,d,k.bone('lowerarm01.'+s,k.h['lowerarm01.'+s]),.064); ball(k,d,k.bone('lowerleg01.'+s,k.h['lowerleg01.'+s]+np.array((0,0,.35))),(.080,.072,.085))
    Q.prim('torus',a,k.bone('neck01',(0,k.nky+.12,.05)),(1,1,1.4),major_radius=.088,minor_radius=.020)
    Q.prim('cube',Q.mat('cr1',(.80,.12,.12),.5),chest(k,0,k.shy-1.3,.56),(.018,.008,.085)); Q.prim('cube',Q.mat('cr1',(.80,.12,.12),.5),chest(k,0,k.shy-1.05,.56),(.062,.008,.018))
def visor(k): # шолом, забрало насунулося на чоло
    a=Q.mat('steel2',(.70,.73,.78),.22,1); d=Q.mat('steel3',(.45,.48,.54),.28,1); c=head(k,0,.35,k.cz-.05); o=Q.prim('uv_sphere',a,c,(.112,.134,.140),k.hrot,segments=64,ring_count=40)
    bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm,geom=[q for q in bm.verts if (q.co.y<-.28 and q.co.z<.34) or q.co.z<-.86],context='VERTS'); bm.to_mesh(o.data); bm.free(); o.modifiers.new('s','SOLIDIFY').thickness=.05
    v=Q.prim('uv_sphere',d,head(k,0,1.02,k.cz+.30),(.108,.110,.060),(k.hrot[0]-.45,k.hrot[1],k.hrot[2]),segments=48,ring_count=24)
    for i in range(5): Q.prim('cube',Q.mat('slit',(.05,.05,.06),.5),head(k,(i-2)*.32,1.10,k.cz+1.36-.10*abs(i-2)),(.006,.010,.020),(k.hrot[0]-.45,0,k.hrot[2]))
    r=Q.mat('plume',(.86,.10,.14),.8,bump=1,scale=30,sheen=.4)
    for i in range(12): t=i/11; ball(k,r,head(k,0,1.75+.95*math.sin(t*2.2),k.cz-.1-2.4*t),(.024,.045,.045*(1-.45*t)+.01))
def boxes(k): # стос вищий за голову. Там, де стежать за настроєм, він нижчий
    p=np.array(k.bone('root',(0,k.waist+.4,k.c.front(k.waist+.4)+.3)))+np.array((.07,-.17,0)); tp=Q.mat('tape',(.88,.80,.62),.4); z=-.22 if Q.PORTRAIT else -.10; B_=[(.22,.16,.15),(.19,.15,.13),(.16,.13,.12)][:2 if Q.PORTRAIT else 3]; ink=Q.mat('ink',(.16,.11,.08),.8)
    for i,s in enumerate(B_):
        z+=s[2]; o=p+np.array(((-.03,.02,-.01)[i],0,z)); t=(.06,-.10,.14)[i]; Q.prim('cube',Q.mat(f'crt{i}',((.74,.55,.35),(.80,.62,.42),(.70,.50,.31))[i],.85,bump=.2,scale=14,vary=.06),o,s,(0,0,t),bevel=.006); Q.prim('cube',tp,o,(s[0]*.14,s[1]*1.012,s[2]*1.012),(0,0,t)); z+=s[2]
        for j in range(3): Q.prim('cube',ink,o+np.array((s[0]*(-.62+.10*j),-s[1]*1.02,-s[2]*.3)),(.007,.002,.020),(0,0,t))
def clipboard(k):
    p=hand(k,'L')+np.array((-.02,-.045,.075)); e=(-.45,.10,-.15); Q.prim('cube',Q.mat('cb',(.45,.28,.16),.6),p,(.085,.006,.115),e,bevel=.004); Q.prim('cube',Q.mat('paper',(.96,.96,.93),.8),p+np.array((0,.006,.003)),(.076,.003,.100),e); Q.prim('cube',Q.mat('clip',(.75,.76,.78),.25,1),p+np.array((0,-.052,.10)),(.030,.010,.012),e,bevel=.003)
def pen(k): p=hand(k,'R')+np.array((0,-.03,.03)); rod(k,Q.mat('pen',(.75,.10,.12),.3),p-np.array((.01,0,.03)),p+np.array((-.03,-.02,.11)),.008)
def curls(k): # пишні кучері
    m=Q.mat('curl',k.a['curl'],.6,bump=1,scale=45,sheen=.3,vary=.2); r=rnd(8)
    for i in range(95):
        t=r.uniform(0,2*math.pi); u=r.uniform(-.55,1); q=math.sqrt(1-u*u)*1.12; x,z=math.cos(t)*q,math.sin(t)*q
        if z>.15 and u<.62-.25*abs(x): continue
        ball(k,m,head(k,x*1.02,.45+u*1.22,k.cz+z*1.12),r.uniform(.027,.042))
def headset(k):
    m=Q.mat('hs',(.10,.10,.12),.3,coat=.4); Q.tube([head(k,math.cos(t)*1.18,.05+1.75*math.sin(t),k.midz+.25) for t in np.linspace(0,math.pi,14)],.013,m)
    for s in(-1,1): Q.prim('cylinder',m,head(k,s*1.16,-.12,k.midz+.25),(.046,.050,.020),(0,math.pi/2,k.hrot[2]),bevel=.006,vertices=32)
    Q.tube([head(k,1.16,-.25,k.midz+.4),head(k,1.10,-.80,k.midz+1.0),head(k,.55,-.95,k.midz+1.45)],.006,m); ball(k,m,head(k,.50,-.95,k.midz+1.48),(.016,.014,.014))
def selfie(k):
    p=hand(k,'L'); u=np.array((.30,-.62,.72)); u/=np.linalg.norm(u); rod(k,Q.mat('stk',(.14,.14,.16),.35),p-u*.07,p+u*.32,.009); q=p+u*.36; f=np.array(head(k,0,-.2,k.midz+1)); d=(f-q)/np.linalg.norm(f-q); e=aim(d); Q.prim('cube',Q.mat('phc',(.95,.35,.60),.3,coat=.4),q,(.085,.044,.007),e,bevel=.005); Q.prim('cube',Q.mat('screen',(.55,.80,1),.4,emit=2),q+d*.008,(.078,.038,.001),e)
def long_scarf(k):
    m=Q.mat('lsc',k.a['wrap'],.9,bump=.8,scale=22,stretch=(1,1,3),sheen=.4)
    for i in range(2): Q.prim('torus',m,k.bone('neck01',(0,k.nky-.30+.22*i,.16)),(1,1.06,1.25),(.12-.2*i,.10*(1-2*i),0),major_radius=.082,minor_radius=.030)
    y=np.linspace(k.nky-1.0,k.waist-.6,7); pts=[np.array(k.bone('spine01' if yy>k.shy-2 else 'spine04',(.85,yy,k.c.front(yy,.85)+.34))) for yy in y]
    for a_,b_ in zip(pts,pts[1:]):
        for u in(0,.25,.5,.75): o=a_*(1-u)+b_*u; Q.prim('cube',m,o,(.050,.012,.034),bevel=.011)
def blueprint(k): # креслення догори дриґом
    a_,b_=hand(k,'R'),hand(k,'L'); c=(a_+b_)/2+np.array((0,-.035,.10)); w=abs(b_[0]-a_[0])/2+.05; m=Q.mat('bp',(.16,.34,.66),.7); l=Q.mat('bpl',(.90,.95,1),.7); e=(-.18,0,0)
    Q.prim('cube',m,c,(w,.004,.155),e); f=c+np.array((0,-.007,0)) # спершу дах, униз ногами
    for x0,z0,x1,z1 in((-.10,.08,.10,.08),(-.10,.08,-.10,-.05),(.10,.08,.10,-.05),(-.12,-.05,.12,-.05),(-.12,-.05,0,-.12),(.12,-.05,0,-.12),(-.03,.08,-.03,.03),(.03,.08,.03,.03),(-.03,.03,.03,.03),(-.07,.0,-.04,.0),(.04,.0,.07,.0),(-.07,-.03,-.04,-.03),(.04,-.03,.07,-.03)): rod(k,l,f+np.array((x0,z0*.18,z0)),f+np.array((x1,z1*.18,z1)),.0035,n=6)
def pearls(k):
    m=Q.mat('pearl',(.96,.94,.90),.2,coat=.6)
    for i in range(17): t=math.pi*(i/16); x=math.cos(t)*.72; y=k.nky+.10-math.sin(t)*.95; ball(k,m,k.bone('spine01',(x,y,k.c.front(y,x)+.26)),.0125)
def earrings(k):
    for s in(-1,1): ball(k,Q.mat('gold',(.95,.70,.22),.18,1),head(k,s*.92,-.62,k.midz+.15),(.012,.012,.022))
def liftman_cap(k):
    m=Q.mat('kepi',k.a['top'],.7,bump=.3,scale=20,sheen=.3); g=Q.mat('gold',(.95,.70,.22),.18,1); c=np.array(head(k,0,.92,k.cz)); up=np.array(head(k,0,1.92,k.cz))-c; up/=np.linalg.norm(up)
    Q.prim('cylinder',m,c+up*.035,(1,1.2,1),k.hrot,radius=.100,depth=.095,vertices=48,bevel=.006); Q.prim('torus',g,c+up*.004,(1,1.2,1),k.hrot,major_radius=.101,minor_radius=.008); Q.prim('torus',g,c+up*.080,(1,1.2,1),k.hrot,major_radius=.098,minor_radius=.005)
    Q.prim('cylinder',Q.mat('visor2',(.05,.05,.06),.2,coat=.6),head(k,0,.84,k.cz+1.05),(.080,.070,.005),(k.hrot[0]+.18,0,k.hrot[2]),vertices=40,bevel=.002); ball(k,g,c+up*.040+np.array((0,-.122,0)),(.020,.006,.020))
def uniform(k): # два ряди ґудзиків, погони, лампаси
    g=Q.mat('gold',(.95,.70,.22),.18,1)
    for i in range(5):
        for s in(-1,1): y=k.shy-.7-i*.85; ball(k,g,chest(k,s*(.62-.05*i),y,.34),(.015,.008,.015))
    for s in('L','R'):
        w=1 if s=='L' else -1; q=k.h['upperarm01.'+s]; o=np.array(k.bone('spine01',(w*(k.c.shx+.15),k.shy+.62,-.05))); Q.prim('cube',g,o,(.058,.036,.008),(0,w*.28,0),bevel=.004)
        for i in range(6): t=i/5*math.pi-math.pi/2; rod(k,g,o+np.array((w*.05,math.sin(t)*.036,-.012)),o+np.array((w*.062,math.sin(t)*.042,-.050)),.005,n=8)
    Q.prim('torus',g,k.bone('neck01',(0,k.nky-.02,.05)),(1,1.05,1.2),(.15,0,0),major_radius=.078,minor_radius=.008)
