"""Track torso sway, breathing and speech loudness in the two talking videos -> talk_motion.json"""
import cv2, numpy as np, json, subprocess
H_, W_ = 1280, 960
yy, xx = np.mgrid[0:H_, 0:W_]; _u = (xx - W_/2)/W_; _v = (yy - H_/2)/H_
BASIS = np.stack([_u**i * _v**j for i in range(5) for j in range(5-i)], -1).astype(np.float32)

def mask_of(im):
    """figure pixels against the smoothly shaded backdrop"""
    out = ((xx < 200) | (xx > 760)) & (yy % 7 == 0) & (xx % 7 == 0)
    bg = np.stack([BASIS @ np.linalg.lstsq(BASIS[out], im[:, :, c][out].astype(np.float32), rcond=None)[0] for c in range(3)], -1)
    m = (np.abs(im - bg).sum(2) > 17).astype(np.uint8)
    return cv2.morphologyEx(cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3))), cv2.MORPH_CLOSE, np.ones((5, 5)))

def turning(col, fr):
    """Turn and slide of the torso. The outline shows the slide; the midline (bra centre, navel, bikini
    centre) moving inside the outline shows the body turning."""
    n = len(fr); masks = [mask_of(i) for i in col]
    def outline(rows):
        C = np.full((len(rows), n), np.nan); w0 = {}
        for f, m in enumerate(masks):
            for j, y in enumerate(rows):
                a = b = 480 if f == 0 or np.isnan(C[j, f-1]) else int(C[j, f-1])
                r = m[y]
                while a > 1 and r[a-1]: a -= 1
                while b < W_-2 and r[b+1]: b += 1
                if f == 0: w0[j] = b - a
                if abs((b - a) - w0[j]) <= 18: C[j, f] = (a + b)/2       # otherwise an arm has joined the outline
        D = []
        for v in C[np.isfinite(C).sum(1) > n*.45]:
            ok = np.isfinite(v); v = np.interp(np.arange(n), np.nonzero(ok)[0], v[ok]); D.append(v - v[0])
        return np.median(D, 0)
    def midline(x0, y0, x1, y1):
        mask = np.zeros_like(fr[0]); mask[y0:y1, x0:x1] = 1
        cur = cv2.goodFeaturesToTrack(fr[0], 30, .01, 4, mask=mask); X = [cur[:, 0]]
        for f in range(1, n):
            cur = cv2.calcOpticalFlowPyrLK(fr[f-1], fr[f], cur, None, winSize=(25, 25), maxLevel=3)[0]; X.append(cur[:, 0])
        X = np.array(X); return np.median(X - X[0], 1)[:, 0]
    out = {}
    for name, rows, box in (('chest', range(400, 481, 4), (462, 360, 522, 415)), ('waist', range(430, 541, 5), (455, 470, 530, 530)),
                            ('hips', range(530, 661, 5), (455, 575, 540, 640))):
        o = outline(list(rows)); out[name] = (o, midline(*box) - o)
    def smooth_loop(v):
        v = v - np.linspace(0, 1, n)*v[-1]
        return np.convolve(np.r_[v[-7:-1], v, v[1:7]], np.ones(13)/13, 'valid')
    DEPTH = 60                                                           # px from the body's axis out to its front
    yaw = lambda px: np.degrees(np.arcsin(np.clip(px/DEPTH, -.34, .34)))
    return {'chest_yaw': yaw(smooth_loop(out['chest'][1])), 'hip_yaw': yaw(smooth_loop((out['waist'][1] + out['hips'][1])/2)),
            'chest_slide': smooth_loop(out['chest'][0]), 'hip_slide': smooth_loop((out['waist'][0] + out['hips'][0])/2)}

