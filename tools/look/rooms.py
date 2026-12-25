"""Коридори: окремо рівне денне світло, лампа, світло з ліфта, низьке й високе сонце."""
import sys
from people import *
import people, os
from paths import WORK
def noise_col(m,c1,c2,scale=6,rough=.8,bump=.2,bscale=60,coords='Object',detail=6,bd=.004):
    nt=m.node_tree; b=nt.nodes['Principled BSDF']; tc=nt.nodes.new('ShaderNodeTexCoord'); n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=detail
    r=nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.35; r.color_ramp.elements[1].position=.68
    for e,c in zip(r.color_ramp.elements,(c1,c2)): e.color=(*[q**2.2 for q in c],1)
    nt.links.new(tc.outputs[coords],n.inputs['Vector']); nt.links.new(n.outputs[0],r.inputs[0]); nt.links.new(r.outputs[0],b.inputs['Base Color'])
    n2=nt.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value=bscale; bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=bump; bp.inputs['Distance'].default_value=bd
    nt.links.new(tc.outputs[coords],n2.inputs['Vector']); nt.links.new(n2.outputs[0],bp.inputs['Height']); nt.links.new(bp.outputs[0],b.inputs['Normal']); b.inputs['Roughness'].default_value=rough
    return m
def newmat(n):
    m=bpy.data.materials.new(n); m.use_nodes=True; return m
