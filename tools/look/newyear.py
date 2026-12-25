"""Новорічні прикраси: ті самі коридори й підвал, але з ялинкою, вінками та гірляндами.

Прикраси стоять у тій самій сцені, тому світло лампи, сонця й кабіни лягає на них так само, як на стіни.
Світло гірлянд - окремі шари gl0 і gl1: у грі вони по черзі світяться яскравіше.
"""
import sys, os
import rooms, lifts
from rooms import *
from paths import WORK
BULBS=((1,.62,.16),(1,.16,.10),(.20,.85,.25),(.20,.45,1))
STAR=(1,.78,.22)
RED=(.72,.07,.09); GOLD=(.90,.68,.25)

def bulb_mat(group,c):
    name=f"bulb{group}-{c}"
    if name in bpy.data.materials: return bpy.data.materials[name]
    m=plain(name,c,.25,coat=.5); nt=m.node_tree; b=nt.nodes['Principled BSDF']; lin=[q**2.2 for q in c]
    b.inputs['Emission Color'].default_value=(*lin,1)
    # Сама лампочка не біліє від яскравості, а стіни навколо освітлює сильно
    path=nt.nodes.new('ShaderNodeLightPath'); mix=nt.nodes.new('ShaderNodeMapRange'); mix.inputs['To Min'].default_value=75; mix.inputs['To Max'].default_value=1.5
    power=nt.nodes.new('ShaderNodeMath'); power.name='power'; power.operation='MULTIPLY'; power.inputs[0].default_value=0
    nt.links.new(path.outputs['Is Camera Ray'],mix.inputs['Value']); nt.links.new(mix.outputs[0],power.inputs[1]); nt.links.new(power.outputs[0],b.inputs['Emission Strength'])
    return m
