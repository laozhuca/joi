# Texture fixes for the T-pose model (run from rig_tpose.py before rigging; uses mesh, np, bpy).
import cv2

img = [n for n in mesh.data.materials[0].node_tree.nodes if n.type == 'BSDF_PRINCIPLED'][0].inputs['Base Color'].links[0].from_node.image
S_ = img.size[0]
px = np.empty(S_ * S_ * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(S_, S_, 4)
rgb = (px[..., :3] * 255).round().astype(np.uint8)

# position on the body of every texel
mesh.data.calc_loop_triangles()
uv = np.array([d.uv for d in mesh.data.uv_layers.active.data]) * S_ - .5
co = np.array([v.co for v in mesh.data.vertices])
P = np.full((S_, S_, 3), np.nan, np.float32)
for t in mesh.data.loop_triangles:
    a, b, c = uv[list(t.loops)]
    lo = np.clip(np.floor(np.minimum(np.minimum(a, b), c)).astype(int), 0, S_ - 1)
    hi = np.clip(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int), 0, S_ - 1)
    det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if abs(det) < 1e-9: continue
    x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
    u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / det
    v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / det
    ins = (u >= -.05) & (v >= -.05) & (u + v <= 1.05)
    w = np.stack([1 - u - v, u, v], -1)[ins]
    P[y[ins], x[ins]] = w @ co[list(t.vertices)]
X, Y, Z = P[..., 0], P[..., 1], P[..., 2]
grow = lambda m, k: cv2.dilate(m.astype(np.uint8), np.ones((k, k), np.uint8))
med = cv2.medianBlur(rgb, 21).astype(int); hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
hands = np.abs(X) > .60
grey = hands & ((hsv[..., 1] < 30) | (hsv[..., 2] < 150))                  # white and dark smears between fingers
redness = rgb[..., 0].astype(int) - rgb[..., 1]
tag = (Z > .90) & (Z < 1.03) & (X < -.04) & (Y < 0) & ((redness > 55) | ((redness - (med[..., 0] - med[..., 1])) > 22))
lum = rgb.astype(int).sum(2)
dot = (Z > .45) & (Z < .82) & (med.sum(2) - lum > 60)                      # specks on the thighs
for name, m, k in (('finger smears', grey, 5), ('hip tag', tag, 11), ('thigh specks', dot, 7)):
    print(name, int(m.sum()), 'texels')
    rgb = cv2.inpaint(rgb, grow(m, k), 6, cv2.INPAINT_TELEA)
# soften the stitched lines along the fingers
rgb[hands] = (.35 * rgb[hands] + .65 * cv2.medianBlur(rgb, 9)[hands]).round().astype(np.uint8)
# even out the pink blotches at the elbows (and tone the knees down a little)
lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
ramp = lambda d, inner, outer: np.clip((outer - d) / (outer - inner), 0, 1)
for centre, half, near, amount in ((.355, .07, (np.abs(X) > .20) & (np.abs(X) < .52) & (Z > 1.2), .8),
                                   (.48, .06, (Z > .30) & (Z < .66), .45)):
    along = np.abs(X) if centre < .4 else Z
    skin = near & (np.abs(along - centre) > half) & (hsv[..., 1] > 25)
    ref = np.median(lab[skin], axis=0)
    w = np.nan_to_num(ramp(np.abs(along - centre), half * .6, half * 1.4)) * near * amount
    lab[..., 1] -= w * np.maximum(lab[..., 1] - ref[1], 0)
    lab[..., 0] += w * np.maximum(ref[0] - lab[..., 0], 0) * .5
px[..., :3] = cv2.cvtColor(lab.round().clip(0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB) / 255
img.pixels.foreach_set(px.ravel()); img.pack()

