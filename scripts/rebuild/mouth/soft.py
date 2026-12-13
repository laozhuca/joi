# Soft moves: a field of displacements wanted at some vertices (with a
# confidence each) is spread over their neighbours with a Gaussian, so a
# vertex never moves alone. Large radius first for the big shape, then smaller
# for the detail.
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
import scipy.sparse as sp

def gauss_field(P, R, C, sigma):
  """Normalized Gaussian blend of displacements R (n,3) with confidences C (n)
  at points P, evaluated at P. Returns field (n,3) and support (n) in 0..1,
  how much wanted motion is nearby (weights' share that had any confidence)."""
  if sigma >= 0.0025:
    cell = sigma / 2.5
    lo = P.min(0) - 3 * sigma; dims = np.ceil((P.max(0) + 3 * sigma - lo) / cell).astype(int) + 1
    idx = np.floor((P - lo) / cell).astype(int)
    def splat(vals):
      G = np.zeros(dims, np.float32); np.add.at(G, tuple(idx.T), vals); return ndi.gaussian_filter(G, sigma / cell, mode='constant')
    def sample(G):
      return ndi.map_coordinates(G, ((P - lo) / cell - 0.0).T, order=1, mode='nearest')
    cw = sample(splat(C)); one = sample(splat(np.ones(len(P))))
    F = np.stack([sample(splat(C * R[:, k])) for k in range(3)], 1)
  else:
    t = cKDTree(P); M = t.sparse_distance_matrix(t, 3 * sigma, output_type='coo_matrix')
    w = np.exp(-0.5 * (M.data / sigma) ** 2); W = sp.csr_matrix((w, (M.row, M.col)), shape=(len(P), len(P))) + sp.identity(len(P))
    cw = W @ C; one = np.asarray(W.sum(1)).ravel(); F = W @ (C[:, None] * R)
  field = F / np.maximum(cw, 1e-9)[:, None]
  support = np.clip(cw / np.maximum(one, 1e-9), 0, 1)
  return field, support

def soft_fit(P, target_fn, sigmas, gain=lambda s: np.clip(s * 3, 0, 1), log=print):
  """Move points P towards target_fn(P) -> (targets, confidence), coarse to
  fine. Returns the total displacement."""
  D = np.zeros_like(P)
  for sg in sigmas:
    T, C = target_fn(P + D)
    R = T - (P + D)
    f, sup = gauss_field(P + D, R, C, sg)
    D += f * gain(sup)[:, None]
    log('  sigma %.1f mm: wanted p90 %.2f mm, max %.2f mm' % (sg * 1000, np.percentile(np.linalg.norm(R[C > 0], axis=1), 90) * 1000, np.linalg.norm(R[C > 0], axis=1).max() * 1000))
  return D
