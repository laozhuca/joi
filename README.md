# Joi — a voice chat bot with a talking 3D avatar

Talk to Joi with your voice, hear her answer, and watch her talk back.

**Live demo:** https://laozhuca.github.io/joi/ (open it in Chrome or Edge; no key or sign-in needed)

- **Voice in** — browser speech recognition (Web Speech API). Tap the mic or press <kbd>Space</kbd>. Hands-free mode starts listening again after Joi finishes.
- **Brain** — DeepSeek V4 Flash through OpenRouter, called by Joi's own reply server (`server/joi.py`), which holds the key, so visitors need none. When that server can't be reached, a small model (SmolLM2) runs in the visitor's browser instead. This is the same setup as [Navigator](https://github.com/laozhuca/navigator).
- **Voice out** — [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)'s "Heart" voice (warm, American), a natural-sounding open voice model that runs in the visitor's browser (`public/voice.js`). A loading bar covers the page while the avatar and the voice model download (about 110 MB the first time, then cached). There is no robotic fallback: replies that aren't in English, or any reply if the voice fails to load, are shown as text only. On the local server, ElevenLabs takes over when `ELEVENLABS_API_KEY` is set. Add `?gpu` to the page address to run Kokoro on the graphics card (WebGPU): much faster, but a ~330 MB first download.
- **Avatar** — a 3D girl generated, textured, rigged and animated with **Meshy AI**, rendered with three.js. While Joi talks, her mouth opens with the voice level, and her head nods and tilts. A Meshy idle animation runs underneath, and her head keeps turning back to face you.

![Joi](public/models/avatar.png)

## Run it

```bash
npm install
npm start
```

In a second terminal, start the reply server (Python 3.10+, standard library only):

```bash
OPENROUTER_API_KEY=... ALLOWED_ORIGINS=http://localhost:3000 python3 server/joi.py
```

Open http://localhost:3000 in Chrome or Edge. On localhost the page asks the reply server at `http://localhost:8080` first. Without it, the page uses the deployed server, and then the in-browser model. Speech recognition needs one of those browsers, and it only runs on `localhost` or HTTPS. Allow microphone access when the browser asks.

## Where replies come from

1. **Joi's reply server**, `server/joi.py`, copied from Navigator's. It sends the last 12 turns of the conversation, plus the visitor's time zone, to DeepSeek V4 Flash on OpenRouter. Questions that need live facts (weather, news, prices) get a 3-result OpenRouter web search, which costs extra per search; set `WEB_SEARCH=off` to turn it off. The server uses only the Python standard library and holds the OpenRouter key. It answers only `https://laozhuca.github.io`, allows each visitor 10 messages a minute and 300 a day, and stops after 5,000 replies a day. Messages are not logged.
2. **The in-browser model**, `public/model.js`, copied from Navigator's. If the server can't be reached, the page loads Transformers.js and SmolLM2 into the browser. It is slower and much simpler, but needs no server at all.

Joi's personality is `server/voice.txt`. The server re-reads it from GitHub (`main`) every 5 minutes, so a change to that file reaches the live server within about 10 minutes, with no deploy.

### Deploying the reply server

Needs `gcloud` signed in to the project:

```bash
PROJECT=your-project server/deploy.sh
```

The first run asks for an OpenRouter key and stores it in Secret Manager as `JOI_OPENROUTER_KEY`. Use a key made for Joi, with a credit limit set in OpenRouter: the server is public, and that limit caps what it can spend. Deployed to Navigator's project and region, the service gets the address the page already expects (`https://joi-oracle-14883962202.us-central1.run.app`). Deployed anywhere else, put the printed address in `servers` in `public/app.js`.

## GitHub Pages

`npm run build:pages` builds a static copy into `dist/`. `.github/workflows/pages.yml` rebuilds it on every push to `main` and publishes it to the `gh-pages` branch. ElevenLabs voices need the local Node server, so the Pages site uses the browser's built-in voices.

## The avatar (Meshy AI)

The repo already includes a generated avatar in `public/models/`:

| File | What it is |
|---|---|
| `avatar.glb` | Meshy text-to-3D model (preview → PBR refine), auto-rigged by Meshy |
| `anim-idle.glb` | Meshy animation-library idle clip for that rig |
| `avatar.png` | Thumbnail |
| `avatar.json` | Meshy task IDs and the prompt that made her |

To create a new character, run:

```bash
MESHY_API_KEY=... npm run avatar
# or change her look:
AVATAR_PROMPT="a cheerful girl with long red hair, denim jacket, A-pose" npm run avatar
# add more animation-library clips (name:action_id):
AVATAR_ANIMATIONS="idle:0,wave:<id>" npm run avatar
```

The script runs `text-to-3d` preview → refine → `rigging` → `animations` and downloads the GLBs. Generating the included avatar cost about 38 Meshy credits. You can resume a partial run with `--preview <id>`, `--refine <id>` or `--rig <id>`.

**Lip sync.** Meshy rigs are body skeletons and have no facial blendshapes. Joi's mouth is a small mesh that the app places on her lips (it finds them with a raycast) and attaches to the head bone. With ElevenLabs, the mouth follows the real audio loudness. With browser speech, it follows simulated syllables built from word-boundary events.

## Project layout

```
server.js                 local dev server: static files, /api/tts (optional ElevenLabs)
server/joi.py             reply server (DeepSeek V4 Flash via OpenRouter), deploy.sh, voice.txt
public/index.html         UI shell
public/app.js             speech recognition, reply server / browser model, sentence-by-sentence TTS
public/model.js           in-browser fallback model (SmolLM2)
public/voice.js           in-browser Kokoro voice (worker)
public/avatar.js          three.js scene, Meshy avatar, talking animation
scripts/generate-avatar.mjs  Meshy pipeline
scripts/build-pages.mjs   static build for GitHub Pages
```

## Local server configuration (`.env`)

| Variable | Purpose |
|---|---|
| `MESHY_API_KEY` | Only for `npm run avatar` |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | Optional higher-quality voice |
| `PORT` | Default 3000 |
