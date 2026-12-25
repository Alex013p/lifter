"""Світлини для альбому мешканців: людина на повен зріст, прозоре тло. Стіну її поверху гра підкладає сама."""
import sys
from people import *
import os
from paths import WORK
S=300; W_,H_=1.36,1.96
out=WORK+'out/album/'; os.makedirs(out,exist_ok=True)
for a in sys.argv[1].split(','):
    reset(); r=build(a,'idle'); r.rotation_euler[2]=math.radians(24)
    s,co=setup(int(W_*S),int(H_*S),H_,40); co.location=(0,-10,H_/2-.04); co.rotation_euler=(math.radians(90),0,0)
    world(.75,(.90,.94,1)); area('key',(-.7,-2.0,3.4),(0,0,1),95,1.4,(1,.94,.85)); area('r',(1.6,1.6,2.8),(0,0,1.2),55,1.0,(1,.97,.92))
    s.render.filepath=f'{out}{a}.png'; bpy.ops.render.render(write_still=True)
