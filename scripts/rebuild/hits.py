import numpy as np
class Hits:
  def __init__(s,V,F,box):
    T=V[F]; m=(T[:,:,0].max(1)>box[0])&(T[:,:,0].min(1)<box[1])&(T[:,:,1].max(1)>box[2])&(T[:,:,1].min(1)<box[3])
    s.T=T[m]; s.lo=s.T[:,:,:2].min(1); s.hi=s.T[:,:,:2].max(1)
  def z(s,x,y,front=True):
    sel=(s.lo[:,0]<=x)&(s.hi[:,0]>=x)&(s.lo[:,1]<=y)&(s.hi[:,1]>=y); T=s.T[sel]
    if not len(T): return np.nan
    a,b,c=T[:,0],T[:,1],T[:,2]
    d=(b[:,1]-c[:,1])*(a[:,0]-c[:,0])+(c[:,0]-b[:,0])*(a[:,1]-c[:,1])
    l1=((b[:,1]-c[:,1])*(x-c[:,0])+(c[:,0]-b[:,0])*(y-c[:,1]))/d
    l2=((c[:,1]-a[:,1])*(x-c[:,0])+(a[:,0]-c[:,0])*(y-c[:,1]))/d
    l3=1-l1-l2; ok=(l1>=0)&(l2>=0)&(l3>=0)
    z=(l1*a[:,2]+l2*b[:,2]+l3*c[:,2])[ok]
    return z.max() if len(z) else np.nan
