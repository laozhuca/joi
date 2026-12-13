# Push the inside of the mouth (teeth, tongue, inner lips) back behind the
# closed lips, as a smooth field: each part moves back by about as much as its
# neighbours, so the teeth go back whole instead of crumpling onto the lips.
import numpy as np
from scipy import ndimage as ndi
def smooth_tuck(MV, ins, Hc, gap=0.0025, rad=0.004):
  P=MV[ins]
  fc=np.array([Hc.z(x,y) for x,y in P[:,:2]])
  need=np.where(np.isfinite(fc), np.maximum(P[:,2]-(fc-gap),0), 0)
  win=(-0.06,0.06,0.36,0.48); n=240; mpp=0.12/n
  c=np.clip(((P[:,0]-win[0])/mpp).astype(int),0,n-1); r=np.clip(((win[3]-P[:,1])/mpp).astype(int),0,n-1)
  G=np.zeros((n,n)); np.maximum.at(G,(r,c),need)
  k=int(rad/mpp); G=ndi.maximum_filter(G,size=2*k+1); G=ndi.gaussian_filter(G,k/2)
  push=np.maximum(G[r,c],need)
  MV[ins,2]-=push
  return (need>0).sum()
