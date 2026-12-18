import json, random, subprocess, sys, time
D='/tmp/claude-0/s/810737399761/scratchpad/comfy'; OUT='/home/user/joi/art/videos/body'
B='https://cloud.comfy.org'; H=['-H','X-API-Key: proxy-injected']
def curl(*a): return subprocess.run(['curl','-sS','--fail-with-body',*H,*a],capture_output=True,text=True,check=True).stdout
PROMPT=("Use the provided image as the first frame. A full-body shot of Joi, a slim young woman with short white bob hair, in a white string bikini, barefoot, "
 "standing in a plain warm cream studio. She is already mid-stride and keeps walking naturally toward the camera with a light, graceful, relaxed gait, continuous steps from the first frame, "
 "her arms swinging gently in rhythm with her steps, hips moving naturally, her short hair bouncing softly with each step, a calm soft expression. "
 "The camera slowly tracks backward so her whole body from head to feet stays in frame the entire time. Soft warm even light, the same painterly soft illustration look and warm colours as the image, "
 "consistent face, body and proportions, smooth natural motion, correct anatomy, five fingers on each hand. Quiet room, only soft footsteps. No text, no music.")
name=sys.argv[1] if len(sys.argv)>1 else 'walk'; seconds=int(sys.argv[2]) if len(sys.argv)>2 else 6
up=json.loads(curl('-F',f'image=@{D}/walk-start.png',B+'/api/upload/image'))
a=json.load(open(f'{D}/ltx_api.json'))
for k in list(a):
    a[k].pop('_meta',None)
for k in ('251:204','39','251:214','251:195'): a.pop(k,None)      # no end-frame guide
a['251:210']['inputs']['video_latent']=['251:206',2]
for k in ('251:200','251:235'): a[k]['inputs']['positive']=['251:206',0]; a[k]['inputs']['negative']=['251:206',1]
a['251:206']['inputs']['strength']=1.0
a['31']['inputs']['image']=up['name']
a['251:252']['inputs']['value']=PROMPT; a['251:250']['inputs']['value']=False
a['251:215']['inputs']['value']=768; a['251:216']['inputs']['value']=1024
a['251:198']['inputs']['value']=seconds; a['251:205']['inputs']['value']=24
a['251:196']['inputs']['noise_seed']=random.randint(1,2**48)
a['68']['inputs']['filename_prefix']=f'video/joi-{name}'
json.dump({'prompt':a},open(f'{D}/req-{name}.json','w'))
r=json.loads(curl('-H','Content-Type: application/json','--data-binary',f'@{D}/req-{name}.json',B+'/api/prompt'))
j=r['prompt_id']; print(name,j,r.get('node_errors'),flush=True); t0=time.time()
while time.time()-t0<3000:
    time.sleep(20); s=json.loads(curl(f'{B}/api/job/{j}/status')).get('status')
    if s in ('success','completed'):
        h=json.loads(curl(f'{B}/api/history_v2/{j}')); h=h.get(j,h); o=h['outputs']['68']; f=(o.get('images') or o.get('videos') or o.get('gifs'))[0]
        subprocess.run(['curl','-sS','-L','--fail',*H,'-o',f'{OUT}/joi-{name}.mp4','-G',B+'/api/view','--data-urlencode','filename='+f['filename'],'--data-urlencode','subfolder='+f.get('subfolder',''),'--data-urlencode','type=output'],check=True)
        print('done',int(time.time()-t0),'s'); break
    if s in ('error','failed','cancelled'): print('FAIL',s, curl(f'{B}/api/job/{j}/status')[:800]); break
