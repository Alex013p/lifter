import sys
import bpy, bmesh, math, numpy as np, warnings; warnings.filterwarnings('ignore')
from mathutils import Vector
from human import *
from poses import *

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def link(o): bpy.context.collection.objects.link(o); return o
_mats={}
def mat(name,color,rough=.8,metal=0,bump=0,scale=30,stretch=(1,1,1),sss=0,sheen=0,coat=0,alpha=1,emit=0,vary=0):
    key=(name,tuple(color),rough,metal,bump,scale,stretch,sss,sheen,coat,emit,vary)
    if key in _mats:
        return _mats[key]
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']
    lin=[pow(max(0,c),2.2) for c in color]
    b.inputs['Base Color'].default_value=(*lin,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if sss: b.inputs['Subsurface Weight'].default_value=sss; b.inputs['Subsurface Radius'].default_value=(.02,.008,.004); b.inputs['Subsurface Scale'].default_value=1
    if sheen: b.inputs['Sheen Weight'].default_value=sheen
    if coat: b.inputs['Coat Weight'].default_value=coat
    if emit: b.inputs['Emission Color'].default_value=(*lin,1); b.inputs['Emission Strength'].default_value=emit
    if bump or vary:
        tc=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=stretch
        n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=4; n.inputs['Distortion'].default_value=.8
        nt.links.new(tc.outputs['Object'],mp.inputs[0]); nt.links.new(mp.outputs[0],n.inputs['Vector'])
        if bump:
            bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=bump; bp.inputs['Distance'].default_value=.035
            nt.links.new(n.outputs[0],bp.inputs['Height']); nt.links.new(bp.outputs[0],b.inputs['Normal'])
        if vary:
            r=nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.3; r.color_ramp.elements[1].position=.7
            r.color_ramp.elements[0].color=(*[q*(1-vary) for q in lin],1); r.color_ramp.elements[1].color=(*[min(1,q*(1+vary)) for q in lin],1)
            nt.links.new(n.outputs[0],r.inputs[0]); nt.links.new(r.outputs[0],b.inputs['Base Color'])
    _mats[key]=m; return m
ROOT=None
def mesh(name,v,faces,m,sub=1,solid=0,smooth=True,disp=0,dscale=.25):
    used=sorted({i for f in faces for i in f}); ix={a:i for i,a in enumerate(used)}
    me=bpy.data.meshes.new(name); me.from_pydata([v[i].tolist() for i in used],[],[[ix[i] for i in f] for f in faces]); me.update(); me.materials.append(m)
    o=link(bpy.data.objects.new(name,me)); o.parent=ROOT
    for p in me.polygons: p.use_smooth=smooth
    if solid: s=o.modifiers.new('s','SOLIDIFY'); s.thickness=solid; s.offset=1
    if sub: s=o.modifiers.new('u','SUBSURF'); s.levels=s.render_levels=sub
    if disp:
        t=bpy.data.textures.new(name,'CLOUDS'); t.noise_scale=dscale; t.noise_depth=2
        d=o.modifiers.new('d','DISPLACE'); d.texture=t; d.strength=disp; d.mid_level=.5; d.texture_coords='LOCAL'
    return o
def prim(kind,m,loc,scale=(1,1,1),rotv=(0,0,0),bevel=0,parent=True,**k):
    getattr(bpy.ops.mesh,'primitive_'+kind+'_add')(**k); o=bpy.context.object; o.location=loc; o.scale=scale; o.rotation_euler=rotv
    o.data.materials.append(m)
    if kind!='cube':
        for p in o.data.polygons: p.use_smooth=True
    if bevel: b=o.modifiers.new('b','BEVEL'); b.width=bevel; b.segments=3
    if parent: o.parent=ROOT
    return o
def tube(pts,r,m,parent=True):
    c=bpy.data.curves.new('t','CURVE'); c.dimensions='3D'; c.bevel_depth=r; c.bevel_resolution=3; sp=c.splines.new('NURBS'); sp.points.add(len(pts)-1)
    for p,q in zip(sp.points,pts): p.co=(*q,1)
    sp.use_endpoint_u=True; sp.order_u=min(4,len(pts)); c.materials.append(m); o=link(bpy.data.objects.new('t',c))
    if parent: o.parent=ROOT
    return o

SK={'light':(.86,.66,.55),'tan':(.78,.57,.44),'old':(.84,.67,.58)}
PORTRAIT=False # крупно обличчя: черга (faces.py) і кабіна (cabin.py)
A={
 'manager': dict(t={**macro('male','mid'),**belly(.55)},skin='light',hair=(.20,.13,.09),top=(.23,.30,.42),pants=(.20,.26,.36),shoes=(.16,.09,.06),suit=1,tie=(.62,.12,.15),item='case'),
 'grandma': dict(t={**macro('female','old',weight='max'),**chubby(.7),**belly(.35)},skin='old',coat=(.40,.32,.42),pants=(.42,.33,.28),shoes=(.15,.11,.10),scarf=(.62,.20,.20),item='shopping',h=.88),
 'student': dict(t={**macro('male','young',weight='min',muscle='min'),**skinny(.9),**tall(1)},skin='light',hair=(.16,.11,.09),top=(.36,.50,.55),pants=(.20,.27,.38),shoes=(.85,.85,.84),hood=1,phones=1,pack=(.16,.18,.22),h=.98),
 'courier': dict(t={**macro('male','young',weight='min'),**skinny(.35)},skin='tan',hair=(.12,.09,.08),top=(.88,.60,.16),pants=(.13,.14,.16),shoes=(.10,.10,.11),cap=(.88,.60,.16),box=(.95,.66,.08)),
 'fashionista': dict(t={**macro('female','young',weight='min'),**tall(.8)},skin='light',long=(.33,.19,.10),coat=(.74,.46,.50),short=1,pants=(.10,.09,.10),shoes=(.10,.08,.09),item='purse',h=.98),
 'builder': dict(t={**macro('male','mid',weight='max'),**belly(.8),**chubby(.9)},skin='tan',top=(.24,.27,.33),pants=(.28,.31,.38),shoes=(.35,.22,.12),vest=1,helmet=(.95,.72,.10),item='toolbox',h=1.02),
 'vip': dict(t={**macro('male','mid',muscle='max'),**strong(.5),**tall(.6)},skin='light',hair=(.28,.27,.27),top=(.055,.055,.065),pants=(.055,.055,.065),shoes=(.03,.03,.03),suit=1,tie=(.70,.55,.22),shades=1,h=.98),
 # звичайні мешканці кар'єри
 'schoolgirl': dict(t=macro('female','child'),skin='light',long=(.42,.24,.12),coat=(.17,.22,.42),short=2,updo=1,pants=(.93,.93,.92),shoes=(.10,.09,.12),pack=(.88,.30,.46),packk=1.1,props=('braids','white_collar'),bow=(.86,.16,.24)),
 'runner': dict(t={**macro('male','mid',weight='min',muscle='max'),**skinny(.45)},skin='tan',hair=(.34,.30,.27),top=(.93,.30,.16),tee=1,shorts=1,pants=(.10,.12,.18),shoes=(.55,.85,.20),bandcol=(.95,.95,.93),props=('headband',)),
 'gardener': dict(t={**macro('male','old'),**skinny(.4),**belly(.5)},skin='old',hair=(.80,.79,.77),top=(.34,.47,.30),pants=(.36,.30,.24),shoes=(.22,.26,.18),boots=1,stache=(.82,.81,.79),props=('straw_hat','bucket'),h=.95),
 'doctor': dict(t={**macro('female','mid',weight='min'),**tall(.8)},skin='light',long=(.72,.52,.28),coat=(.95,.96,.97),open=(.30,.62,.66),pants=(.30,.62,.66),shoes=(.95,.95,.95),props=('stethoscope','cup'),h=.98),
 'coder': dict(t={**macro('male','young',weight='max'),**belly(.45),**chubby(.75)},skin='light',hair=(.30,.17,.09),beard=(.32,.18,.10),beardlo=1.6,top=(.16,.17,.20),hood=1,shorts=1,pants=(.42,.44,.40),shoes=(.62,.42,.70),glasses=1,props=('beard','mug'),h=.97),
 # рідкісні сусіди
 'osbbhead': dict(t={**macro('female','mid',weight='max'),**bust(1,'mid'),**chubby(.45)},skin='light',long=(.45,.17,.10),top=(.50,.13,.22),pants=(.15,.15,.19),shoes=(.08,.06,.07),suit=1,glasses=1,item='folder',h=.97),
 'sofa': dict(t={**macro('male','young',muscle='max'),**strong(1)},skin='tan',hair=(.17,.11,.08),top=(.80,.79,.74),pants=(.22,.31,.45),shoes=(.80,.80,.80),sofa=(.66,.20,.17),h=.97),
 'dogwalker': dict(t=macro('female','young',muscle='max'),skin='light',long=(.66,.47,.26),coat=(.84,.63,.16),short=1,pants=(.16,.20,.30),shoes=(.30,.18,.12),dog=(.50,.25,.12),h=.97),
 'plumber': dict(t={**macro('male','mid',weight='max',muscle='max'),**belly(1),**strong(.3)},skin='tan',top=(.70,.71,.70),pants=(.13,.29,.55),shoes=(.13,.11,.10),bib=1,cap=(.13,.29,.55),stache=(.20,.14,.10),item='plunger',h=.94),
 'dad': dict(t={**macro('male','young',muscle='max'),**strong(.35)},skin='light',hair=(.27,.17,.10),beard=(.28,.18,.11),beardlo=.2,top=(.36,.42,.40),pants=(.25,.29,.36),shoes=(.90,.90,.88),props=('beard','baby')),
 'ficus': dict(t=macro('female','mid',weight='min'),skin='light',long=(.16,.10,.08),updo=1,coat=(.80,.42,.20),short=1,pants=(.24,.20,.24),shoes=(.35,.20,.14),props=('bun','plant'),h=.90),
 'mushroomer': dict(t={**macro('male','old',weight='min'),**skinny(.8)},skin='old',hair=(.62,.60,.57),stache=(.55,.53,.50),coat=(.36,.40,.22),pants=(.28,.26,.20),shoes=(.13,.20,.14),boots=1,hatcol=(.30,.34,.20),props=('bucket_hat','mushrooms'),h=.97),
 'bassist': dict(t={**macro('male','mid',weight='min'),**skinny(.8),**tall(1.1)},skin='light',long=(.62,.61,.62),top=(.06,.06,.075),pants=(.06,.06,.075),shoes=(.03,.03,.03),suit=1,props=('bowtie','double_bass'),h=.95),
 'fisher': dict(t={**macro('male','mid',weight='max'),**belly(1.15),**chubby(.4)},skin='tan',hair=(.36,.28,.22),beard=(.40,.31,.24),beardlo=.6,top=(.70,.32,.22),vest=(.52,.49,.33),pants=(.33,.36,.28),shoes=(.16,.20,.15),boots=1,hatcol=(.58,.54,.36),props=('beard','bucket_hat','rod_back'),h=.96),
 'bride': dict(t={**macro('female','young',weight='min')},skin='light',long=(.34,.18,.09),updo=1,fit=.10,top=(.97,.96,.95),pants=(.95,.94,.93),shoes=(.95,.95,.95),props=('bun','veil','gown','bouquet'),h=.97),
 'cook': dict(t={**macro('male','mid',weight='max'),**belly(1.35),**chubby(1.3)},skin='light',hair=(.18,.12,.09),stache=(.18,.12,.09),top=(.95,.95,.94),apron=(.16,.24,.42),pants=(.18,.19,.22),shoes=(.10,.10,.11),props=('toque','apron','ladle'),h=.95),
 # суперрідкісні
 'cat': dict(cat=1,t={}),
 'astronaut': dict(t={**macro('male','young')},skin='light',hair=(.32,.20,.11),top=(.94,.94,.95),pants=(.94,.94,.95),shoes=(.80,.82,.85),boots=1,gloves=(.86,.87,.90),props=('space_helmet','life_pack','patch'),h=.96),
 'santa': dict(t={**macro('male','old',weight='max'),**belly(1.2),**tall(.3)},skin='old',hair=(.93,.92,.90),beard=(.95,.94,.92),beardlo=2.4,top=(.78,.09,.10),pants=(.72,.08,.09),shoes=(.08,.07,.07),boots=1,props=('beard','santa_hat','fur_trim','sack'),h=.95),
 'flamingo': dict(t={**macro('female','mid',weight='max'),**bust(.5,'mid'),**belly(.35)},skin='tan',long=(.52,.22,.10),coat=(.10,.62,.66),short=2,tee=1,pants=(.78,.57,.44),shoes=(.95,.75,.20),shades=1,props=('straw_hat','flamingo'),h=.93),
 'knight': dict(t={**macro('male','young',muscle='max'),**strong(.9)},skin='light',hair=(.60,.42,.22),top=(.58,.61,.66),pants=(.58,.61,.66),shoes=(.62,.65,.70),boots=1,metal=1,gloves=(.45,.48,.54),props=('armour','visor'),h=.96),
 # лише далеко в кар'єрі
 'newcomer': dict(t={**macro('male','young',weight='min'),**skinny(.7)},skin='light',hair=(.55,.36,.18),top=(.25,.47,.72),tee=1,pants=(.33,.36,.42),shoes=(.92,.92,.90),props=('boxes',)),
 'inspector': dict(t={**macro('female','old',weight='min'),**skinny(.6),**tall(.9)},skin='light',long=(.45,.43,.42),updo=1,top=(.38,.40,.36),suit=1,pants=(.38,.40,.36),shoes=(.12,.10,.10),glasses=1,props=('bun','clipboard','pen'),h=.96),
 'dispatcher': dict(t={**macro('female','mid',weight='max'),**chubby(.8),**belly(.4)},skin='light',hair=(.80,.38,.16),curl=(.82,.38,.15),top=(.30,.36,.66),pants=(.18,.20,.27),shoes=(.72,.20,.24),props=('curls','headset'),h=.88),
 'blogger': dict(t=macro('female','young',weight='min'),skin='light',long=(.93,.36,.62),top=(.98,.84,.22),pants=(.42,.56,.78),shoes=(.96,.96,.96),props=('selfie',),h=.96),
 'architect': dict(t={**macro('male','old',weight='min'),**skinny(.9),**tall(1.0)},skin='old',hair=(.90,.89,.87),coat=(.17,.18,.21),pants=(.12,.12,.14),shoes=(.10,.09,.09),glasses=1,wrap=(.80,.22,.14),props=('long_scarf','blueprint'),h=.95),
 'opera': dict(t={**macro('female','mid',weight='max'),**bust(1,'mid'),**chubby(.7),**belly(.3)},skin='light',long=(.13,.08,.07),updo=1,fit=.12,gown=(.50,.06,.16),top=(.50,.06,.16),pants=(.4,.05,.12),shoes=(.2,.04,.08),props=('bun','gown','pearls','earrings'),h=.95),
 'liftman': dict(t={**macro('male','old')},skin='old',hair=(.92,.91,.89),stache=(.93,.92,.90),top=(.48,.08,.12),pants=(.10,.11,.16),shoes=(.05,.05,.06),gloves=(.96,.96,.95),props=('liftman_cap','uniform'),h=.96),
 'robe': dict(t={**macro('male','mid'),**belly(1.1),**{k:v for k,v in chubby(.5).items() if k[:4]=='head' or k[:5]=='cheek'}},skin='light',hair=(.30,.24,.20),coat=(.34,.52,.60),robe=1,pants=(.86,.66,.55),shoes=(.62,.24,.20),item='trash'),
}
# face: вираз обличчя для портретів, {ціль моделі: сила}; brow - наскільки зведені брови
# moves - рухи поверх пози: якщо рука має свою справу, від пози лишається решта тіла
def build(arch,kind,face=None,brow=0,phone=False,moves=None):
    global ROOT
    a=A[arch]; W=WHO[arch]; _mats.clear()
    ROOT=link(bpy.data.objects.new('root',None))
    if a.get('cat'):
        import cat
        if face is None and (kind[:3]=='mad' or kind=='watch'): brow=1.5 if kind[:3]=='mad' else -1
        cat.cat(kind,face,brow,moves,phone); w=kind[:4]=='walk'; ROOT.scale=(1.08 if w else 1.3,)*3; ROOT.location.x=-.03 if w else 0; return ROOT # на чотирьох він довший і мусить влізти в кадр
    if face is None: face,brow=(W['calm'] if kind[:3]!='mad' and kind!='watch' else ({},0))
    body={**a['t']}
    for t,k in face.items(): body[t]=body.get(t,0)+k
    v0=shape(body); hs='R' if kind[:4]=='walk' or kind=='watch' else W.get('hand','R'); P=person_pose(arch,kind,shape(a['t']),a.get('item'))
    for b,mv in (moves or {}).items():
        if b.startswith('upperarm01'):
            sd=b[-1]; P.pop('wrist.'+sd,None); P.update(fingers(sd))
        P[b]=mv
    v,M,h=pose(v0,P)
    wt=lambda *bs: sum(WM[:,ORDER.index(b)] for b in ORDER if any(b.startswith(q) for q in bs))
    arm=wt('upperarm','lowerarm','wrist','metacarpal','finger','shoulder01')>.5; fore=wt('lowerarm','wrist','metacarpal','finger')
    hand=wt('wrist','metacarpal','finger')>.5; footw=wt('foot','toe')
    n0=normals(v0,FACES['body']+FACES['helper-tights']+FACES['helper-skirt']+FACES['helper-hair']); nn=normals(v,FACES['body']+FACES['helper-tights']+FACES['helper-skirt']+FACES['helper-hair'])
    hipy=h['upperleg01.L'][1]; kneey=h['lowerleg01.L'][1]; anky=h['foot.L'][1]; shy=h['upperarm01.L'][1]; nky=h['neck01'][1]; heady=h['head'][1]
    # Висота для крою одягу: рівні ряди сітки, як у звичайної статури, інакше поділ і пояс виходять рваними
    h0=heads(VS); lv=['foot.L','lowerleg01.L','upperleg01.L','upperarm01.L','neck01']; y0=VS[:,1]
    y=np.where((y0>h0['neck01'][1])|(wt('foot','toe','upperarm','lowerarm','wrist','metacarpal','finger')>.3),v0[:,1],np.interp(y0,[h0[b][1] for b in lv],[h[b][1] for b in lv],left=-99)); y=np.where(y==-99,v0[:,1],y)
    T=FACES['helper-tights']; waist=hipy+1.15; crotch=hipy-.75
    TT=np.zeros(len(v0),bool); TT[sorted({i for f in T for i in f})]=True
    slim=1-.55*np.clip(wt('upperarm','shoulder01'),0,1)-.45*np.clip(wt('lowerarm','wrist'),0,1)
    B=lambda off: to_blender(v+nn*(off if np.isscalar(off) else off[:,None]))
    sel=lambda faces,cond: [f for f in faces if all(cond[i] for i in f)]
    bone=lambda b,p: to_blender((M[b]@np.array([*p,1.]))[None,:3])[0]
    skin=mat('skin',SK[a['skin']],.5,sss=.12,bump=.05,scale=90,vary=.07)
    # тіло: голова, шия, кисті. Рук у кишенях не видно
    hide=hand&bool(W.get('nohands') and (kind[:4]=='walk' or kind=='sig') and not moves)
    showneck=(y>nky-(3.2 if a.get('robe') else .9))&~arm
    mesh('head',B(0),sel(FACES['body'],showneck|(hand&~hide)|((fore>.05)&bool(a.get('tee')))),skin,2)
    if a.get('gloves'): mesh('gloves',B(.07),sel(FACES['body'],hand),mat('gloves',a['gloves'],.3 if a.get('metal') else .7,metal=1 if a.get('metal') else 0,bump=.2),2,solid=.004)
    for s in 'lr':
        ex=FACES[f'helper-{s}-eye']; ey=B(0)
        mesh('eye'+s,ey,ex,mat('eye',(.90,.88,.85),.15),1)
        c=v0[sorted({i for f in ex for i in f})]; cc=c.mean(0); r=(c[:,0].max()-c[:,0].min())/2
        p=bone('head',(cc[0],cc[1],cc[2]+r*.72)); prim('uv_sphere',mat('iris',(.16,.11,.08),.2),p,(r*.05,)*3)
        q=[bone('head',(cc[0]+dx*(1 if s=='l' else -1),cc[1]+dy,cc[2]+r*1.18+dz+(.10 if face else 0))) for dx,dy,dz in ((-.17,.17-.10*brow,-.02),(0,.235-.04*brow,.0),(.19,.17+.05*brow,-.13))]
        tube(q,.0062 if moves is not None or phone else .0048,mat('brow',a.get('hair',a.get('long',(.45,.42,.40))),.9))
    if any('mouth' in t and k>.15 for t,k in face.items()): mesh('teeth',B(0),FACES['helper-upper-teeth'],mat('teeth',(.93,.91,.86),.3),1)
    # взуття
    shoe=mat('shoe',a['shoes'],.25,metal=1) if a.get('metal') else mat('shoe',a['shoes'],.35 if sum(a['shoes'])<1 else .6)
    ft=(y<anky+.35); mesh('shoes',B(.10),sel(T,ft),shoe,2,solid=.006)
    if a.get('boots'): mesh('boots',B(np.where(y<anky+.25,.12,.36)),sel(T,y<kneey-.9),shoe,2,solid=.010)
    # штани
    loose=np.where(y<kneey+1.5,.20+.10*np.clip((kneey+1.5-y)/4,0,1),.13)
    pc=(y<waist)&(y>(kneey-1.7 if a.get('boots') else anky+.10))&~arm
    pants=mat('pants',a['pants'],.28,metal=1) if a.get('metal') else mat('pants',a['pants'],.85,bump=1,scale=7,stretch=(1,1,.6),sheen=.1,vary=.12)
    if a.get('shorts'): mesh('pants',B(np.where(y>hipy+.2,loose-.06,loose+.10)),sel(T,pc&(y>kneey+.9)),pants,2,solid=.008,disp=.012,dscale=.10); mesh('legs',B(.0),sel(T,pc&(y<kneey+2)),skin,2)
    elif a.get('robe'): mesh('legs',B(.0),sel(T,pc),skin,2)
    elif a.get('short'): mesh('tights',B(.02),sel(T,pc),mat('tight',a['pants'],.55),2)
    else: mesh('pants',B(loose),sel(T,pc),pants,2,disp=.012,dscale=.10)
    # верх
    def top(name,off,m,lo,sleeves=True,cut=None,sub=2,disp=.012,solid=.006,hi=None):
        c=(y>lo)&(y<(hi or nky+.45))
        c&= (~hand) if sleeves else ~(wt('upperarm','lowerarm','wrist','metacarpal','finger')>.35)
        if a.get('tee'): c&=~(fore>.12)
        if cut is not None: c&=~cut
        return mesh(name,B(off*slim),sel(T,c),m,sub,solid=solid,disp=disp,dscale=.12)
    x0,z0=v0[:,0],v0[:,2]
    chest=lambda yy,off: max([z0[i] for f in T for i in f if abs(x0[i])<.4 and abs(y[i]-yy)<.35 and not arm[i]] or [1])+off
    def lapels(btn,k,col,off=.20):
        for sx in(-1,1):
            ys2=np.linspace(nky+.05,btn,6); inn=[bone('spine01',(sx*((yy-btn)*k+.02),yy,chest(yy,off))) for yy in ys2]; out=[bone('spine01',(sx*((yy-btn)*k+.02+w),yy-.05,chest(yy,off-.03)-w*.16)) for yy,w in zip(ys2,(.32,.52,.62,.50,.28,.05))]
            vs=[list(p) for q in zip(inn,out) for p in q]; me=bpy.data.meshes.new('lap'); me.from_pydata(vs,[],[(2*i,2*i+1,2*i+3,2*i+2) for i in range(5)]); me.materials.append(mat('lapel',col,.65,sheen=.2)); o=link(bpy.data.objects.new('lap',me)); o.parent=ROOT; s=o.modifiers.new('s','SOLIDIFY'); s.thickness=.01; s.offset=0
    if a.get('suit'):
        top('shirt',.0 if any('maxcup' in t for t in a['t']) else .05,mat('shirt',(.93,.94,.96),.7),hipy,True,disp=0)
        btn=hipy+1.9; vv=(z0>0)&(y>btn)&(np.abs(x0)<(y-btn)*.22+.02)
        suit=mat('suit',a['top'],.75,bump=.8,scale=7,stretch=(1,1,.6),sheen=.15)
        o=top('jacket',.17,suit,crotch+.35,True,cut=vv,solid=.012,hi=nky+.15)
        # краватка
        if a.get('tie'):
          tie=mat('tie',a['tie'],.45,sheen=.3); ys=np.linspace(nky+.02,btn-.1,6); pts=[]
          rows=[[bone('spine01',(sx*w,yy,chest(yy,.13))) for sx in(-1,1)] for yy,w in zip(ys,(.12,.13,.19,.24,.27,.2))]
          vs=[p for r in rows for p in r]; fs=[(2*i,2*i+1,2*i+3,2*i+2) for i in range(5)]
          me=bpy.data.meshes.new('tie'); me.from_pydata([list(p) for p in vs],[],fs); me.materials.append(tie); o=link(bpy.data.objects.new('tie',me)); o.parent=ROOT; s=o.modifiers.new('s','SOLIDIFY'); s.thickness=.008; s.offset=0
        for sx in(-1,1): # лацкани
            ys2=np.linspace(nky+.05,btn,6); inn=[bone('spine01',(sx*((yy-btn)*.22+.02),yy,chest(yy,.20))) for yy in ys2]; out=[bone('spine01',(sx*((yy-btn)*.22+.02+w),yy-.05,chest(yy,.17)-w*.16)) for yy,w in zip(ys2,(.32,.52,.62,.50,.28,.05))]
            vs=[list(p) for q in zip(inn,out) for p in q]; me=bpy.data.meshes.new('lap'); me.from_pydata(vs,[],[(2*i,2*i+1,2*i+3,2*i+2) for i in range(5)]); me.materials.append(mat('lapel',[min(1,q*1.12+.01) for q in a['top']],.65,sheen=.2)); o=link(bpy.data.objects.new('lap',me)); o.parent=ROOT; s=o.modifiers.new('s','SOLIDIFY'); s.thickness=.01; s.offset=0
    elif a.get('coat'):
        cm=mat('coat',a['coat'],.9,bump=.9,scale=6,stretch=(1,1,.4),sheen=.3,vary=.08)
        vv=(z0>0)&(y>waist+.9)&(np.abs(x0)<(y-waist-.9)*.24+.02) if a.get('robe') or a.get('open') else None
        if a.get('open'): top('scrub',.05,mat('scrub',a['open'],.85,bump=.6,scale=8),hipy+.2,False,disp=0,hi=nky-.25)
        top('coat',.20,cm,hipy+.2,True,cut=vv,solid=.012)
        if a.get('open'): lapels(waist+.9,.24,a['coat'],.26)
        if a.get('robe'): # майка під халатом і світлий комір
            top('vest',.05,mat('shirt',(.93,.93,.90),.8),hipy+.5,False,disp=0,hi=shy-.55)
            for sx in(-1,1): tube([bone('spine01',(sx*((yy-waist-.9)*.24+.06),yy,max([z0[k] for f in T for k in f if abs(x0[k])<.6 and abs(y[k]-yy)<.35 and not arm[k]] or [.6])+.22)) for yy in np.linspace(waist+1.1,nky+.1,8)],.013,mat('trim',(.93,.90,.80),.9))
        S=FACES['helper-skirt']; ylo=kneey+(1.35 if a.get('short') else .3 if a.get('open') else -1.1)
        sy=np.interp(y0,[h0[b][1] for b in lv],[h[b][1] for b in lv]); mesh('skirt',B(.16),sel(S,sy>ylo),cm,2,solid=.012,disp=.02,dscale=.16)
        belt=mat('belt',(.93,.90,.80) if a.get('robe') else [q*.55 for q in a['coat']],.5); bc=(np.abs(y-(waist+.55))<(.26 if a.get('robe') else .32))&~arm
        if a.get('short')==1 or a.get('robe'): mesh('belt',B(.46 if a.get('robe') else .34),sel(T,bc),belt,1,solid=.008)
        for i in range(0 if a.get('robe') or a.get('open') else 4):
            yy=waist+2.2-i*1.0; zz=max([z0[k] for f in T for k in f if abs(x0[k])<.4 and abs(y[k]-yy)<.4 and not arm[k]] or [1])
            prim('uv_sphere',mat('btn',(.10,.08,.09),.3),bone('spine02' if i<2 else 'root',(.12,yy,zz+.33)),(.011,.006,.011))
    else:
        tm=mat('top',a['top'],.28,metal=1) if a.get('metal') else mat('top',a['top'],.85,bump=1,scale=6,stretch=(1,1,.8),sheen=.2,vary=.10)
        top('top',a.get('fit',.22),tm,waist-.2 if a.get('fit') else crotch+.55,True,solid=.012,disp=.02)
        if a.get('hood'):
            p=bone('spine01',(0,nky-.05,-.45)); prim('torus',tm,p,(1,1.05,1.25),(math.radians(18),0,0),major_radius=.085,minor_radius=.033)
            for sx in(-1,1): tube([bone('spine01',(sx*.32,nky-.35,1.12)),bone('spine01',(sx*.36,nky-1.0,1.32)),bone('spine01',(sx*.34,nky-1.5,1.42))],.004,mat('cord',(.9,.9,.9),.8))
        if a.get('vest'):
            c=(y>crotch+.75)&(y<nky+.05)&~(wt('upperarm','lowerarm','wrist','metacarpal','finger')>.25)&~((z0>0)&(np.abs(x0)<np.clip((y-shy+1.6)*.32,-1,9)))
            mesh('vest',B(.36),sel(T,c),mat('vest',a['vest'] if a['vest']!=1 else (.98,.50,.08),.7,bump=.4,scale=8,sheen=.2),2,solid=.008,disp=.012,dscale=.12)
            for yy in(hipy+1.25,hipy+2.6) if a['vest']==1 else (): mesh('strip',B(.44),sel(T,c&(np.abs(y-yy)<.36)),mat('refl',(.90,.92,.90),.25,metal=.4),2,solid=.004)
        if a.get('bib'):
            c=(y>crotch+.6)&(y<shy-1.0)&~(wt('upperarm','lowerarm','wrist','metacarpal','finger')>.25)&((np.abs(x0)<.95)|(y<waist+.6))
            mesh('bib',B(.34),sel(T,c),mat('bib',a['pants'],.85,bump=.8,scale=8,sheen=.1),2,solid=.008,disp=.01,dscale=.12)
        if a.get('box') or a.get('pack') or a.get('sofa') or a.get('bib'):
            sc=a['pants'] if a.get('bib') else (.92,.45,.10) if a.get('sofa') else (.10,.10,.11)
            for sx in(-1,1):
                q=[bone('spine01',(sx*.98,yy,zz)) for yy,zz in((shy-3.0,.85),(shy-1.2,1.38),(shy+.25,.75),(shy+.35,-.2),(shy-.3,-1.0))]; tube(q,.017,mat('strap',sc,.8))
    # голова: волосся, хустка, каска
    hc=(v0[FACES['helper-l-eye'][0][0]]+v0[FACES['helper-r-eye'][0][0]])/2; ey_=hc[1]; bodyhead=(y>heady-.35)&(wt('neck','spine','clav','shoul')<.5)
    HB=[f for f in FACES['body'] if all(bodyhead[i] for i in f)]
    topy=y[[i for f in HB for i in f]].max(); midz=h['head'][2]
    ears=(np.abs(x0)>.80)&(y<ey_+.12)
    if a.get('hair'):
        face=(z0>midz+.15)&(y<ey_+.72+np.clip(np.abs(x0)-.45,0,1)*-.9)
        side=(y>ey_-.35-(np.clip(midz-.2-z0,0,1.2))*.9)
        hm=mat('hair',a['hair'],.55,bump=1,scale=60,stretch=(1,1,.25),sheen=.2,vary=.25)
        k=np.clip((y-ey_)/(topy-ey_),0,1)
        mesh('hair',B(.05+.13*k),sel(HB,~face&side&~ears),hm,2,solid=.004,disp=.02,dscale=.035)
    if a.get('long'):
        hm=mat('hair',a['long'],.42,bump=1,scale=45,stretch=(1,1,.08),sheen=.2,vary=.25)
        face=(z0>midz+.1)&(y<ey_+.70+np.clip(np.abs(x0)-.3,0,1)*-.8)
        mesh('hairT',B(.13),sel(HB,~face&~ears&(y>ey_-.9)),hm,2,solid=.004,disp=.01,dscale=.04)
        hh=v0[:,1]
        if not a.get('updo'): mesh('hairL',B(.10),sel(FACES['helper-hair'],(hh>nky-1.2)&(hh<ey_+.9)&(v0[:,2]<midz+.35)),hm,2,solid=.03,disp=.015,dscale=.10)
    if a.get('scarf'):
        sm=mat('scarf',a['scarf'],.75,bump=.5,scale=12,sheen=.3,vary=.25)
        face=(z0>midz+.35)&(y<ey_+.60)&(np.abs(x0)<.60)
        mesh('scarf',B(.15),sel(HB,~face&(y>heady-.35)),sm,2,solid=.008,disp=.015,dscale=.06)
        prim('uv_sphere',sm,bone('head',(0,heady-.42,midz+1.0)),(.028,.022,.02))
        for sx in(-1,1): prim('cone',sm,bone('head',(sx*.22,heady-.62,midz+1.05)),(.022,.010,.034),(0,math.radians(-28*sx),0))
    hr=M['head'][:3,:3]; hrot=(math.atan2(hr[2,1],hr[1,1]),0,math.atan2(hr[0,2],hr[2,2]))
    cz=(z0[[i for f in HB for i in f]].max()+z0[[i for f in HB for i in f]].min())/2-.12
    if a.get('helmet'):
        m=mat('helmet',a['helmet'],.22,coat=.5); c=bone('head',(0,ey_+.52,cz)); o=prim('uv_sphere',m,c,(.108,.133,.112),hrot,segments=48,ring_count=24)
        bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm,geom=[q for q in bm.verts if q.co.z<-.02],context='VERTS'); bm.to_mesh(o.data); bm.free(); o.modifiers.new('s','SOLIDIFY').thickness=.03
        prim('cylinder',m,bone('head',(0,ey_+.50,cz+.28)),(.118,.158,.006),hrot,bevel=.003,vertices=48)
        prim('cube',m,bone('head',(0,ey_+1.58,cz)),(.012,.085,.010),hrot,bevel=.006)
    if a.get('cap'):
        m=mat('cap',a['cap'],.8,bump=.2,scale=30); c=bone('head',(0,ey_+.48,cz)); o=prim('uv_sphere',m,c,(.096,.120,.098),hrot,segments=48,ring_count=24)
        bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm,geom=[q for q in bm.verts if q.co.z<-.02],context='VERTS'); bm.to_mesh(o.data); bm.free(); o.modifiers.new('s','SOLIDIFY').thickness=.02
        prim('cylinder',mat('visor',[q*.75 for q in a['cap']],.7),bone('head',(0,ey_+.50,cz+1.15)),(.078,.088,.005),(hrot[0]+.12,0,hrot[2]),bevel=.003,vertices=40)
    if a.get('phones'):
        m=mat('phones',(.12,.12,.13),.3); pts=[bone('head',(.93*math.cos(t),ey_-.05+1.42*math.sin(t),midz+.25)) for t in np.linspace(0,math.pi,14)]; tube(pts,.010,m)
        for sx in(-1,1): prim('cylinder',m,bone('head',(sx*.95,ey_-.15,midz+.25)),(.036,.042,.017),(0,math.pi/2,hrot[2]),bevel=.006,vertices=32)
    if a.get('stache'):
        fz=lambda x_,yy: max(v0[i][2] for f in HB for i in f if abs(v0[i][0]-x_)<.16 and abs(v0[i][1]-yy)<.16)
        for sx in(-1,1): tube([bone('head',(sx*x_,ey_-.52-x_*.30,fz(sx*x_,ey_-.52-x_*.25)+.05)) for x_ in(.02,.15,.28,.40)],.0085,mat('mst',a['stache'],.9))
    if a.get('glasses'):
        m=mat('frame',(.10,.03,.05),.25,coat=.5)
        for s in 'lr':
            c=v0[sorted({i for f in FACES[f'helper-{s}-eye'] for i in f})].mean(0); prim('torus',m,bone('head',(c[0]*1.06,c[1]-.02,c[2]+.36)),(1.15,1,.9),(hrot[0]+math.pi/2,0,hrot[2]),major_radius=.021,minor_radius=.0028)
        tube([bone('head',(x_,ey_+.02,q)) for x_,q in((-.95,midz+.2),(-.72,hc[2]+.12),(0,hc[2]+.32),(.72,hc[2]+.12),(.95,midz+.2))],.002,m)
    if a.get('shades'):
        m=mat('glass',(.02,.02,.025),.06,coat=1)
        for s in 'lr':
            c=v0[sorted({i for f in FACES[f'helper-{s}-eye'] for i in f})].mean(0); prim('cube',m,bone('head',(c[0]*1.06,c[1]-.02,c[2]+.30)),(.027,.004,.018),hrot,bevel=.012)
        tube([bone('head',(x_,ey_+.02,q)) for x_,q in((-.95,midz+.2),(-.72,hc[2]+.12),(0,hc[2]+.30),(.72,hc[2]+.12),(.95,midz+.2))],.003,m)
    # речі
    sg=1 if hs=='L' else -1; rest=kind=='sig' and not (moves and f'upperarm01.{hs}' in moves)
    m3=h['metacarpal3.'+hs]; hd=np.array(bone('wrist.'+hs,(m3[0]+sg*.35,m3[1]-.75,m3[2]+.1)))
    if W.get('floor') and kind[:4]!='walk': hd=np.array((-.40,-.16,to_blender(v)[ft][:,2].min()+.255)) # річ стоїть на підлозі
    if W.get('ear') and kind=='sig' and not (moves and 'upperarm01.L' in moves):
        q=np.array(bone('head',(1.02,ey_-.55,midz+.42))); prim('cube',mat('phone',(.05,.05,.06),.3,coat=.5),q,(.007,.036,.074),(hrot[0]+.25,0,hrot[2]),bevel=.004)
    it=a.get('item')
    if phone: # у лівій руці, екраном до обличчя. Екран світить на людину
        q=np.array(bone('metacarpal3.L',h['metacarpal3.L']+np.array((.25,-.45,.55)))); eye_=np.array(bone('head',(0,ey_-.3,midz+1.2))); d=Vector(eye_-q).normalized(); e=d.to_track_quat('Z','Y').to_euler()
        prim('cube',mat('phone',(.05,.05,.06),.3,coat=.5),q,(.040,.080,.006),e,bevel=.005); prim('cube',mat('screen',(.55,.80,1),.4,emit=6),q+np.array(d)*.007,(.035,.072,.001),e)
        L=bpy.data.lights.new('ph','AREA'); L.energy=.4; L.size=.12; L.color=(.55,.78,1); lo=link(bpy.data.objects.new('ph',L)); lo.parent=ROOT; lo.location=q+np.array(d)*.03; lo.rotation_euler=Vector(-d).to_track_quat('Z','Y').to_euler()
    if it=='case':
        l=mat('leather',(.30,.16,.08),.4,bump=.3,scale=60); prim('cube',l,hd+(0,0,-.20),(.045,.19,.135),bevel=.02); tube([hd+(0,-.07,-.07),hd+(0,-.05,0),hd+(0,.05,0),hd+(0,.07,-.07)],.010,l); prim('cube',mat('brass',(.8,.65,.3),.3,1),hd+(-.046,0,-.13),(.004,.02,.012))
    if it=='toolbox':
        r=mat('tb',(.70,.10,.08),.35,coat=.3); prim('cube',r,hd+(0,0,-.17),(.075,.18,.075),bevel=.012); prim('cube',mat('tb2',(.12,.12,.13),.5),hd+(0,0,-.088),(.078,.183,.014),bevel=.006); tube([hd+(0,-.09,-.08),hd+(0,-.07,0),hd+(0,.07,0),hd+(0,.09,-.08)],.010,mat('st',(.7,.7,.72),.3,1))
    if it=='shopping':
        g=mat('bag',(.30,.45,.34),.85,bump=.6,scale=20); prim('cube',g,hd+(0,0,-.30),(.065,.14,.15),bevel=.03); tube([hd+(0,-.07,-.16),hd+(0,-.03,0),hd+(0,.03,0),hd+(0,.07,-.16)],.007,g)
        lf=mat('leaf',(.30,.55,.18),.6,bump=.8,scale=40)
        for d in(-.07,-.03,.02): prim('uv_sphere',lf,hd+(.01,d,-.10),(.03,.03,.07))
        prim('uv_sphere',mat('ap',(.75,.14,.10),.3),hd+(0,.075,-.13),(.036,)*3); prim('cylinder',mat('baton',(.80,.55,.28),.7),hd+(-.02,.05,-.06),(.024,.024,.13),(.2,.1,0),vertices=20,bevel=.02)
    if it=='purse':
        l=mat('purse',(.12,.09,.10),.28,coat=.4); prim('cube',l,hd+(0,0,-.17),(.04,.12,.085),bevel=.02); tube([hd+(0,-.07,-.09),hd+(0,-.05,.01),hd+(0,.05,.01),hd+(0,.07,-.09)],.006,mat('gold',(.85,.68,.32),.25,1)); prim('cube',mat('gold',(.85,.68,.32),.25,1),hd+(-.041,0,-.14),(.004,.018,.010))
    if it=='folder':
        if rest: hd=np.array(bone('spine05',(-(np.abs(x0[(np.abs(y-waist-.9)<.4)&~arm&(footw<.1)&TT]).max()+.24),waist+1.15,.55))) # під рукою
        prim('cube',mat('fold',(.12,.30,.62),.45,coat=.2),hd+(-.01,0,-.10),(.018,.12,.16),(0,.08,0),bevel=.004); prim('cube',mat('paper',(.95,.95,.92),.8),hd+(-.01,-.006,-.085),(.012,.12,.16),(0,.08,0)); prim('cube',mat('label',(.96,.95,.90),.7),hd+(-.034,0,-.12),(.002,.055,.035),(0,.08,0)); prim('cube',mat('st',(.8,.8,.82),.25,1),hd+(-.02,0,.05),(.014,.035,.012),bevel=.003)
    if it=='plunger':
        up=np.array((-.16,.62,.76)) if rest else np.array((0,-math.sin(.45),math.cos(.45))); o=hd+(np.array(bone('wrist.R',m3))-hd if rest else (0,-.05,0)); rt=Vector(up).to_track_quat('Z','Y').to_euler()
        prim('cylinder',mat('wood',(.78,.56,.32),.55),o+up*(.14 if rest else .11),(1,1,1),rt,radius=.013,depth=.52,vertices=20); q=o+up*(.43 if rest else .39)
        rb=mat('rubber',(.78,.16,.10),.4,coat=.2); prim('cone',rb,q,(1,1,1),rt,radius1=.022,radius2=.075,depth=.085,vertices=40,bevel=.008); prim('torus',rb,q+up*.04,(1,1,1),rt,major_radius=.070,minor_radius=.010)
    if it=='trash':
        g=mat('trash',(.035,.035,.045),.28,bump=1,scale=16,coat=.3); prim('uv_sphere',g,hd+(0,0,-.27),(.125,.135,.165),segments=32,ring_count=20); prim('cone',g,hd+(0,0,-.07),(1,1,1),(math.pi,0,0),radius1=.035,radius2=.085,depth=.12,vertices=24); prim('uv_sphere',g,hd+(0,0,.0),(.038,.045,.028))
    if a.get('sofa'): # стоїть сторч за спиною: спинка збоку, сидіння до глядача
        c=np.array(bone('spine02',(0,shy-1.0,-1.35)))+np.array((.17,.25,-.10)); f=mat('sofa',a['sofa'],.9,bump=.5,scale=26,sheen=.5,vary=.06); d=mat('sofa2',[q*.72 for q in a['sofa']],.9,bump=.5,scale=26,sheen=.3); wd=mat('wood',(.42,.25,.13),.4)
        def soft(m,loc,sc,w):
            o=prim('cube',m,loc,sc); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); b=o.modifiers.new('b','BEVEL'); b.width=w; b.segments=6
            for q in o.data.polygons: q.use_smooth=True
        soft(d,c+(-.02,.06,0),(.28,.15,.62),.03); soft(f,c+(.25,-.01,0),(.085,.20,.70),.075)
        for sz in(-1,1):
            soft(f,c+(-.02,-.03,sz*.66),(.31,.24,.085),.08) # бильця
            soft(f,c+(-.07,-.14,sz*.285),(.105,.11,.275),.06); soft(f,c+(.115,-.12,sz*.285),(.085,.10,.27),.07) # подушки
            for sy in(-.12,.16): prim('cone',wd,c+(-.345,sy,sz*.60),(1,1,1),(0,-math.pi/2,0),radius1=.026,radius2=.015,depth=.09,vertices=20)
    if a.get('box'):
        c=np.array(bone('spine02',(0,shy-1.35,-3.0))); bx=mat('bx',a['box'],.7,bump=.25,scale=14,coat=.05); prim('cube',bx,c,(.19,.17,.225),bevel=.022)
        for zz in(-.16,.17): prim('cube',mat('bs',(.94,.95,.93),.25,.4),c+(0,0,zz),(.193,.173,.012),bevel=.004)
    if a.get('pack'):
        c=np.array(bone('spine02',(0,shy-1.6,-1.95))); prim('cube',mat('pk',a['pack'],.8,bump=.5,scale=14),c-np.array((0,0,.05 if a.get('packk') else 0)),np.array((.14,.085,.21))*a.get('packk',1),bevel=.06)
    if a.get('props'):
        import types, props
        k=types.SimpleNamespace(**locals()); k.B,k.sel,k.bone,k.c=B,sel,bone,Body(v0); k.floor=to_blender(v)[ft][:,2].min()
        for n in a['props']: getattr(props,n)(k)
    s=a.get('h',1); ROOT.scale=(s,s,s)
    # ступні на підлогу
    bpy.context.view_layer.update()
    low=min((o.matrix_world@Vector(q)).z for o in bpy.data.objects if o.type=='MESH' and o.name.startswith(('shoes','Cube')) for q in o.bound_box if o.name.startswith('shoes'))
    ROOT.location.z=-low+.012
    if a.get('sofa'): ROOT.location.x=.13 if kind[:4]=='walk' else -.10
    if a.get('dog'):
        ROOT.location.x=-.22 if kind[:4]=='walk' else .02 if moves is not None else .16
        dachshund(a['dog'],kind,s,(low-.012)/s,hd)
    return ROOT

