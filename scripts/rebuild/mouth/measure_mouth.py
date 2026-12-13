# The mouth when closed (the head with the closing morph): its corners, tilt,
# the line between the lips and the depth of the lips' front, as avatar.js's MOUTH.
import numpy as np, sys
sys.path.insert(0,'../bald'); from hits import Hits
B='../bald/'
HV=np.load(B+'head100k-V.npy').astype(float); HF=np.load(B+'head100k-F.npy')
MV=HV+np.load('close-D3.npy')
L=np.load('lm-closed.npy')
c0,c1=L[61],L[291]
center=(c0+c1)/2; ang=np.arctan2(c1[1]-c0[1],c1[0]-c0[0]); hw=np.hypot(*(c1-c0))/2
du=np.array([np.cos(ang),np.sin(ang)]); dv=np.array([-du[1],du[0]])
# the line between the lips: mean of the inner upper and lower lip landmarks
UP=[78,191,80,81,82,13,312,311,310,415,308]; LO=[78,95,88,178,87,14,317,402,318,324,308]
P=(L[UP]+L[LO])/2
s=(P-center)@du/hw; v=(P-center)@dv
line=np.polyfit(s,v,4)
H=Hits(MV,HF,(-0.08,0.08,0.38,0.5))
ss=np.linspace(-1.4,1.4,29); z=[]
for si in ss:
  sc=np.clip(si,-1,1); p=center+du*si*hw+dv*np.polyval(line,sc)
  z.append(max(H.z(p[0],p[1]+dy) for dy in np.linspace(-0.003,0.003,7)))
z=np.array(z); print("z",(z*1000).round(1).tolist())
ok=np.isfinite(z); depth=np.polyfit(ss[ok],z[ok],2)
print('center',center.round(5).tolist(),'angle',round(ang,4),'halfWidth',round(hw,5))
print('line',[round(x,6) for x in line]); print('line fit resid mm',np.abs(np.polyval(line,s)-v).max()*1000)
print('depth',[round(x,6) for x in depth]); print('depth resid mm',np.nanmax(np.abs(np.polyval(depth,ss)-z))*1000)
