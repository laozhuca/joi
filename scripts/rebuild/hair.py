import numpy as np, trimesh, cv2, sys
from scipy.spatial import cKDTree
sys.path.insert(0,'.'); from rast import raster
V=np.load('head100k-V.npy').astype(float); F=np.load('head100k-F.npy')
head=trimesh.Trimesh(V,F,process=False); vn=head.vertex_normals
bv=np.load('../lash/v.npy'); bf=np.load('../lash/F.npy'); tcol=np.load('../lash/tcol.npy')
# signed distance of old verts from new head (dense sample of new surface)
pts,fi=trimesh.sample.sample_surface(head,3_000_000,seed=1); nrm=head.face_normals[fi]
tree=cKDTree(pts); d,i=tree.query(bv); sd=np.einsum('ij,ij->i',bv-pts[i],nrm[i])
np.save('old-sd.npy',sd)
tsd=sd[bf].mean(1); tmin=sd[bf].min(1)
sat=tcol.max(1)-tcol.min(1); lum=tcol.mean(1)
np.save('old-tsd.npy',tsd)
print(np.percentile(np.abs(sd),[10,50,90]))
