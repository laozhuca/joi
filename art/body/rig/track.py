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
    mask = np.zeros_like(fr[0]); cv2.rectangle(mask, (330, 230), (620, 720), 255, -1)
    p = cv2.goodFeaturesToTrack(fr[0], 120, .01, 9, mask=mask); P = [p[:, 0]]; cur = p
    for a, b in zip(fr[:-1], fr[1:]):
        cur = cv2.calcOpticalFlowPyrLK(a, b, cur, None, winSize=(25, 25), maxLevel=3)[0]; P.append(cur[:, 0])
    P = np.array(P); d = P - P[0]; N = len(P) - 1
    def band(lo, hi):
        t = np.median(d[:, (P[0, :, 1] >= lo) & (P[0, :, 1] < hi)], 1)
        t = t - np.linspace(0, 1, N+1)[:, None]*t[-1]                        # loop: end where it starts
        k = np.ones(7)/7
        return np.stack([np.convolve(np.r_[t[-4:-1, i], t[:, i], t[1:4, i]], k, 'valid') for i in (0, 1)], 1)
    sh, hip = band(230, 450), band(560, 720)
    wav = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    a = np.frombuffer(wav, np.float32); step = 16000//24
    env = np.array([np.sqrt(np.mean(a[max(0, f*step-300):f*step+step]**2)) if f*step < len(a) else 0 for f in range(N+1)])
    env = np.convolve(np.clip((env - .02)/(np.percentile(env, 93) - .02), 0, 1), np.ones(5)/5, 'same')
    out[n] = {'shoulder': np.round(sh, 2).tolist(), 'hip': np.round(hip, 2).tolist(), 'voice': np.round(env, 3).tolist()}
    print(n, N+1, 'frames; shoulder rise against hips up to', round(float(-(sh[:, 1]-hip[:, 1]).min()), 1), 'px')
json.dump(out, open('talk_motion.json', 'w'))
