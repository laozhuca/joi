"""Track torso sway, breathing and speech loudness in the two talking videos -> talk_motion.json"""
import cv2, numpy as np, json, subprocess
out = {}
for n in ('down', 'gesture'):
    path = f'../../videos/body/joi-talk-{n}.mp4'
    cap = cv2.VideoCapture(path); fr = []
    while True:
        ok, im = cap.read()
        if not ok: break
        fr.append(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY))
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
    out[n] = {'shoulder': np.round(sh, 2).tolist(), 'hip': np.round(hip, 2).tolist(), 'voice': np.round(env, 3).tolist()}
    print(n, N+1, 'frames; shoulder rise against hips up to', round(float(-(sh[:, 1]-hip[:, 1]).min()), 1), 'px')
json.dump(out, open('talk_motion.json', 'w'))
