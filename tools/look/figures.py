import sys
from people import *
import people, os
from paths import WORK
KINDS=['idle','watch','angry']+[f'walk{i}' for i in range(6)]
S=144; W_,H_=1.32,2.0
out=WORK+'out/people/'; os.makedirs(out,exist_ok=True)
for a in sys.argv[1].split(','):
    for k in (sys.argv[2].split(',') if len(sys.argv)>2 else KINDS):
        reset(); r=build(a,k); r.rotation_euler[2]=math.radians(24 if k[:4]!='walk' else 68)
        s,co=setup(int(W_*S),int(H_*S),H_,28); co.location=(0,-10,H_/2-.03); co.rotation_euler=(math.radians(90),0,0)
        world(.75,(.90,.94,1)); k1=area('key',(-.7,-2.0,3.4),(0,0,1),95,1.4,(1,.94,.85)); k2=area('r',(1.6,1.6,2.8),(0,0,1.2),55,1.0,(1,.97,.92))
        s.render.filepath=f'{out}{a}-{k}-m.png'; bpy.ops.render.render(write_still=True)
        world(0); k1.hide_render=k2.hide_render=True; area('side',(2.4,-.5,1.25),(0,0,1.05),190,1.3)
        s.render.filepath=f'{out}{a}-{k}-s.png'; bpy.ops.render.render(write_still=True)
