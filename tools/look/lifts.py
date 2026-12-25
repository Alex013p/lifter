import sys
from rooms import *
import rooms, os
from paths import WORK
PX=76; CH=2.36; CD=1.35
OUT=WORK+'out/lifts/'; os.makedirs(OUT,exist_ok=True)
def brushed(n,c,rough=.3,vert=True):
    m=newmat(n); nt=m.node_tree; b=nt.nodes['Principled BSDF']; b.inputs['Metallic'].default_value=1; tc=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(90,90,1.2) if vert else (1.2,90,90)
    w=nt.nodes.new('ShaderNodeTexNoise'); w.inputs['Scale'].default_value=2; w.inputs['Detail'].default_value=5; r=nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].color=(*[(q*.82)**2.2 for q in c],1); r.color_ramp.elements[1].color=(*[min(1,q*1.05)**2.2 for q in c],1)
    nt.links.new(tc.outputs['Object'],mp.inputs[0]); nt.links.new(mp.outputs[0],w.inputs['Vector']); nt.links.new(w.outputs[0],r.inputs[0]); nt.links.new(r.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=rough; return m
def glow(n,c,e): return plain(n,c,.4,emit=e)
def cab(brand,w):
    x0,x1=-w/2,w/2; T=.05
    def shell(back,sidem,floor,ceil):
        box(back,x0,x1,CD,CD+T,0,CH); box(sidem,x0-T,x0,0,CD,0,CH); box(sidem,x1,x1+T,0,CD,0,CH); box(floor,x0,x1,-.05,CD,-.05,.0); box(ceil,x0,x1,0,CD,CH-.02,CH+.05)
    lights=[]
    def strip(x,sx,y,sy,e,col): l=area('l',(x,y,CH-.05),(x,y,0),e,sx,col); l.data.shape='RECTANGLE'; l.data.size_y=sy; lights.append(l)
    n=max(2,round(w/.75)); pw=w/n; st=brushed('st',(.80,.81,.83),.25,False)
    def rail(m=st,z=.95): cyl(m,(0,CD-.09,z),.02,w-.3,(0,math.pi/2,0)); [cyl(m,(x0+.3+k*(w-.6)/2,CD-.045,z),.012,.09,(math.pi/2,0,0)) for k in range(3)]
    def cop(m,led):  # панель кнопок
        px=x1-.34; box(m,px-.11,px+.11,CD-.035,CD,.75,1.75,.006)
        for r in range(4):
            for c in range(2): cyl(led if (r,c)==(1,0) else st,(px-.045+c*.09,CD-.04,.95+r*.12),.024,.012,(math.pi/2,0,0))
        box(led,px-.06,px+.06,CD-.04,CD-.03,1.52,1.64)
    if brand=='sovlift':
        wd=wood('lam',(.60,.38,.20),.42); shell(wd,wd,noise_col(newmat('lino'),(.33,.22,.17),(.45,.31,.22),8,.6),plaster('c',(.78,.72,.58)))
        for k in range(1,n): box(plain('mol',(.30,.18,.09),.4),x0+k*pw-.012,x0+k*pw+.012,CD-.012,CD,0,CH)
        al=brushed('al',(.72,.68,.58),.4,False); box(al,x0,x1,CD-.012,CD,0,.22); box(al,x0,x1,CD-.02,CD,.92,.99,.004); cop(brushed('cp',(.70,.62,.42),.4),glow('gl',(1,.5,.15),3))
        box(plain('ad',(.88,.84,.72),.9),x0+.35,x0+.62,CD-.008,CD-.002,1.25,1.62); box(plain('adt',(.4,.2,.2),.9),x0+.39,x0+.58,CD-.010,CD-.007,1.52,1.56)
        box(glow('lp',(1,.80,.48),5),-.3,.3,.5,.75,CH-.07,CH-.03); strip(0,.6,.6,.25,95*w/3,(1,.78,.50))
    elif brand=='huinyan':
        g=brushed('galv',(.70,.74,.78),.38); shell(g,g,brushed('chk',(.42,.44,.46),.5,False),plain('c',(.80,.83,.85),.5))
        for k in range(int(w/.16)): cyl(g,(x0+.08+k*.16,CD-.0,CH/2),.022,CH,v=10)
        box(plain('yl',(.96,.75,.08),.45),x0,x1,CD-.04,CD-.02,.98,1.10); 
        for k in range(int(w/.2)): 
            o=box(plain('bk',(.08,.08,.08),.5),x0+.02+k*.2,x0+.10+k*.2,CD-.043,CD-.04,.98,1.10)
        cop(plain('cpp',(.15,.17,.2),.4),glow('gl',(.3,1,.4),3)); 
        for q in(-.28*w,.28*w): box(glow('lp',(.88,.95,1),6),q-.32,q+.32,.55,.68,CH-.05,CH-.02); strip(q,.6,.6,.15,34*w/3,(.84,.93,1))
    elif brand=='otis':
        wh=plain('wh',(.86,.89,.92),.28,coat=.4); mir=plain('mir',(.74,.80,.86),.12,.5,coat=1); shell(wh,brushed('sd',(.80,.83,.87),.24),noise_col(newmat('gran'),(.30,.33,.38),(.55,.58,.62),60,.15),plain('c',(.95,.96,.97),.3))
        box(mir,-.62 if w>2.6 else -.5,.62 if w>2.6 else .5,CD-.012,CD,.95,2.1,.004)
        for k in range(1,n): box(plain('gp',(.45,.5,.56),.3),x0+k*pw-.005,x0+k*pw+.005,CD-.004,CD,0,CH)
        rail(); cop(brushed('cp',(.72,.76,.82),.25),glow('gl',(.25,.65,1),4)); box(glow('bl',(.35,.68,1),1.4),x0,x1,CD-.02,CD,.04,.07)
        for q in(-.3*w,0,.3*w): box(glow('lp',(.93,.97,1),4),q-.22,q+.22,.3,1.05,CH-.04,CH-.02); strip(q,.45,.65,.75,13*w/3,(.90,.96,1))
    elif brand=='schindler':
        bk=plain('blk',(.13,.105,.115),.18,coat=.8); shell(bk,bk,noise_col(newmat('gr'),(.10,.09,.10),(.20,.17,.18),50,.10),plain('c',(.15,.13,.14),.3))
        cu=brushed('cu',(.70,.52,.46),.25,False); 
        for k in range(1,n): box(cu,x0+k*pw-.008,x0+k*pw+.008,CD-.008,CD,0,CH)
        for q in(x0+.10,x1-.10): box(glow('red',(1,.10,.14),7),q-.022,q+.022,CD-.03,CD-.01,.1,CH-.1); l=area('r',(q,CD-.12,1.1),(q*.3,.3,1),9,.2,(1,.12,.16)); l.data.shape='RECTANGLE'; l.data.size_y=1.9
        rail(cu); cop(plain('cpp',(.06,.05,.055),.12,coat=1),glow('gl',(1,.25,.25),4))
        for q in np.linspace(x0+.4,x1-.4,max(3,n)): cyl(glow('sp',(1,.90,.80),14),(q,.6,CH-.03),.045,.02); strip(q,.12,.6,.12,20,(1,.86,.74))
    else:
        gl=plain('glb',(.05,.12,.22),.10,coat=1); sm=brushed('sm',(.55,.66,.74),.2); shell(gl,sm,plain('fl',(.10,.13,.17),.07,coat=1),plain('c',(.12,.17,.22),.2))
        m=newmat('aur'); nt=m.node_tree; b=nt.nodes['Principled BSDF']; tc=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1.6,1,.45); nn=nt.nodes.new('ShaderNodeTexNoise'); nn.inputs['Scale'].default_value=1.5; nn.inputs['Distortion'].default_value=1.6; r=nt.nodes.new('ShaderNodeValToRGB'); cr=r.color_ramp
        cr.elements[0].position=.36; cr.elements[0].color=(.004,.02,.06,1); cr.elements[1].position=.74; cr.elements[1].color=(.22,.10,.75,1); e=cr.elements.new(.50); e.color=(.01,.42,.42,1); e=cr.elements.new(.60); e.color=(.03,.75,.62,1)
        nt.links.new(tc.outputs['Object'],mp.inputs[0]); nt.links.new(mp.outputs[0],nn.inputs['Vector']); nt.links.new(nn.outputs[0],r.inputs[0]); nt.links.new(r.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=.42; b.inputs['Base Color'].default_value=(.01,.02,.04,1); b.inputs['Roughness'].default_value=.08
        box(m,x0+.12,x1-.55,CD-.02,CD,.45,CH-.22,.01); cy=glow('cy',(.25,.95,.90),6); box(cy,x0,x1,CD-.02,CD,.03,.055); box(cy,x0+.04,x1-.04,CD-.05,CD-.02,CH-.06,CH-.035); rail(sm); cop(plain('cpp',(.04,.07,.10),.08,coat=1),cy)
        for q in np.linspace(x0+.4,x1-.4,max(3,n)): cyl(glow('sp',(.85,1,.98),14),(q,.6,CH-.03),.04,.02); strip(q,.12,.6,.12,9,(.82,.98,1))
def cam(w,h,spp,transparent,D_=7.0,zc=1.35):
    s,co=setup(int(w*PX),int(h*PX),1,spp); s.render.film_transparent=transparent; C=co.data; C.type='PERSP'; C.sensor_fit='HORIZONTAL'; C.sensor_width=36; C.lens=36*D_/w; co.location=(0,-D_,zc); co.rotation_euler=(math.pi/2,0,0); C.shift_y=(h/2-zc)/w; return s
def save(s,n): s.render.filepath=OUT+n+'.png'; bpy.ops.render.render(write_still=True)
FR={'sovlift':((.44,.47,.34),0),'huinyan':((.74,.77,.80),1),'otis':((.86,.89,.93),1),'schindler':((.34,.29,.31),1),'kone':((.60,.74,.82),1)}
def fmat(b): c,m=FR[b]; return brushed('fm',c,.28) if m else noise_col(newmat('fm'),[q*.95 for q in c],[q*1.03 for q in c],4,.38,.25,30)
def frame(b,w):
    m=fmat(b); t=.075; x=w/2
    box(m,-x,-x+t,-.12,-.02,0,CH,.012); box(m,x-t,x,-.12,-.02,0,CH,.012); box(m,-x+t*.6,x-t*.6,-.12,-.02,CH-.30,CH,.012); box(m,-x+t*.6,x-t*.6,-.12,-.02,0,.085,.012)
    box(plain('tb',(.03,.035,.05),.12,coat=1),-.62,.62,-.135,-.11,CH-.275,CH-.03,.02)
    if b=='kone': box(glow('ky',(.25,.95,.90),5),-x+.08,x-.08,-.126,-.118,.088,.10)
    if b=='schindler': box(glow('kr',(1,.12,.16),5),-x+.08,x-.08,-.126,-.118,.088,.10)
def leaf(b,w):
    m=fmat(b) if b in('sovlift','huinyan') else brushed('lf',{'otis':(.84,.87,.91),'schindler':(.30,.26,.28),'kone':(.55,.70,.78)}[b],.25); x=w/2
    if b in('sovlift','huinyan'): a,z0,z1=.36*w,.86,1.90 # вікно на висоті облич: крізь нього видно, хто їде
    else: a,z0,z1=x-.065,.16,CH-.32
    box(m,-x,-a,-.03,0,0,CH); box(m,a,x,-.03,0,0,CH); box(m,-a,a,-.03,0,0,z0); box(m,-a,a,-.03,0,z1,CH)
    if b=='sovlift':
        for q in(.12,.48): box(m,-x+.12,x-.12,-.045,-.03,q,q+.29,.012)
    e=plain('eg',(.10,.10,.11),.7)
    for a0,a1,z_0,z_1 in((-a,-a+.018,z0,z1),(a-.018,a,z0,z1),(-a,a,z0,z0+.018),(-a,a,z1-.018,z1)): box(e,a0,a1,-.036,-.028,z_0,z_1)
R=(1.2,1.6,2.1)
def extl(): world(.7,(.92,.95,1)); area('k',(-1.5,-4,4),(0,0,1),170,1.6)
def door(b): reset(); people._mats.clear(); leaf(b,CH*.8); extl(); save(cam(CH*.8,CH,24,True),f'{b}-door')
def do(b):
    for i,r in enumerate(R):
        w=CH*r
        reset(); people._mats.clear(); cab(b,w); world({'sovlift':.42,'huinyan':.45,'otis':.30,'schindler':.22,'kone':.20}[b],(1,.94,.84) if b=='sovlift' else (.92,.96,1)); save(cam(w,CH,40,False),f'{b}-in{i}')
        reset(); people._mats.clear(); frame(b,w); extl(); save(cam(w,CH,24,True),f'{b}-fr{i}')
    door(b)
def shaft():
    global PX
    FHm=2.75; W=8.4
    for v in range(3):
        reset(); people._mats.clear()
        con=noise_col(newmat('con'),(.40,.41,.43),(.56,.57,.58),1.7,.9,.6,38,bd=.012)
        m=newmat('brick'); nt=m.node_tree; b=nt.nodes['Principled BSDF']; tc=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value=(-math.pi/2,0,0); mp.inputs['Location'].default_value=(v*.37,v*.61,0); br=nt.nodes.new('ShaderNodeTexBrick'); br.inputs['Scale'].default_value=1; br.inputs['Brick Width'].default_value=.27; br.inputs['Row Height'].default_value=.095; br.inputs['Mortar Size'].default_value=.007
        br.inputs['Color1'].default_value=(.19,.115,.085,1); br.inputs['Color2'].default_value=(.11,.075,.062,1); br.inputs['Mortar'].default_value=(.20,.19,.18,1); nz=nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value=2.2; nz.inputs['Detail'].default_value=8; mx=nt.nodes.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='OVERLAY'; mx.inputs[0].default_value=.7
        nt.links.new(tc.outputs['Object'],mp.inputs[0]); nt.links.new(mp.outputs[0],br.inputs['Vector']); nt.links.new(mp.outputs[0],nz.inputs['Vector']); nt.links.new(br.outputs[0],mx.inputs[6]); nt.links.new(nz.outputs[0],mx.inputs[7]); nt.links.new(mx.outputs[2],b.inputs['Base Color']); bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.8; bp.inputs['Distance'].default_value=.02; bp.invert=True; nt.links.new(br.outputs[1],bp.inputs['Height']); nt.links.new(bp.outputs[0],b.inputs['Normal']); b.inputs['Roughness'].default_value=.9
        box(m,-W/2-1,W/2+1,1.2,1.3,-1.5,4.5)
        for k in(-1,0,1): box(con,-W/2-1,W/2+1,1.08,1.2,k*FHm-.02,k*FHm+.26,.01)
        pi=plain('pipe',(.30,.31,.33),.45,.6)
        for x in(-1.55+v*.2,1.35): cyl(pi,(x,1.12,1.3),.03,8); [box(pi,x-.06,x+.06,1.06,1.2,z,z+.04) for z in(.6,1.9)]
        world(.45,(.86,.92,1)); area('k',(0,-3,4.5),(0,1,1),330,3)
        s=cam(W,FHm,24,False,9,FHm/2); s.camera.location.x=0; save(s,f'shaft{v}')
def basement(decor=None,name='basement'):
    BH=1.25; W=6.6
    reset(); people._mats.clear(); con=noise_col(newmat('con'),(.34,.32,.31),(.50,.48,.46),1.6,.92,.7,30,bd=.012)
    box(con,-W/2-1,W/2+1,.9,1.0,-.2,2); box(con,-W/2-1,W/2+1,-.2,1,-.2,.0); box(con,-W/2-1,W/2+1,-.2,1,BH,BH+.2)
    wd=wood('sh',(.46,.33,.22),.7,(.6,9,9)); x=W/2; 
    pipe=plain('p',(.62,.60,.56),.4,.3); 
    for z,r in((1.08,.07),(.93,.045)): cyl(pipe,(0,.72,z),r,W+2,(0,math.pi/2,0)); [cyl(plain('fl',(.5,.2,.14),.5),(q,.72,z),r+.03,.05,(0,math.pi/2,0)) for q in(-2.4,.4,2.2)]
    prim('torus',plain('vl',(.70,.13,.10),.4,coat=.3),(.9,.60,.93),(1,1,1),(math.pi/2,0,0),parent=False,major_radius=.09,minor_radius=.014)
    x0,x1=-W/2+.2,W/2-1.15
    for z in(.10,.50): box(wd,x0,x1,.35,.72,z,z+.03)
    for q in np.arange(x0,x1+.1,1.2): box(wd,q-.03,q+.03,.36,.71,0,.80)
    rng=np.random.default_rng(3); cols=[(.30,.46,.13),(.72,.16,.08),(.86,.46,.10),(.42,.08,.22),(.62,.60,.20),(.80,.28,.10)]; gl=newmat('jar'); b=gl.node_tree.nodes['Principled BSDF']; b.inputs['Transmission Weight'].default_value=1; b.inputs['Roughness'].default_value=.02; b.inputs['Base Color'].default_value=(.9,.97,.95,1)
    lid=plain('lid',(.80,.68,.36),.3,.9)
    for z in(.13,.53):
        q=x0+.16
        while q<x1-.1:
            if rng.random()<.90:
                c=cols[rng.integers(6)]; h_=.25 if rng.random()<.7 else .2; r=.085; mm=noise_col(newmat('jm'),[k*.7 for k in c],[min(1,k*1.35) for k in c],26,.12,.5,30); mm.node_tree.nodes['Principled BSDF'].inputs['Coat Weight'].default_value=1; cyl(mm,(q,.50,z+h_/2),r,h_,bev=.025); cyl(lid,(q,.50,z+h_+.015),r*.78,.035,bev=.006)
            q+=.215
    # кіт
    fur=noise_col(newmat('fur'),(.035,.032,.036),(.10,.09,.095),30,.75,.9,120,bd=.01); mb=bpy.data.metaballs.new('cat'); mb.resolution=.012; mb.render_resolution=.009; o=link(bpy.data.objects.new('cat',mb)); mb.materials.append(fur); cx=W/2-.62
    for p,r in(((0,0,.17),.20),((.10,0,.15),.19),((-.08,-.02,.27),.15),((-.12,-.04,.40),.115),((-.155,-.075,.375),.07),((-.08,-.12,.05),.07),((-.16,-.10,.05),.065),((.24,-.06,.045),.06),((.30,-.12,.045),.055),((.27,-.19,.045),.05),((.20,-.24,.045),.045)):
        e=mb.elements.new(); e.co=(cx+p[0],.38+p[1],p[2]+.0); e.radius=r*1.25
    for sx in(-1,1): prim('cone',fur,(cx-.12+sx*.048,.34,.485),(.032,.018,.055),(0,math.radians(10*sx),0),parent=False)
    if decor: decor(cx,x0,x1)
    world(.20,(.8,.88,1)); area('b',(.2,.15,1.15),(.2,.5,0),26,.5,(1,.74,.44)); area('b2',(W/2-.5,-.6,1.1),(W/2-.6,.4,.2),11,.4,(1,.80,.55)); s=cam(W,BH,40,False,8,.75); save(s,name); print('CAT',(cx+W/2)/W)
    if decor: return
    # приямок
    reset(); people._mats.clear(); con=noise_col(newmat('con'),(.32,.32,.34),(.47,.47,.48),1.8,.92,.7,30,bd=.012); W=5.4; box(con,-W/2-1,W/2+1,.9,1,-.2,2); box(con,-W/2-1,W/2+1,-.3,1,-.2,0)
    st=plain('sp',(.72,.73,.75),.25,1); rd=plain('bf',(.80,.30,.10),.45)
    for q in(-.55,.55):
        tube([(q+.12*math.cos(a),.45+.12*math.sin(a),.08+a*.0205) for a in np.linspace(0,2*math.pi*5.5,90)],.021,st,False); cyl(rd,(q,.45,.83),.17,.06,bev=.015); cyl(rd,(q,.45,.05),.2,.06,bev=.015)
    world(.35,(.86,.92,1)); area('k',(0,-2,3),(0,.6,.3),120,2); save(cam(W,1.25,24,False,8,.9),'pit')
if __name__=='__main__':
    for w in sys.argv[1].split(','):
        {'shaft':shaft,'base':basement}.get(w,lambda: do(w))()
