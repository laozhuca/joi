# Joi — a voice chat bot with a talking 3D avatar

Talk to Joi with your voice, hear her answer, and watch her talk back.

**Live demo:** https://laozhuca.github.io/joi/ (open it in Chrome or Edge; no key or sign-in needed)

- **Voice in** — browser speech recognition (Web Speech API). Tap the mic or press <kbd>Space</kbd>. Hands-free mode starts listening again after Joi finishes.
- **Brain** — DeepSeek V4 Flash through OpenRouter, called by Joi's own reply server (`server/joi.py`), which holds the key, so visitors need none. When that server can't be reached, a small model (SmolLM2) runs in the visitor's browser instead. This is the same setup as [Navigator](https://github.com/laozhuca/navigator).
- **Voice out** — [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)'s "Heart" voice (warm, American), a natural-sounding open voice model that runs in the visitor's browser (`public/voice.js`). A loading bar covers the page while the avatar and the voice model download (about 110 MB the first time, then cached). There is no robotic fallback: replies that aren't in English, or any reply if the voice fails to load, are shown as text only. On the local server, ElevenLabs takes over when `ELEVENLABS_API_KEY` is set. Add `?gpu` to the page address to run Kokoro on the graphics card (WebGPU): much faster, but a ~330 MB first download.
- **Avatar** — a head-and-shoulders 3D bust made with **Meshy AI** image-to-3D, rendered with three.js. It is in two models: a bald head made with her mouth wide open (`models/joi-head.glb`, from a Gemini edit of the concept image), and her hair and cat ears (`models/joi-hair.glb`), cut from the first bust (`models/joi-bust.glb`). See `scripts/rebuild`. The bust has no skeleton, so a vertex shader turns, nods and tilts her head around a pivot in the neck, her ears twitch now and then (and perk up while she listens), and she blinks and glances around. Her eyes are separate parts (`public/eyes.js`): 3D eyeballs fitted to the painted eyes (which the bust cuts away) and wearing them, and upper eyelids with their own lash line and lashes that close down onto the lower lid while her long 3D lashes fold away. She also gestures: she can nod, shake her head, tilt it, wink, roll her eyes and shrug her shoulders. Her replies carry cues like `[shrug]` (see `server/voice.txt`) that are acted out instead of read aloud, and she makes a gesture when asked to, or when her words call for one ("who knows" gets a shrug). She has facial expressions too:
- She can smile, grin, laugh, look surprised, pout, say "ooh" and wink, with cues such as `[laugh]` or `[pout]`.
- Each expression's face was made from a portrait of it (Gemini, `art/expressions`) and a 3D model of that portrait (Meshy).
- The pipeline transfers each face onto her bust as a smooth change of shape (`models/expressions.bin`, see `scripts/expressions`). They were made on the first bust and carried over to the bald head.
- "ah", "ee" and "f" are speech shapes, so they follow her lip sync.
- Her eyeballs and upper eyelashes are separate Meshy models (`models/parts`). The eyes turn and the lids close over them without stretching the face. The head's painted lower lashes are kept.
- `art/expressions/meshy-color-models.jpg` shows the coloured Meshy model of each expression.
- **Lip sync** — Kokoro's own timing of every sound it speaks drives her mouth. The 8-bit Kokoro model is served from this site (`public/models/kokoro`) with one change: its internal per-sound durations are exposed as an extra output, so each IPA sound's start and end are exact (25 ms steps). `public/lipsync.js` maps the sounds to mouth shapes (open, wide, round, pressed for m/b/p, lip-under-teeth for f/v...) and blends between them. Since the head was made with its mouth open, a closing shape (`models/mouth.bin`, `scripts/rebuild/mouth`) shuts it, and speech opens it by closing it less: through the opening you see the model's own teeth, tongue and the back of the mouth, which darken as the lips draw together. The shader also shapes her lips along her measured lip line (wide, round, pressed, lip under the teeth). Without timing (ElevenLabs, or the GPU model) the mouth follows loudness.

![Joi](public/models/joi-bust.png)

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

