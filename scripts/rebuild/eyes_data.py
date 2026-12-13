# Writes public/eyes-data.js from eyes.json (measure_eyes.py).
import json
E=json.load(open('eyes.json'))
f=lambda a,p=5: '['+', '.join(f'{x:.{p}f}'.rstrip('0').rstrip('.') for x in a)+']'
out=["""// Measured on the head model (models/joi-head.glb) by scripts/rebuild/measure_eyes.py
// and eyes_data.py: do not edit by hand. Per eye, in the model's space (metres, y up
// from the base of the bust, z towards the viewer):
//   center, radius: the eyeball; iris, irisDeg: the painted iris's centre and its
//     size on the ball; box: what the cut-away mask (models/eyes/mask-*.png) covers;
//   inner, outer: the corners of the opening; top, bot: how far the opening reaches
//     above and below the corner-to-corner line at 41 points from inner to outer;
//   rim: how far forward the lower lid is 0, 0.5 .. 2.5 mm below the opening there;
//   lashZ: the skin's depth along the top of the opening at t = -0.1, -0.05 .. 1.3
//     along the eye; surface: the skin's depth around the eye, a quadratic in
//     (x, y) - at: k[0] + k[1] x + k[2] y + k[3] x² + k[4] y² + k[5] x y.
export const EYEBALLS = ["""]
for e in E:
  out += ["  {",
    f"    name: '{e['name']}', center: {f(e['center'])}, radius: {e['radius']},",
    f"    iris: {f(e['iris'])}, irisDeg: {e['irisDeg']},",
    f"    box: {f(e['box'],4)},",
    f"    inner: {f(e['inner'])}, outer: {f(e['outer'])},",
    f"    top: {f([x/1000 for x in e['top']],5)},",
    f"    bot: {f([x/1000 for x in e['bot']],5)},",
    "    rim: ["+", ".join(f([x/1000 for x in r],4) for r in e['rim'])+"],",
    f"    lashZ: {f(e['lashZ'],4)},",
    f"    surface: {{ at: {f(e['surface']['at'])}, k: {f(e['surface']['k'],5)} }},",
    "  },"]
out.append("];\n")
open('/home/user/joi/public/eyes-data.js','w').write("\n".join(out))
