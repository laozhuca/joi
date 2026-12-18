import numpy as np
a=np.load('img2d.npy'); w=np.load('w3d.npy'); n=len(a)
def sm(x,k=5): 
    p=np.pad(x,(k//2,k//2),mode='edge'); return np.convolve(p,np.ones(k)/k,mode='valid')
L,R=0,1
la,ra=a[:,27,:2],a[:,28,:2]
diff=sm(la[:,1]-ra[:,1])          # which foot is lower (image y down)
x=diff-diff.mean(); ac=np.correlate(x,x,'full')[n-1:]; ac/=ac[0]
per=np.argmax(ac[10:80])+10; print('gait cycle (2 steps) frames',per,'=%.2fs'%(per/24),' steps/min %.0f'%(2*60*24/per), 'autocorr %.2f'%ac[per])
hip=(a[:,23,:2]+a[:,24,:2])/2; sh=(a[:,11,:2]+a[:,12,:2])/2; hw=np.linalg.norm(a[:,23,:2]-a[:,24,:2],axis=1).mean()
H=np.nanmedian(np.maximum(a[:,29,1],a[:,30,1])-a[:,0,1])/0.9   # approx body height in px (nose->heel ~0.9 H)
print('body height px ~%.0f  hip width px %.0f'%(H,hw))
print('hip side sway (px p2p) %.1f = %.3f H'%(np.ptp(sm(hip[:,0])),np.ptp(sm(hip[:,0]))/H))
print('hip bob (px p2p) %.1f = %.3f H'%(np.ptp(sm(hip[:,1])-np.polyval(np.polyfit(range(n),hip[:,1],1),range(n))),np.ptp(sm(hip[:,1])-np.polyval(np.polyfit(range(n),hip[:,1],1),range(n)))/H))
ang=lambda p,q: np.degrees(np.arctan2(a[:,q,1]-a[:,p,1],a[:,q,0]-a[:,p,0]))
pr=sm(ang(24,23)); sr=sm(ang(12,11)); print('pelvis roll p2p %.1f deg, shoulder roll p2p %.1f deg'%(np.ptp(pr-np.median(pr)),np.ptp(sr-np.median(sr))))
# 3D (world, metres, hip-centred): y down, z toward camera negative
def jang(p,q,r):
    u=w[:,p]-w[:,q]; v=w[:,r]-w[:,q]; return np.degrees(np.arccos(np.sum(u*v,1)/np.linalg.norm(u,axis=1)/np.linalg.norm(v,axis=1)))
for nm,(h,k,an) in {'L':(23,25,27),'R':(24,26,28)}.items():
    kf=180-sm(jang(h,k,an)); print(nm,'knee flex min %.0f max %.0f'%(kf.min(),kf.max()))
    th=sm(np.degrees(np.arctan2(-(w[:,k,2]-w[:,h,2]),w[:,k,1]-w[:,h,1])))   # thigh forward angle
    print(nm,'thigh swing fwd %.0f back %.0f'%(th.max(),th.min()))
for nm,(s,e,wr) in {'L':(11,13,15),'R':(12,14,16)}.items():
    sw=sm(np.degrees(np.arctan2(-(w[:,e,2]-w[:,s,2]),w[:,e,1]-w[:,s,1])))
    el=180-sm(jang(s,e,wr)); ab=sm(np.degrees(np.arctan2(np.abs(w[:,e,0]-w[:,s,0]),w[:,e,1]-w[:,s,1])))
    print(nm,'upper-arm swing fwd %.0f back %.0f, elbow flex %.0f..%.0f, arm out from body %.0f deg'%(sw.max(),sw.min(),el.min(),el.max(),ab.mean()))
np.save('per.npy',per)
