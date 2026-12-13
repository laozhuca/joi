# usage: python3 gen.py src.png outname "prompt" [model]
import base64, json, sys, urllib.request
src, name, prompt = sys.argv[1:4]
model = sys.argv[4] if len(sys.argv) > 4 else "gemini-2.5-flash-image"
b64 = base64.b64encode(open(src, 'rb').read()).decode()
body = {"contents": [{"parts": [{"text": prompt}, {"inline_data": {"mime_type": "image/png", "data": b64}}]}],
        "generationConfig": {"responseModalities": ["IMAGE"]}}
req = urllib.request.Request(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
    data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
try:
    r = json.load(urllib.request.urlopen(req, timeout=240))
except urllib.error.HTTPError as e:
    print(e.code, e.read()[:600].decode()); sys.exit(1)
for part in r["candidates"][0]["content"]["parts"]:
    d = part.get("inlineData") or part.get("inline_data")
    if d:
        ext = "png" if "png" in d["mimeType" if "mimeType" in d else "mime_type"] else "jpg"
        open(f"{name}.{ext}", "wb").write(base64.b64decode(d["data"])); print("ok", name); break
else:
    print(json.dumps(r)[:800]); sys.exit(1)
