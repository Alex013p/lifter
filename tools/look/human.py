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
    ages={'child':{'child':.80,'young':.20},'young':{'young':1},'old':{'old':1},'mid':{'young':.55,'old':.45}}[age]; t={}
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
def align(a,b):
    """Найкоротший поворот напрямку a в напрямок b"""
    a=a/np.linalg.norm(a); b=b/np.linalg.norm(b); c=np.cross(a,b); s=np.linalg.norm(c)
    if s<1e-6: return np.eye(3) if a@b>0 else rot((0,0,1),180)
    return rot(c/s,np.degrees(np.arctan2(s,a@b)))
def reach(side,to,elbow,fingers=None,palm=None):
    """Рука дотягується до точки. to: (кістка, x, y, z) - точка в позі спокою, їде разом із кісткою.
    elbow - куди дивиться лікоть, fingers і palm - куди пальці й долоня. Усе для лівої руки, праву віддзеркалюємо"""
    m=np.array((1,1,1) if side=='L' else (-1,1,1)); u,l,w=(q+side for q in('upperarm01.','lowerarm01.','wrist.')); st={}
    d3=lambda q: np.array(q,float)*m
    def up(P,h,M):
        S=(P@np.r_[h[u],1])[:3]; T=(M[to[0]]@np.r_[d3(to[1:]),1])[:3]; a=np.linalg.norm(h[l]-h[u]); b=np.linalg.norm(h[w]-h[l])
        t=T-S; d=min(np.linalg.norm(t),.985*(a+b)); d=max(d,abs(a-b)*1.05); n=t/np.linalg.norm(t); k=(a*a-b*b+d*d)/(2*d)
        e=d3(elbow); e=e-(e@n)*n; e/=np.linalg.norm(e); E=S+n*k+e*np.sqrt(max(0,a*a-k*k)); st['E'],st['T']=E,S+n*d
        return align(h[l]-h[u],P[:3,:3].T@(E-S))
    def low(P,h,M): return align(h[w]-h[l],P[:3,:3].T@(st['T']-(P@np.r_[h[l],1])[:3]))
    def hand(P,h,M):
        if fingers is None: return np.eye(3)
        def frame(f,n): f=f/np.linalg.norm(f); n=n-(n@f)*f; n/=np.linalg.norm(n); return np.c_[f,n,np.cross(f,n)]
        f=h['finger3-1.'+side]-h[w]; n=np.cross(h['finger5-1.'+side]-h['finger2-1.'+side],f)*(1 if side=='L' else -1)
        return P[:3,:3].T@frame(d3(fingers),d3(palm))@frame(f,n).T
    return {u:up,l:low,w:hand}
def pose(v,p,extra=None):
    """p: {кістка: [(вісь, градуси), ...]} у світових осях або функція з reach. Повертає вершини й матриці кісток"""
    h=heads(v); M={}
    for b in sorted(ORDER,key=lambda q:q.startswith(('clavicle','shoulder','upperarm','lowerarm','wrist','finger','metacarpal'))): # руки останні: вони тягнуться й до ніг
        P=M.get(RIG[b]['parent'],np.eye(4)); R=np.eye(4)
        if b in p:
            r=p[b](P,h,M) if callable(p[b]) else np.eye(3)
            for ax,dg in ([] if callable(p[b]) else p[b]): r=rot(ax,dg)@r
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
