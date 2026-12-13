import numpy as np
E='../expr/'
STABLE=[1,4,5,6,168,197,195,33,133,362,263,98,327]
def sim2(A,B):
    ma,mb=A.mean(0),B.mean(0); Ac,Bc=A-ma,B-mb
    U,S,Vt=np.linalg.svd(Bc.T@Ac/len(A)); D=np.eye(2); D[1,1]=np.sign(np.linalg.det(U@Vt))
    R=U@D@Vt; s=np.trace(np.diag(S)@D)/(Ac**2).sum(1).mean(); t=mb-s*ma@R.T
    return s,R,t
Lh=np.load('../bald/lm-head.npy')
FL=lambda L: np.c_[L[:,0],-L[:,1]]
L0=FL(np.load(E+'lm-source.npy'))
s0,R0,t0=sim2(L0[STABLE],Lh[STABLE])
def src2head(P): return s0*P[:,:2]@R0.T+t0
def disp(name):
    L1=FL(np.load(E+f'lm-{name}.npy'))
    s,R,t=sim2(L1[STABLE,:2],L0[STABLE,:2]); L1b=s*L1[:,:2]@R.T+t     # into the source frame
    return src2head(L1b)-src2head(L0), s0*L1b, L1b                   # metres (xy)
if __name__=='__main__':
    r=np.linalg.norm(src2head(L0)-Lh,axis=1)*1000
    print('source->head landmark residual mm: stable %.2f all p50 %.2f p90 %.2f'%(r[STABLE].mean(),np.median(r),np.percentile(r,90)),'scale m/px',s0)
    for n in ['smile','wink','grin','laugh','surprise','pout','oh','ah','ee','fv']:
        d,_,_=disp(n); m=d*1000
        # corners 61/291, upper lid 159/386, lower lid 145/374, brow 105/334, cheek 50/280
        print(f'{n:9s} corners up {m[61,1]:5.1f} {m[291,1]:5.1f} out {-m[61,0]:5.1f} {m[291,0]:5.1f} | upper lid {m[159,1]:5.1f} {m[386,1]:5.1f} lower lid {m[145,1]:5.1f} {m[374,1]:5.1f} | brow {m[105,1]:5.1f} {m[334,1]:5.1f} | cheek {m[50,1]:5.1f} {m[280,1]:5.1f} | chin {m[152,1]:5.1f}')
