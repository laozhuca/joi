import base64, json, sys, urllib.request
name = sys.argv[1]
b64 = base64.b64encode(open(f'/home/user/joi/art/expressions/{name}.jpg','rb').read()).decode()
body = {"image_url": "data:image/jpeg;base64,"+b64, "should_texture": False, "ai_model": "latest"}
req = urllib.request.Request("https://api.meshy.ai/openapi/v1/image-to-3d", data=json.dumps(body).encode(),
    headers={"Content-Type":"application/json","Authorization":"Bearer proxy-injected"})
try: r = json.load(urllib.request.urlopen(req, timeout=120))
except urllib.error.HTTPError as e: print(name, e.code, e.read()[:400].decode()); sys.exit(1)
print(name, r["result"])