def plaster(n,c,rough=.85,k=.06): return noise_col(newmat(n),[q*(1-k) for q in c],[min(1,q*(1+k*.5)) for q in c],1.6,rough,.35,45,bd=.006)
def wood(n,c,rough=.45,ax=(9,1,.6)):
    m=newmat(n); nt=m.node_tree; b=nt.nodes['Principled BSDF']; tc=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=ax
    w=nt.nodes.new('ShaderNodeTexNoise'); w.inputs['Scale'].default_value=5; w.inputs['Detail'].default_value=8; w.inputs['Distortion'].default_value=1.4
    r=nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.3; r.color_ramp.elements[1].position=.72
    r.color_ramp.elements[0].color=(*[(q*.62)**2.2 for q in c],1); r.color_ramp.elements[1].color=(*[min(1,q*1.12)**2.2 for q in c],1)
    nt.links.new(tc.outputs['Object'],mp.inputs[0]); nt.links.new(mp.outputs[0],w.inputs['Vector']); nt.links.new(w.outputs[0],r.inputs[0]); nt.links.new(r.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=rough; b.inputs['Coat Weight'].default_value=.15
    bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.3; bp.inputs['Distance'].default_value=.002; nt.links.new(w.outputs[0],bp.inputs['Height']); nt.links.new(bp.outputs[0],b.inputs['Normal']); return m
def tiles(n,c1,c2,size,rough=.25,mortar=(.45,.44,.42),checker=True):
    m=newmat(n); nt=m.node_tree; b=nt.nodes['Principled BSDF']; tc=nt.nodes.new('ShaderNodeTexCoord'); ch=nt.nodes.new('ShaderNodeTexBrick'); ch.offset=0; ch.squash=1
    ch.inputs['Scale'].default_value=1; ch.inputs['Brick Width'].default_value=size; ch.inputs['Row Height'].default_value=size; ch.inputs['Mortar Size'].default_value=.006
    ch.inputs['Color1'].default_value=(*[q**2.2 for q in c1],1); ch.inputs['Color2'].default_value=(*[q**2.2 for q in c2],1); ch.inputs['Mortar'].default_value=(*[q**2.2 for q in mortar],1)
    nz=nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value=140; mx=nt.nodes.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='OVERLAY'; mx.inputs[0].default_value=.45
    nt.links.new(tc.outputs['Object'],ch.inputs['Vector']); nt.links.new(tc.outputs['Object'],nz.inputs['Vector']); nt.links.new(ch.outputs[0],mx.inputs[6]); nt.links.new(nz.outputs[0],mx.inputs[7]); nt.links.new(mx.outputs[2],b.inputs['Base Color']); b.inputs['Roughness'].default_value=rough; return m
def plain(n,c,rough=.5,metal=0,coat=0,emit=0): 
    m=newmat(n); b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*[q**2.2 for q in c],1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal; b.inputs['Coat Weight'].default_value=coat
    if emit: b.inputs['Emission Color'].default_value=(*[q**2.2 for q in c],1); b.inputs['Emission Strength'].default_value=emit
    return m
def box(m,x0,x1,y0,y1,z0,z1,bev=0):
    o=prim('cube',m,((x0+x1)/2,(y0+y1)/2,(z0+z1)/2),((x1-x0)/2,(y1-y0)/2,(z1-z0)/2),parent=False)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o; bpy.ops.object.transform_apply(location=False,scale=True,rotation=False)
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=3
    return o
def cyl(m,p,r,d,rotv=(0,0,0),v=24,bev=0):
    return prim('cylinder',m,p,(1,1,1),rotv,radius=r,depth=d,vertices=v,parent=False,bevel=bev)
H=2.55; DEP=1.7; L=-14.5  # x: 0 - край шахти, далі ліворуч мінус; y: 0 - передній край, + углиб
PAINT={2:(.36,.55,.50),3:(.42,.53,.64),4:(.66,.52,.36),5:(.50,.58,.42),6:(.55,.50,.60),7:(.40,.58,.62),8:(.64,.45,.42),1:(.44,.54,.58)}
DOORS={2:((.45,.27,.15),(.30,.20,.16)),3:((.33,.18,.20),(.50,.34,.20)),4:((.26,.33,.38),(.42,.25,.14)),5:((.48,.30,.17),(.28,.18,.13)),6:((.24,.30,.26),(.46,.29,.18)),7:((.42,.24,.13),(.34,.35,.38)),8:((.29,.19,.14),(.45,.28,.17))}
def door(x,c,num,style):
    w=.92; h=2.08; yb=DEP
    fr=wood('frame',[min(1,q*1.35) for q in c]); lf=wood('leaf',c)
    for a,b in((x-w/2-.07,x-w/2),(x+w/2,x+w/2+.07)): box(fr,a,b,yb-.05,yb+.02,0,h,.004)
    box(fr,x-w/2-.07,x+w/2+.07,yb-.05,yb+.02,h,h+.07,.008)
    box(lf,x-w/2,x+w/2,yb-.02,yb+.02,0.01,h)
    if style==0:
        for z0,z1 in((.16,.82),(1.0,1.92)): 
            box(lf,x-w/2+.12,x+w/2-.12,yb-.040,yb-.015,z0,z1,.018); box(fr,x-w/2+.17,x+w/2-.17,yb-.046,yb-.03,z0+.05,z1-.05,.012)
    elif style==1: # оббивка дерматином
        lt=plain('derm',[q*.75 for q in c],.38,coat=.2); box(lt,x-w/2+.02,x+w/2-.02,yb-.075,yb-.01,.04,h-.03,.045)
        st=plain('stud',(.85,.70,.40),.25,1)
        for i in range(4):
            for j in range(8): prim('uv_sphere',st,(x-w/2+.16+i*.2+(.1 if j%2 else 0),yb-.078,.22+j*.24),(.012,)*3,parent=False,segments=8,ring_count=6)
    else:
        for z in np.arange(.2,2.0,.2): box(plain('gr',[q*.4 for q in c],.6),x-w/2+.05,x+w/2-.05,yb-.024,yb-.018,z,z+.012)
    br=plain('br',(.80,.66,.38),.22,1); box(br,x+w/2-.13,x+w/2-.08,yb-.055,yb-.02,.95,1.15,.006); cyl(br,(x+w/2-.15,yb-.085,1.06),.011,.13,(0,math.pi/2,0)); cyl(br,(x,yb-.045,1.52),.016,.02,(math.pi/2,0,0))
    box(plain('num',(.92,.90,.82),.3),x-.06,x+.06,yb-.05,yb-.03,1.68,1.75,.004); box(plain('num2',(.15,.18,.3),.4),x-.03,x+.03,yb-.053,yb-.05,1.695,1.735)
    box(plain('mat',[.25,.17,.13],.95),x-.36,x+.36,yb-.55,yb-.12,0,.018,.005); box(plain('bell',(.95,.95,.93),.3),x+w/2+.12,x+w/2+.18,yb-.03,yb,1.32,1.43,.008)
def panel(x):  # щиток
    g=plain('pn',(.62,.66,.68),.45); box(g,x-.36,x+.36,DEP-.05,DEP+.01,.85,1.95,.01)
    for sx in(-1,1): box(g,x+sx*.18-.165,x+sx*.18+.165,DEP-.062,DEP-.045,.89,1.91,.006); box(plain('gl',(.12,.15,.18),.1),x+sx*.18-.09,x+sx*.18+.09,DEP-.067,DEP-.06,1.55,1.75); 
    box(plain('warn',(.95,.78,.12),.5),x-.24,x-.12,DEP-.066,DEP-.06,1.1,1.21)
def radiator(x):
    m=plain('rad',(.88,.87,.82),.35,coat=.2)
    for i in range(9): box(m,x+i*.085,x+i*.085+.068,DEP-.16,DEP-.04,.12,.66,.028)
    cyl(m,(x-.02,DEP-.1,1.6),.018,2.4)
def plant(x):
    prim('cone',plain('pot',(.66,.36,.24),.7),(x,1.22,.17),(1,1,1),parent=False,radius1=.13,radius2=.19,depth=.34,vertices=32)
    cyl(plain('soil',(.16,.11,.08),.95),(x,1.22,.33),.165,.03); lf=noise_col(newmat('leaf'),(.10,.26,.09),(.24,.46,.16),14,.4,.2,30); rng=np.random.default_rng(int(abs(x)*10))
    for i in range(34):
        a=rng.uniform(0,6.28); t=rng.uniform(.25,1.0); ln=rng.uniform(.35,.62); pts=[(x,1.22,.34)]; 
        for q in(.4,.75,1.): pts.append((x+math.cos(a)*ln*q*t,1.22+math.sin(a)*ln*q*t*.8,.34+ln*1.75*q*(1-.42*t*q)))
        me=bpy.data.meshes.new('l'); wd=.032; px,py=-math.sin(a)*wd,math.cos(a)*wd; vs=[]
        for p,k in zip(pts,(.35,1,.8,.05)): vs+= [(p[0]-px*k,p[1]-py*k,p[2]),(p[0]+px*k,p[1]+py*k,p[2])]
        me.from_pydata(vs,[],[(2*j,2*j+1,2*j+3,2*j+2) for j in range(3)]); me.materials.append(lf); o=link(bpy.data.objects.new('l',me)); s=o.modifiers.new('u','SUBSURF'); s.levels=s.render_levels=2
        for p in me.polygons: p.use_smooth=True
def bike(x,c):
    fr=plain('bf',c,.25,.3,coat=.6); bl=plain('tyre',(.05,.05,.055),.7); st=plain('st',(.75,.76,.78),.2,1); y=DEP-.28
    for dx in(-.52,.52):
        prim('torus',bl,(x+dx,y,.335),(1,1,1),(math.pi/2,0,0),parent=False,major_radius=.315,minor_radius=.02,major_segments=48); prim('torus',st,(x+dx,y,.335),(1,1,1),(math.pi/2,0,0),parent=False,major_radius=.292,minor_radius=.008,major_segments=48); cyl(st,(x+dx,y,.335),.025,.09,(math.pi/2,0,0))
        for k in range(12): a=k*math.pi/6; tube([(x+dx,y,.335),(x+dx+.145*math.cos(a),y,.335+.145*math.sin(a)),(x+dx+.29*math.cos(a),y,.335+.29*math.sin(a))],.0022,st,False)
    P=lambda *q: tube([(x+a,y,b) for a,b in q],.016,fr,False)
    P((-.52,.335),(-.3,.32),(-.08,.30)); P((-.08,.30),(-.13,.5),(-.2,.78)); P((-.2,.74),(.1,.75),(.36,.76)); P((-.08,.30),(.14,.52),(.37,.72)); P((-.52,.335),(-.36,.54),(-.2,.74)); P((.52,.335),(.44,.55),(.35,.86))
    tube([(x+.35,y-.0,.86),(x+.34,y,.96),(x+.36,y-.22,1.0)],.012,st,False); tube([(x+.35,y,.90),(x+.34,y,.96),(x+.36,y+.2,1.0)],.012,st,False); box(plain('seat',(.07,.06,.06),.5),x-.34,x-.08,y-.07,y+.07,.83,.88,.025); cyl(st,(x-.08,y-.05,.30),.075,.012,(math.pi/2,0,0))
def mailbox(x):
    m=plain('mb',(.30,.42,.54),.38,.2,coat=.2); lk=plain('lk',(.8,.8,.8),.25,1)
    for i in range(4):
        for j in range(3): X_=x+i*.29; Zz=1.02+j*.25; box(m,X_,X_+.275,DEP-.2,DEP,Zz,Zz+.235,.008); box(plain('sl',(.06,.08,.1),.8),X_+.05,X_+.225,DEP-.205,DEP-.198,Zz+.17,Zz+.185); cyl(lk,(X_+.225,DEP-.2,Zz+.08),.011,.012,(math.pi/2,0,0))
    box(plain('paper',(.93,.91,.85),.8),x+.36,x+.42,DEP-.24,DEP-.19,1.42,1.5)
def notice(x):
    box(wood('cork',(.55,.40,.25),.8),x-.38,x+.38,DEP-.03,DEP,1.15,1.75,.008); rng=np.random.default_rng(4)
    for i,(dx,dz,w,h_,c) in enumerate(((-.2,.1,.22,.30,(.95,.94,.9)),(.08,.13,.2,.26,(.97,.92,.70)),(.25,-.12,.18,.22,(.9,.93,.97)),(-.05,-.15,.2,.2,(.95,.85,.82)))): 
        box(plain(f'pp{i}',c,.85),x+dx-w/2,x+dx+w/2,DEP-.036,DEP-.031,1.45+dz-h_/2,1.45+dz+h_/2)
        for q in range(4): box(plain('tx',(.35,.36,.4),.9),x+dx-w/2+.03,x+dx+w/2-.03-.03*(q%2),DEP-.038,DEP-.0365,1.45+dz+h_/2-.06-q*.045,1.45+dz+h_/2-.05-q*.045)
def entrance(x):
    al=plain('al',(.30,.32,.35),.35,.8); gl=newmat('gls'); b=gl.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(.62,.74,.84,1); b.inputs['Emission Color'].default_value=(.62,.78,.95,1); b.inputs['Emission Strength'].default_value=.55; b.inputs['Roughness'].default_value=.06
    w=1.7; box(gl,x-w/2,x+w/2,DEP-.01,DEP+.01,.05,2.2)
    for q in(x-w/2,x,x+w/2): box(al,q-.045,q+.045,DEP-.06,DEP+.02,0,2.26,.008)
    for z in(.0,1.0,2.18): box(al,x-w/2,x+w/2,DEP-.05,DEP+.02,z,z+.09,.006)
    st=plain('hs',(.85,.86,.88),.18,1)
    for d in(-.12,.12): cyl(st,(x+d,DEP-.12,1.1),.016,.55)
    box(plain('dm',(.13,.12,.12),.95),x-.8,x+.8,DEP-1.1,DEP-.15,0,.02)
def room(f):
    pc=PAINT[f]; white=plaster('white',(.90,.885,.85)); paint=plaster('paint',pc,.42,.05)
    box(white,L,.3,DEP,DEP+.2,1.42,H); box(paint,L,.3,DEP-.004,DEP+.2,0,1.42); box(plain('band',[q*.55 for q in pc],.5),L,.3,DEP-.007,DEP,1.41,1.435)
    fl=tiles('floor',(.63,.60,.55),(.70,.67,.61),.30,.20) if f>1 else tiles('floor',(.55,.52,.49),(.74,.71,.66),.40,.14)
    box(fl,L,.3,-.2,DEP+.1,-.2,0); box(white,L,.3,-.2,DEP+.1,H,H+.2); box(plain('plinth',[q*.62 for q in pc],.4),L,.3,DEP-.02,DEP,0,.10,.004)
    # кнопка виклику біля шахти
    st=plain('steel',(.78,.79,.80),.28,1); box(st,-.44,-.30,DEP-.03,DEP,.98,1.28,.006); cyl(plain('btnl',(1,.62,.2),.3,emit=2.2),(-.37,DEP-.035,1.18),.022,.012,(math.pi/2,0,0)); cyl(st,(-.37,DEP-.035,1.08),.022,.012,(math.pi/2,0,0))
    cyl(plain('pipe',(.86,.85,.80),.4),(-.78,DEP-.05,H/2),.03,H); cyl(plain('pipe',(.86,.85,.80),.4),(-.88,DEP-.05,H/2),.02,H)
    fx=plain('fix',(.93,.93,.90),.4)
    for x in LAMPS: box(fx,x-.34,x+.34,.60,.86,H-.055,H,.02)
    if f==1:
        mailbox(-2.35); notice(-3.1); entrance(-5.1); plant(-3.75); door(-7.6,(.32,.36,.40),0,2); plant(-6.4); notice(-9); radiator(-10.6); entrance(-12.6); 
    else:
        d1,d2=DOORS[f]; v=(f-2)%4; sty=[(0,1),(1,2),(2,0),(1,0)][v]
        door(-1.75,d1,1,sty[0]); door(-4.55,d2,2,sty[1])
        [lambda: bike(-3.12,(.62,.16,.14)),lambda: panel(-3.15),lambda: plant(-3.1),lambda: radiator(-3.5)][v]()
        panel(-6.1) if v!=1 else plant(-6.2); door(-7.8,d1,3,sty[1]); [lambda: plant(-9.2),lambda: bike(-9.4,(.18,.32,.5)),lambda: radiator(-9.6),lambda: plant(-9.1)][v](); door(-11,d2,4,sty[0]); panel(-12.6)
LAMPS=(-2.0,-6.2,-10.4)
PX=76 # пікселів на метр переднього плану
def rs(o): o.hide_render=False
def bake(f,layers,spp,decor=None,folder='rooms'):
    reset(); people._mats.clear(); room(f)
    if decor: decor(f)  # святкові прикраси, див. newyear.py
    RW,RH=int(13.2*PX),int(H*PX); D_=13.0
    s,co=setup(RW,RH,1,spp); s.render.film_transparent=False; s.cycles.max_bounces=6
    C=co.data; C.type='PERSP'; C.sensor_fit='HORIZONTAL'; C.sensor_width=36; C.lens=36*D_/13.2; cxx=-2.6
    co.location=(cxx,-D_,1.42); co.rotation_euler=(math.pi/2,0,0); C.shift_x=(-6.6-cxx)/13.2; C.shift_y=(H/2-1.42)/13.2
    lamps=[]
    for x in LAMPS:
        l=area('lamp',(x,.73,H-.07),(x,.73,0),46,.5,(1,.80,.56)); l.data.shape='RECTANGLE'; l.data.size_y=.2; lamps.append(l)
    side=area('side',(.28,.85,1.15),(-3,.95,1.0),52,1.1); side.data.shape='RECTANGLE'; side.data.size_y=2.1
    suns=[]
    # вікна сходової клітки - рама, крізь яку падає сонце. Стоїть перед розрізом, камера її не бачить
    gm=plain('gobo',(.1,.1,.1)); gob=[]
    for k in range(6):
        x=-1.2-k*3.1
        for a,b,c_,d in((x-1.9,x-.62,-1,4),(x+.62,x+1.2,-1,4),(x-.62,x+.62,-1,1.0),(x-.62,x+.62,2.35,4),(x-.03,x+.03,1.0,2.35),(x-.62,x+.62,1.75,1.80)):
            o=box(gm,a,b,-1.0,-.97,c_,d); o.visible_camera=False; gob.append(o)
    os.makedirs(WORK+'out/'+folder,exist_ok=True)
    def sun(e,col,elev,az):
        l=bpy.data.lights.new('sun','SUN'); l.energy=e; l.angle=.03; l.color=col; o=link(bpy.data.objects.new('sun',l)); d=Vector((math.cos(elev)*math.sin(az),math.cos(elev)*math.cos(az),-math.sin(elev))); o.rotation_euler=d.to_track_quat('-Z','Y').to_euler(); return o
    lo=sun(5,(1,1,1),math.radians(13),math.radians(52)); hi=sun(5,(1,1,1),math.radians(30),math.radians(30))
    em=[m for m in bpy.data.materials if m.name.startswith(('btnl','gls'))]
    for ly in layers:
        world(.95 if ly=='amb' else 0,(.93,.96,1))
        for l in lamps: l.hide_render=ly!='lamp'
        side.hide_render=ly!='side'; lo.hide_render=ly!='low'; hi.hide_render=ly!='high'
        for o in gob: o.hide_render=ly not in('low','high')
        for m in em: m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value=(2.2 if m.name[0]=='b' else .55) if ly=='amb' else 0
        for m in bpy.data.materials:
            if m.name.startswith('bulb'): m.node_tree.nodes['power'].inputs[0].default_value=float(ly=='gl'+m.name[4])  # лампочки гірлянди: дві групи, gl0 і gl1
        s.render.filepath=WORK+f'out/{folder}/{f}-{ly}.png'; bpy.ops.render.render(write_still=True)
if __name__=='__main__':
    for f in map(int,sys.argv[1].split(',')): bake(f,sys.argv[2].split(','),int(sys.argv[3]))
