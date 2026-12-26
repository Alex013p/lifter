"""Пасажири в кабіні: по пояс, з великими жестами й виразом обличчя. Ті самі люди, що й у figures.py."""
import sys, os, people
from people import *
from paths import WORK
SMILE={U+'mouth-corner-puller':1,U+'mouth-part-later':.3}
WORRY={**both('eyebrows-*-inner-up',1),**both('eye-*-opened-up',.6),U+'mouth-depression':.9,U+'mouth-compression':.4}
CROSS={**both('eyebrows-*-down',1),**both('eye-*-slit',.5),U+'mouth-depression':1,U+'mouth-depression-retraction':.8}
LAUGH={U+'mouth-corner-puller':1.4,U+'mouth-open':.45,U+'mouth-part-later':1.2,U+'mouth-upward-retraction':.5,**both('eyebrows-*-up',.7),**both('eye-*-slit',.4)}
# ліва рука: телефон перед собою, долоня біля рота, кулак біля грудей, кулак угору, годинник
LARM={'phone':{'upperarm01.L':[(Z,-67),(X,-15),(Y,-5)],'lowerarm01.L':[(X,-50),(Y,-60),(Z,-20)]},
      'mouth':{'upperarm01.L':[(Z,-16),(X,-35),(Y,-49)],'lowerarm01.L':[(X,-85),(Y,-62),(Z,10)]},
      'chest':{'upperarm01.L':[(Z,-31),(X,-23),(Y,-6)],'lowerarm01.L':[(X,-30),(Y,-74),(Z,-32)]},
      'up':{'upperarm01.L':[(Z,-20),(X,-96),(Y,3)],'lowerarm01.L':[(X,-54),(Y,-43),(Z,19)],**fingers('L','fist')}}
mirror=lambda arm: {**{b.replace('.L','.R'):[(ax,d if ax==X else -d) for ax,d in mv] for b,mv in arm.items() if 'arm' in b},**fingers('R','fist')}
# кадр: (поза тіла, рухи поверх неї, вираз, брови, телефон). sig - власна поза людини, mad0 і mad1 - як вона сердиться (poses.py)
ACTS={
 'idle':  ('sig',{},None,0,0),
 'look':  ('sig',{'head':[(Y,-46),(X,-4)]},{U+'mouth-corner-puller':.5},-.3,0),
 'phone1':('sig',{**LARM['phone'],'head':[(X,18),(Y,12)],'neck01':[(X,4)]},{**both('eye-*-slit',.3)},0,1),
 'phone2':('sig',{**LARM['phone'],'head':[(X,10),(Y,8),(Z,-6)],'neck01':[(X,4)]},{**LAUGH,U+'mouth-open':.25},-.2,1),
 'yawn1': ('sig',{**LARM['chest'],'head':[(X,-6),(Y,4)]},{U+'mouth-open':.6,**both('eye-*-slit',.8)},-.5,0),
 'yawn2': ('sig',{**LARM['mouth'],'head':[(X,-17),(Y,4),(Z,7)]},{U+'mouth-open':1.35,**both('eye-*-closure',1),**both('eyebrows-*-up',.8)},-1,0),
 'joy1':  ('sig',{**LARM['chest'],'head':[(X,-3),(Z,-6)]},LAUGH,-.2,0),
 'joy2':  ('sig',{**LARM['up'],'head':[(X,-12),(Z,6)]},{**LAUGH,U+'mouth-open':.7},-.3,0),
 'watch': ('watch',{'head':[(X,16),(Y,12)]},WORRY,-1,0),
 'angry1':('mad0',{'head':[(X,4),(Z,4)]},CROSS,1.6,0),
 'angry2':('mad1',{'head':[(X,-8),(Z,-7),(Y,-14)]},{**CROSS,U+'mouth-open':.9},1.6,0),
}
SIZE=1.04 # метрів у кадрі
out=WORK+'out/cabin/'; os.makedirs(out,exist_ok=True)
if __name__=='__main__':
    for a in sys.argv[1].split(','):
        for k in (sys.argv[2].split(',') if len(sys.argv)>2 else ACTS):
            body,moves,face,brow,phone=ACTS[k]
            if k in('joy1','yawn1','yawn2') and {'blueprint','clipboard','boxes'}&set(A[a].get('props',())): moves={'head':moves['head']} # речі не закривають обличчя
            if k=='joy2' and {'blueprint','boxes'}&set(A[a].get('props',())): moves={'head':moves['head']} # руки зайняті
            elif k=='joy2' and not A[a].get('item') and not A[a].get('dog') and not {'bucket','mushrooms','baby','plant','double_bass'}&set(A[a].get('props',())): moves={**moves,**mirror(LARM['up'])}
            reset(); people.PORTRAIT=True; r=build(a,body,face,brow,phone,moves); r.rotation_euler[2]=math.radians(20)
            bpy.context.view_layer.update()
            eyes=[o for o in bpy.data.objects if o.name.startswith('eye')]; c=sum((o.matrix_world@Vector(q) for o in eyes for q in o.bound_box),Vector())/(8*len(eyes))
            eye=1.52 if A[a].get('cat') else 1.60+(c.z-1.60)*.35 # низькі й високі різняться, але менше, ніж у житті: обличчя має потрапити у віконце
            s,co=setup(int(SIZE*200),int(SIZE*200),SIZE,24); co.location=(0,-10,c.z+(1.60-eye)+.30-SIZE/2); co.rotation_euler=(math.radians(90),0,0)
            world(.70,(.92,.95,1)); area('key',(-.8,-2.0,2.9),(0,0,1.4),80,1.2,(1,.95,.87)); area('r',(1.6,1.6,2.8),(0,0,1.4),55,1.0,(1,.97,.92))
            s.render.filepath=f'{out}{a}-{k}.png'; bpy.ops.render.render(write_still=True)
