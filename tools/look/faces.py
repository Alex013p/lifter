"""Портрети для черги: голова й плечі, три настрої. Ті самі люди, що й у figures.py."""
import sys, os
from people import *
from paths import WORK
U='expression/units/caucasian/'
def both(name,k): return {U+name.replace('*',s):k for s in('left','right')}
# настрій: поза голови, вираз, брови
MOODS={
 'calm': ({U+'mouth-corner-puller':.75,U+'mouth-part-later':.25},0),
 'worry': ({**both('eyebrows-*-inner-up',.9),**both('eye-*-opened-up',.5),U+'mouth-depression':.7,U+'mouth-compression':.4},-.9),
 'angry': ({**both('eyebrows-*-down',1),**both('eye-*-slit',.5),U+'mouth-depression':1,U+'mouth-open':.55,U+'mouth-depression-retraction':.8,**both('nose-*-elevation',.6)},1.5),
}
POSE={'calm':[(Y,-4),(X,1)],'worry':[(Y,10),(X,-3),(Z,5)],'angry':[(Y,-2),(X,5),(Z,-3)]}
FW,FH=.46,.48 # метрів у кадрі
out=WORK+'out/faces/'; os.makedirs(out,exist_ok=True)
import people
base=people.armpose
for a in sys.argv[1].split(','):
    for m in (sys.argv[2].split(',') if len(sys.argv)>2 else MOODS):
        people.armpose=lambda kind: {**base('idle'),'head':[(Y,0),(X,-3),(Z,5)] if m=='worry' and A[a].get('shades') else POSE[m],'spine03':[]}
        reset(); r=build(a,'idle',*MOODS[m]); r.rotation_euler[2]=math.radians(20)
        bpy.context.view_layer.update()
        eyes=[o for o in bpy.data.objects if o.name.startswith('eye')]; c=sum((o.matrix_world@Vector(q) for o in eyes for q in o.bound_box),Vector())/(8*len(eyes))
        s,co=setup(int(FW*400),int(FH*400),max(FW,FH),32); co.location=(c.x+.012,-10,c.z-.05); co.rotation_euler=(math.radians(90),0,0)
        world(.62,(.94,.96,1)); area('key',(c.x-.7,-1.6,c.z+.9),c,26,1.0,(1,.95,.88)); area('r',(1.2,.9,c.z+.8),c,24,.8,(1,.97,.92)); area('fill',(c.x+1.4,-1.0,c.z-.2),c,7,1.2)
        s.render.filepath=f'{out}{a}-{m}.png'; bpy.ops.render.render(write_still=True)