_n=[0]
def bulb(p,r=.036):
    i=_n[0]; _n[0]+=1; prim('ico_sphere',bulb_mat(i%2,BULBS[(i//2+i)%4]),p,(1,1,1.25),parent=False,radius=r,subdivisions=2)
def ball(p,r,c):
    prim('uv_sphere',plain('ball',c,.16,.55,coat=.8),p,parent=False,radius=r,segments=20,ring_count=12)
def fir(n='fir'): return noise_col(newmat(n),(.045,.17,.075),(.13,.34,.14),9,.65,.1,30)
def needles(m,pts,dirs,ln,wd,rng):
    """Хвоя: тонкі трикутники з точок pts у напрямках dirs"""
    pts=np.asarray(pts); d=np.asarray(dirs); d=d/np.linalg.norm(d,axis=1,keepdims=True); side=np.cross(d,rng.normal(size=d.shape)); side/=np.linalg.norm(side,axis=1,keepdims=True)
    ln=ln*rng.uniform(.6,1.15,(len(d),1)); v=np.stack([pts-side*wd,pts+side*wd,pts+d*ln],1).reshape(-1,3)
    me=bpy.data.meshes.new('n'); me.from_pydata(v.tolist(),[],[(i,i+1,i+2) for i in range(0,len(v),3)]); me.materials.append(m); return link(bpy.data.objects.new('n',me))
def rope(m,pts,r,per,rng):
    """Хвойна гірлянда вздовж ламаної"""
    pts=np.asarray(pts,float); seg=np.linalg.norm(np.diff(pts,axis=0),axis=1); at=np.r_[0,np.cumsum(seg)]; n=int(at[-1]*per); q=rng.uniform(0,at[-1],n)
    P=np.stack([np.interp(q,at,pts[:,k]) for k in range(3)],1); needles(m,P,rng.normal(size=(n,3)),r,.007,rng)

def swags(rng):
    """Гірлянда під стелею біля самого краю: її видно над чергою"""
    m=fir('swag'); y=.12; step=1.32; pts=[]
    for k in range(11):
        x0=.12-k*step
        for t in np.linspace(0,1,14)[:-1]: pts.append((x0-t*step,y,H-.05-.17*4*t*(1-t)))
        ball((x0,y-.05,H-.09),.065,RED if k%2 else GOLD)
        for i in range(7):
            t=(i+.5)/7; bulb((x0-t*step,y-.06,H-.09-.17*4*t*(1-t)+(.02 if i%2 else -.02)),.034)
    rope(m,pts,.085,900,rng)
def bow(x,y,z,k=1):
    m=plain('bow',RED,.35,coat=.3)
    for s in(-1,1):
        prim('uv_sphere',m,(x+s*.062*k,y,z+.012*k),(.062*k,.022*k,.04*k),(0,s*.35,0),parent=False,segments=14,ring_count=8)
        prim('cube',m,(x+s*.035*k,y+.005,z-.075*k),(.018*k,.006,.065*k),(0,s*.28,0),parent=False)
    prim('uv_sphere',m,(x,y-.01,z),(.024*k,)*3,parent=False,segments=10,ring_count=6)
def wreath(x,rng,z=1.50):
    a=np.linspace(0,2*math.pi,40); r=.20; y=DEP-.11
    rope(fir('wr'),[(x+r*math.cos(q),y,z+r*math.sin(q)) for q in a],.085,1500,rng); bow(x,y-.07,z-r,1.15)
    for i in range(7):
        q=math.pi*(-.25+i*1.5/6); p=(x+r*math.cos(q),y-.06,z+r*math.sin(q))
        bulb(p,.024) if i%2 else ball(p,.032,GOLD)
def gift(x,y,w,h,c,rb,z=0):
    m=plain('gift',c,.45,coat=.2); r=plain('rib',rb,.3,coat=.4); box(m,x-w/2,x+w/2,y-w/2,y+w/2,z,z+h,.008)
    box(r,x-.022,x+.022,y-w/2-.004,y+w/2+.004,z-.0,z+h+.004); box(r,x-w/2-.004,x+w/2+.004,y-.022,y+.022,z,z+h+.004)
    for s in(-1,1): prim('uv_sphere',r,(x+s*.04,y-.02,z+h+.03),(.045,.02,.03),(0,s*.5,0),parent=False,segments=12,ring_count=8)
def tree(x,y,h,rng,r=None,star=True,z0=0):
    r=r or h*.29; m=fir('tree'); wd=plain('trunk',(.28,.18,.11),.9); base=z0+h*.13; cyl(wd,(x,y,z0+h*.12),.028*h,h*.24)
    P=[];D=[]; tiers=int(9+h*4)
    for i in range(tiers):
        t=i/(tiers-1); z=base+(h-h*.13-.04)*t**.92; R=r*(1-t)**.85+.03
        k=max(5,int(17*(1-t)+5)); a0=rng.uniform(0,6.28)
        for j in range(k):
            a=a0+j*2*math.pi/k+rng.uniform(-.12,.12); L_=R*rng.uniform(.86,1.1); n=int(34+150*L_)
            q=rng.uniform(.05,1,n); drop=.34*L_*q-.10*L_*q*q
            P.append(np.stack([x+math.cos(a)*L_*q,y+math.sin(a)*L_*q,z-drop+.02],1)); d=rng.normal(size=(n,3))*.75; d+=np.array([math.cos(a),math.sin(a),-.05])*.9; D.append(d)
    needles(m,np.concatenate(P),np.concatenate(D),.055+.022*h,.005+.0022*h,rng)
    ga=2.399963; nb=int(26*h)
    for i in range(nb*2):  # спіраллю: лампочки й кулі, лише з боку глядача
        t=(i+.7)/(nb*2); z=base+(h-h*.13)*t*.93-.03*h; R=(r*(1-t)**.85+.03)*1.0; a=i*ga
        if math.sin(a)>.35: continue
        p=(x+math.cos(a)*R,y+math.sin(a)*R-.01,z-.22*R)
        bulb(p,.020+.008*h) if i%5<3 else ball(p,.026+.013*h,(RED,GOLD,(.80,.83,.88))[i%3])
    if star:
        v=[];c=(x,y-.02,z0+h+.03);s=.05+.045*h
        for i in range(10): q=math.pi/2+i*math.pi/5; rr=s if i%2==0 else s*.45; v.append((c[0]+math.cos(q)*rr,c[1],c[2]+math.sin(q)*rr))
        v+=[(c[0],c[1]-.03,c[2]),(c[0],c[1]+.03,c[2])]; me=bpy.data.meshes.new('st'); me.from_pydata(v,[],[(i,(i+1)%10,10) for i in range(10)]+[((i+1)%10,i,11) for i in range(10)]); me.materials.append(bulb_mat(0,STAR)); link(bpy.data.objects.new('st',me))
def sled(x):
    w=wood('sled',(.72,.48,.25),.5,(1,9,1)); st=plain('run',(.62,.12,.11),.35,.4); y=DEP-.16
    for s in(-1,1): tube([(x+s*.15,y+.03,.02),(x+s*.15,y+.03,.5),(x+s*.15,y+.03,.92),(x+s*.15,y-.05,1.03),(x+s*.15,y-.13,1.0)],.014,st,False)
    for i in range(4): q=-.12+i*.08; box(w,x+q-.03,x+q+.03,y-.045,y-.02,.10,.90,.006)
    for z in(.2,.75): box(w,x-.16,x+.16,y-.02,y,z,z+.05)
    bow(x,y-.07,.80,1.1)
def skis(x):
    for s,c in((-.07,(.16,.36,.66)),(.07,(.16,.36,.66))):
        m=plain('ski',c,.25,coat=.6); tube([(x+s,DEP-.22,.02),(x+s*.8,DEP-.14,.9),(x+s*.6,DEP-.07,1.72),(x+s*.6,DEP-.12,1.86)],.026,m,False)
    st=plain('pole',(.80,.81,.83),.25,1)
    for s in(-.19,.19): tube([(x+s,DEP-.2,.02),(x+s*.8,DEP-.12,.7),(x+s*.7,DEP-.07,1.3)],.010,st,False); cyl(plain('grip',(.08,.08,.09),.6),(x+s*.7,DEP-.07,1.32),.019,.12)
def snowflakes(x):
    m=plain('flake',(.97,.98,1),.8); rng=np.random.default_rng(8)
    for dx,z,r in((-.42,1.80,.17),(.40,1.62,.20),(-.40,1.30,.13),(.46,1.95,.11),(.38,.60,.13),(-.45,.55,.16)):
        for k in range(6):
            a=k*math.pi/3+.2; c,s=math.cos(a),math.sin(a); y=DEP-.03
            tube([(x+dx,y,z),(x+dx+c*r*.5,y,z+s*r*.5),(x+dx+c*r,y,z+s*r)],.011,m,False)
            for b in(-.7,.7): tube([(x+dx+c*r*.55,y,z+s*r*.55),(x+dx+c*r*.7+math.cos(a+b)*r*.12,y,z+s*r*.7+math.sin(a+b)*r*.12),(x+dx+c*r*.8+math.cos(a+b)*r*.26,y,z+s*r*.8+math.sin(a+b)*r*.26)],.008,m,False)

def decor(f):
    rng=np.random.default_rng(100+f); _n[0]=f; swags(rng)
    if f==1:
        tree(-2.78,1.02,2.06,rng); gift(-3.22,.72,.26,.22,(.16,.34,.62),GOLD); gift(-2.42,.62,.30,.20,RED,(.93,.92,.88)); gift(-2.12,.80,.20,.28,(.20,.46,.28),GOLD)
        wreath(-7.6,rng); snowflakes(-5.1); snowflakes(-12.6)
        return
    for x in(-1.75,-4.55,-7.8,-11): wreath(x,rng)
    v=(f-2)%4
    if v==0: gift(-3.62,DEP-.27,.24,.17,RED if f==2 else (.16,.34,.62),GOLD,.80); bow(-2.76,DEP-.36,.92,1.3)  # подарунок на багажнику велосипеда
    if v==1: sled(-2.52); gift(-3.15,1.25,.32,.24,(.20,.46,.28),GOLD) if f==7 else gift(-3.3,1.25,.28,.30,(.16,.34,.62),(.93,.92,.88))
    if v==2: gift(-2.62,1.05,.24,.20,RED,GOLD)
    if v==3: skis(-2.50); gift(-3.95,1.2,.26,.24,(.86,.62,.20),RED)

def room_swaps(f):
    """Ялинка стає на місце вазона, а в холі - на місце дошки оголошень"""
    plant,notice=rooms.plant,rooms.notice; rng=np.random.default_rng(50+f)
    def pot_tree(x):
        prim('cone',plain('pot',(.66,.36,.24),.7),(x,1.15,.14),(1,1,1),parent=False,radius1=.12,radius2=.17,depth=.28,vertices=32); tree(x,1.15,1.22,rng,z0=.14)
    rooms.plant=lambda x: pot_tree(x) if x==-3.1 else plant(x)
    rooms.notice=lambda x: None if x==-3.1 else notice(x)
    return lambda: (setattr(rooms,'plant',plant),setattr(rooms,'notice',notice))

def cellar(cx,x0,x1):
    """Кіт у ковпаку, уздовж полиці - гірлянда"""
    rng=np.random.default_rng(7); _n[0]=0; red=plain('hat',(.78,.07,.08),.8); wh=noise_col(newmat('fluff'),(.86,.86,.86),(1,1,1),40,.95,.9,90,bd=.01); hx,hy=cx-.12,.33
    prim('torus',wh,(hx,hy-.01,.503),(1,.8,1),(0,.10,0),parent=False,major_radius=.040,minor_radius=.016)
    for dx,dz,r in((0,.518,.040),(.006,.545,.033),(.016,.570,.026),(.032,.588,.020),(.050,.592,.015)): prim('uv_sphere',red,(hx+dx,hy-.01,dz),(r,r*.8,.024),parent=False,segments=20,ring_count=12)
    prim('uv_sphere',wh,(hx+.070,hy-.015,.582),(.019,)*3,parent=False,segments=14,ring_count=10)
    for q in(-1,1): prim('cone',bpy.data.materials['fur'],(hx+q*.074,hy+.01,.490),(.034,.018,.052),(0,math.radians(24*q),0),parent=False)  # вуха з-під ковпака
    pts=[]; n=int((x1-x0)/.55); st=(x1-x0)/n
    for k in range(n):
        for t in np.linspace(0,1,8)[:-1]: pts.append((x0+(k+t)*st,.33,.50-.05*4*t*(1-t)))
        for t in(.17,.5,.83): bulb((x0+(k+t)*st,.31,.49-.05*4*t*(1-t)),.017)
    rope(fir('c'),pts,.035,700,rng)

if __name__=='__main__':
    what,layers,spp=sys.argv[1].split(','),sys.argv[2].split(','),int(sys.argv[3])
    for w in what:
        if w=='base': lifts.basement(cellar,'ny-basement')
        elif w=='roof':  # ялинка на даху: світло дня й окремо вогники
            reset(); people._mats.clear(); tree(0,0,2.0,np.random.default_rng(1),r=.66); os.makedirs(WORK+'out/newyear',exist_ok=True)
            s,co=setup(240,360,2.4,40); co.location=(0,-10,1.08); co.rotation_euler=(math.pi/2,0,0); s.render.film_transparent=True
            sun=area('k',(-2,-4,4),(0,0,1),260,2)
            for ly in('amb','gl0','gl1'):
                world(.8 if ly=='amb' else 0,(.90,.95,1)); sun.hide_render=ly!='amb'
                for m in bpy.data.materials:
                    if m.name.startswith('bulb'): m.node_tree.nodes['power'].inputs[0].default_value=float(ly=='gl'+m.name[4])
                s.render.filepath=WORK+f'out/newyear/roof-{ly}.png'; bpy.ops.render.render(write_still=True)
        else:
            f=int(w); back=room_swaps(f); bake(f,layers,spp,decor,'newyear'); back()