def dachshund(color,kind,s,floor,hand):
    """Такса на повідку: сидячи не вміє, лише стоїть і дріботить. Координати людини, підлога на висоті floor"""
    walk=kind[:4]=='walk'; ph=2*math.pi*int(kind[4:])/6 if walk else 0
    o,yaw=((-.10,-.50),-math.pi/2) if walk else ((-.36,-.24),math.radians(205))
    c,n=math.cos(yaw),math.sin(yaw); P=lambda x,y,z: ((o[0]+x*c-y*n)/s,(o[1]+x*n+y*c)/s,floor+z/s)
    fur=mat('fur',color,.55,bump=.5,scale=70,sheen=.3,vary=.15); tan=mat('fur2',(.72,.44,.22),.6,bump=.4,scale=70); dark=mat('nose',(.03,.025,.025),.25,coat=.5)
    def blob(m,parts):
        mb=bpy.data.metaballs.new('dog'); mb.resolution=mb.render_resolution=.008; mb.threshold=.1; ob=link(bpy.data.objects.new('dog'+m.name,mb)); mb.materials.append(m)
        for (x,y,z),r in parts: e=mb.elements.new(); e.co=P(x,y,z); e.radius=r*1.45/s; e.stiffness=1.2
        ob.parent=ROOT
    up=.02 if kind[:3]=='mad' else 0
    body=[((x,0,.165+.008*math.sin(x*9)),.075) for x in np.linspace(-.20,.17,9)]+[((.20,0,.185),.066),((.235,0,.225),.052),((.262,0,.265),.050),((.285,0,.285),.052),((.32,0,.278),.036),((.35,0,.268),.028),((.375,0,.262),.024)]
    legs=[]
    for i,(x,y) in enumerate(((.15,.045),(.15,-.045),(-.18,.045),(-.18,-.045))):
        q=.035*math.sin(ph+(0 if i in(0,3) else math.pi)) if walk else 0
        legs+=[((x,y,.115),.040),((x+q*.5,y,.075),.027)]; prim('uv_sphere',tan,P(x+q+.012,y,.022),(.032/s,.022/s,.020/s),(0,0,yaw)); prim('cylinder',tan,P(x+q*.8,y,.048),(1,1,1),radius=.017/s,depth=.05/s,vertices=16)
    blob(fur,body+legs)
    tube([P(-.25,0,.185),P(-.31,0,.20+up),P(-.36,.01*math.sin(ph),.24+up),P(-.39,.02*math.sin(ph),.29+up)],.011/s,fur)
    for sy in(-1,1):
        prim('uv_sphere',fur,P(.272,sy*.050,.262),(.030/s,.011/s,.046/s),(sy*.18,.15,yaw)); prim('uv_sphere',dark,P(.322,sy*.024,.300),(.0075/s,)*3)
    prim('uv_sphere',dark,P(.405,0,.270),(.012/s,)*3); prim('torus',mat('collar',(.80,.10,.12),.4),P(.222,0,.212),(1,1,1),(0,.75,yaw),major_radius=.052/s,minor_radius=.008/s)
    a_=P(.215,0,.262); h_=tuple(hand); tube([a_,((a_[0]*2+h_[0])/3,(a_[1]*2+h_[1])/3,(a_[2]*2+h_[2])/3-.07),((a_[0]+h_[0]*2)/3,(a_[1]+h_[1]*2)/3,(a_[2]+h_[2]*2)/3-.05),h_],.0055,mat('collar',(.80,.10,.12),.4))

def setup(resx,resy,scale,samples):
    s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.device='CPU'; s.cycles.samples=samples; s.cycles.use_denoising=True; s.cycles.denoiser='OPENIMAGEDENOISE'
    s.render.film_transparent=True; s.render.resolution_x=resx; s.render.resolution_y=resy; s.view_settings.view_transform='Standard'; s.cycles.max_bounces=5
    s.render.image_settings.file_format='PNG'; s.render.image_settings.color_mode='RGBA'
    C=bpy.data.cameras.new('c'); C.type='ORTHO'; C.ortho_scale=scale; co=link(bpy.data.objects.new('c',C)); s.camera=co; return s,co
def area(name,loc,tgt,e,size,col=(1,1,1)):
    L=bpy.data.lights.new(name,'AREA'); L.energy=e; L.size=size; L.color=col; o=link(bpy.data.objects.new(name,L)); o.location=loc; o.rotation_euler=(Vector(tgt)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); return o
def world(k,c=(1,1,1)):
    w=bpy.data.worlds.new('w'); bpy.context.scene.world=w; w.use_nodes=True; b=w.node_tree.nodes['Background']; b.inputs[0].default_value=(*c,1); b.inputs[1].default_value=k
