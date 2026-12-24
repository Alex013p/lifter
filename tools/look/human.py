"""Людина з CC0-моделі MakeHuman/MPFB2: форма, поза, одяг. Без Blender: лише numpy."""
import json, gzip, numpy as np
from paths import WORK
D=WORK+'anny/data/mpfb2/'
VS=[];FACES={};cur=None
for l in open(D+'3dobjs/base.obj'):
    if l[:2]=='v ': VS.append([float(q) for q in l.split()[1:4]])
    elif l[:2]=='g ': cur=l[2:].strip()
    elif l[:2]=='f ': FACES.setdefault(cur,[]).append([int(q.split('/')[0])-1 for q in l.split()[1:]])
VS=np.array(VS)
RIG=json.load(open(D+'rigs/standard/rig.default.json')); RIG=RIG.get('bones',RIG)
W=json.load(open(D+'rigs/standard/weights.default.json'))['weights']
JV={k:sorted({v for f in FACES[k] for v in f}) for k in FACES if k.startswith('joint')}
ORDER=[]
def _add(b):
    if b in ORDER: return
    p=RIG[b]['parent']
    if p: _add(p)
    ORDER.append(b)
for b in RIG: _add(b)
WM=np.zeros((len(VS),len(ORDER)))
for b,lst in W.items():
    for i,x in lst: WM[i,ORDER.index(b)]=x
_s=WM.sum(1); WM[_s==0,ORDER.index('root')]=1; WM/=WM.sum(1,keepdims=True)
_tc={}
def target(path):
    if path not in _tc:
        i=[];d=[]
        for l in gzip.open(D+'targets/'+path+'.target.gz','rt'):
            q=l.split()
            if len(q)==4 and q[0][0]!='#': i.append(int(q[0])); d.append([float(z) for z in q[1:]])
        _tc[path]=(np.array(i,int),np.array(d,float).reshape(-1,3))
    return _tc[path]
def shape(targets):
    v=VS.copy()
    for p,k in targets.items():
        i,d=target(p); v[i]+=d*k
    return v
def macro(g,age,muscle='average',weight='average',race='caucasian',k=1.0):
    ages={'young':{'young':1},'old':{'old':1},'mid':{'young':.55,'old':.45}}[age]; t={}
    for a,x in ages.items():
        t[f'macrodetails/{race}-{g}-{a}']=x
        t[f'macrodetails/universal-{g}-{a}-{muscle}muscle-{weight}weight']=x
    return t
def rot(axis,deg):
    a=np.radians(deg);c,s=np.cos(a),np.sin(a);x,y,z=np.array(axis,float)/np.linalg.norm(axis);C=1-c
    return np.array([[c+x*x*C,x*y*C-z*s,x*z*C+y*s],[y*x*C+z*s,c+y*y*C,y*z*C-x*s],[z*x*C-y*s,z*y*C+x*s,c+z*z*C]])
def heads(v):
    h={}
    for b in ORDER:
        q=RIG[b]['head']
        s=q['strategy']
        if s=='CUBE': h[b]=v[JV[q['cube_name']]].mean(0)
        elif s=='VERTEX': h[b]=v[q['vertex_index']]
        elif s=='MEAN': h[b]=v[q['vertex_indices']].mean(0)
        else: raise Exception(s)
    return h
def pose(v,p,extra=None):
    """p: {кістка: [(вісь, градуси), ...]} у світових осях. Повертає вершини й матриці кісток"""
    h=heads(v); M={}
    for b in ORDER:
        P=M.get(RIG[b]['parent'],np.eye(4)); R=np.eye(4)
        if b in p:
            r=np.eye(3)
            for ax,dg in p[b]: r=rot(ax,dg)@r
            R[:3,:3]=r; R[:3,3]=h[b]-r@h[b]
        M[b]=P@R
    A=np.stack([M[b] for b in ORDER]); T=np.einsum('vb,bij->vij',WM,A)
    vh=np.c_[v,np.ones(len(v))]
    return np.einsum('vij,vj->vi',T,vh)[:,:3],M,h
X,Y,Z=(1,0,0),(0,1,0),(0,0,1)
def normals(v,faces):
    n=np.zeros_like(v)
    for f in faces:
        a=np.cross(v[f[1]]-v[f[0]],v[f[2]]-v[f[0]])
        for i in f: n[i]+=a
    l=np.linalg.norm(n,axis=1,keepdims=True); l[l==0]=1
    return n/l
def to_blender(v): return np.c_[v[:,0],-v[:,2],v[:,1]]/10