The server can also speak for Joi through Fish Audio (`POST /speak`). It returns the audio of one sentence and the time of every word, for lip sync. This is on when `FISH_API_KEY` is set (`deploy.sh` asks for it and stores it as the `JOI_FISH_KEY` secret). `FISH_VOICE` picks the voice and `FISH_MODEL` the model (default `s3-pro-free`). Each visitor may have 40 sentences a minute and 1,000 a day, and the server says at most 15,000 a day. [Joi 2](https://github.com/laozhuca/joi2) uses it.

Joi's personality is `server/voice.txt`. The server re-reads it from GitHub (`main`) every 5 minutes, so a change to that file reaches the live server within about 10 minutes, with no deploy.

### Deploying the reply server

Needs `gcloud` signed in to the project:

```bash
PROJECT=your-project server/deploy.sh
```

The first run asks for an OpenRouter key and stores it in Secret Manager as `JOI_OPENROUTER_KEY`. Use a key made for Joi, with a credit limit set in OpenRouter: the server is public, and that limit caps what it can spend. Deployed to Navigator's project and region, the service gets the address the page already expects (`https://joi-oracle-14883962202.us-central1.run.app`). Deployed anywhere else, put the printed address in `servers` in `public/app.js`.

## GitHub Pages

`npm run build:pages` builds a static copy into `dist/`. `.github/workflows/pages.yml` rebuilds it on every push to `main` and publishes it to the `gh-pages` branch. ElevenLabs voices need the local Node server, so the Pages site uses the browser's built-in voices.

The segment playground is at `playground.html` (https://laozhuca.github.io/joi/playground.html): the bald open-mouth head split into eyeballs, eyelids, teeth, lips, inside of the mouth, skin round the mouth, nose, forehead, temples, cheeks, chin, jaw, ears, head, neck, and shirt and shoulders, with a switch for each part. Parts can be created, renamed, recoloured and merged, and in paint mode you pick a part by its name and click or drag on the head to move triangles into it. Edits stay in the browser and can be downloaded as `segments.bin` (a part number per triangle) and `segments.json` (the parts' names and colours); to keep them, replace both files in `public/models/`. A copy of the playground on claude.ai has a Save for Claude button, which stores the edits (parts and gzipped labels) in that page's database for Claude to read.

The teeth playground is at `teeth.html`: the denture model (`models/parts/teeth.glb`, an upper and a lower row) fitted into the head. The upper row is fixed to the head; the lower row turns about the jaw hinge, an axis through two points in front of the ears, as a slider opens and closes the mouth (the head's mouth closes with `models/mouth.bin`). Sliders set where the teeth sit, their turn and size, the lower row's place with the mouth shut, the hinge and how far the jaw turns; readouts give the gaps to the head's own teeth (part "Teeth" in `models/segments.*`), the hinge distances and the bite. Fit buttons search the upper row's place and the hinge. Settings stay in the browser; the claude.ai copy saves them for Claude (`teeth/setup`).

The talking test is at `talk.html`: typed text becomes mouth shapes over time (a rough spelling-to-sound guess). The jaw turns about the hinge from `models/teeth-setup.json`, taking the denture's lower row with it; the head's own teeth are hidden. Lip shapes (lips together, round, wide) are added on top. The shapes are in `models/talk.bin` (`scripts/rebuild/talk_shapes.py`).

## The avatar (Meshy AI)

| File | What it is |
|---|---|
| `joi-source.png` | The concept image |
| `joi-bust.glb` | Meshy image-to-3D model of it (textured, PBR); her hair and ears were cut from it |
| `joi-head.glb` | The bald, open-mouthed head she is drawn with (Meshy, from a Gemini edit of the concept image) |
| `joi-hair.glb` | Her hair and cat ears |
| `mouth.bin` | The shape that closes her mouth |
| `joi-bust.png` | Meshy's thumbnail |
| `joi-bust.json` | The Meshy task ID |

To make her again, or from a new image (about 30 Meshy credits):

```bash
MESHY_API_KEY=... npm run avatar -- path/to/image.png
```

A new model needs its face landmarks measured again: `MARKS`, `MOUTH`, `EYES` and `EARS` at the top of `public/avatar.js`.

## Project layout

```
server.js                 local dev server: static files, /api/tts (optional ElevenLabs)
server/joi.py             reply server (DeepSeek V4 Flash via OpenRouter), deploy.sh, voice.txt
public/index.html         UI shell
public/app.js             speech recognition, reply server / browser model, sentence-by-sentence TTS
public/model.js           in-browser fallback model (SmolLM2)
public/voice.js           in-browser Kokoro voice (worker), with sound timings
public/lipsync.js         IPA sounds -> mouth shapes over time
public/eyes.js            eyeballs and upper eyelashes (Meshy models in models/parts) and eyelids
public/models/kokoro/     Kokoro-82M (8-bit) with a durations output
public/avatar.js          three.js scene, Meshy avatar, talking animation
public/playground.html    face segment playground (playground.js, models/segments.bin)
scripts/generate-avatar.mjs  Meshy pipeline
scripts/rebuild/          the bald head, hair cut-out, eyes and mouth closing shape (Python)
scripts/expressions/      facial expressions
scripts/build-pages.mjs   static build for GitHub Pages
```

## Local server configuration (`.env`)

| Variable | Purpose |
|---|---|
| `MESHY_API_KEY` | Only for `npm run avatar` |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | Optional higher-quality voice |
| `PORT` | Default 3000 |