out = {}
for n in ('down', 'gesture'):
    path = f'../../videos/body/joi-talk-{n}.mp4'
    cap = cv2.VideoCapture(path); fr, col = [], []
    while True:
        ok, im = cap.read()
        if not ok: break
        col.append(im); fr.append(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY))
    N = len(fr) - 1
    figure = np.zeros_like(fr[0])
    cap = cv2.VideoCapture(path); im = cap.read()[1]
    bg = np.median(np.r_[im[:, :30].reshape(-1, 3), im[:, -30:].reshape(-1, 3)], 0)
    figure[np.abs(im.astype(float) - bg).sum(2) > 28] = 1
    def region(y0, y1):
        """Shift and tilt of one part of the body, fitted to points inside its outline."""
        mask = np.zeros_like(figure); mask[y0:y1, 300:660] = 1
        p = cv2.goodFeaturesToTrack(fr[0], 150, .005, 6, mask=cv2.erode(figure*mask, np.ones((5, 5)))); cur = p; t = []
        centre = np.r_[p[:, 0].mean(0), 1]
        for f in range(N+1):
            if f: cur = cv2.calcOpticalFlowPyrLK(fr[f-1], fr[f], cur, None, winSize=(31, 31), maxLevel=3)[0]
            M = cv2.estimateAffinePartial2D(p, cur, ransacReprojThreshold=3)[0]
            t.append(np.r_[M @ centre - centre[:2], np.degrees(np.arctan2(M[1, 0], M[0, 0]))])
        t = np.array(t); t -= np.linspace(0, 1, N+1)[:, None]*t[-1]           # loop: end where it starts
        k = np.ones(9)/9
        return np.stack([np.convolve(np.r_[t[-5:-1, i], t[:, i], t[1:5, i]], k, 'valid') for i in range(3)], 1)
    sh, hip = region(250, 350), region(580, 700)                             # x px, y px, tilt degrees
    wav = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    a = np.frombuffer(wav, np.float32); step = 16000//24
    env = np.array([np.sqrt(np.mean(a[max(0, f*step-300):f*step+step]**2)) if f*step < len(a) else 0 for f in range(N+1)])
    env = np.convolve(np.clip((env - .02)/(np.percentile(env, 93) - .02), 0, 1), np.ones(5)/5, 'same')
    turn = turning(col, fr)
    for k, v in turn.items(): print(n, k, 'from', round(float(v.min()), 1), 'to', round(float(v.max()), 1))
    out[n] = {**{k: np.round(v, 2).tolist() for k, v in turn.items()}, 'shoulder': np.round(sh, 2).tolist(), 'hip': np.round(hip, 2).tolist(), 'voice': np.round(env, 3).tolist()}
    print(n, N+1, 'frames; shoulder rise against hips up to', round(float(-(sh[:, 1]-hip[:, 1]).min()), 1), 'px')

# hands-down video: follow landmarks on the body, so the rig can be posed to match them (video pixels)
MARKS = {'tie_left': (373, 536), 'tie_right': (562, 572), 'navel': (481, 513), 'bikini': (468, 652),
         'bra': (495, 397), 'corner_left': (416, 414), 'notch': (486, 279)}
cap = cv2.VideoCapture('../../videos/body/joi-talk-down.mp4'); fr = []
while True:
    ok, im = cap.read()
    if not ok: break
    fr.append(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY))
pts = np.array(list(MARKS.values()), np.float32)[:, None]; cur = pts; path = [pts[:, 0]]
for a, b in zip(fr[:-1], fr[1:]):
    cur = cv2.calcOpticalFlowPyrLK(a, b, cur, None, winSize=(31, 31), maxLevel=3)[0]; path.append(cur[:, 0])
path = np.array(path); d = path - path[0]; d -= np.linspace(0, 1, len(d))[:, None, None]*d[-1]
for name, v in zip(MARKS, np.ptp(d, 0)): print('mark', name, 'moves', v.round())
out['down']['marks'] = {k: np.round(d[:, i], 2).tolist() for i, k in enumerate(MARKS)}
json.dump(out, open('talk_motion.json', 'w'))
