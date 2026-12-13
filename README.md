# Joi — a voice chat bot with a talking 3D avatar

Talk to Joi with your voice, hear her answer, and watch her talk back.

**Live demo:** https://laozhuca.github.io/joi/ (open it in Chrome or Edge and paste your own Anthropic API key into the panel)

- **Voice in** — browser speech recognition (Web Speech API). Tap the mic or press <kbd>Space</kbd>. Hands-free mode starts listening again after Joi finishes.
- **Brain** — Claude (`claude-opus-5-5` by default), streamed so Joi starts speaking after the first sentence.
- **Voice out** — the browser's built-in speech synthesis by default (pick a voice in the panel), or ElevenLabs when `ELEVENLABS_API_KEY` is set.
- **Avatar** — a 3D girl generated, textured, rigged and animated with **Meshy AI**, rendered with three.js. While Joi talks, her mouth opens with the voice level, and her head nods and tilts. A Meshy idle animation runs underneath, and her head keeps turning back to face you.

![Joi](public/models/avatar.png)

## Run it

```bash
npm install
cp .env.example .env   # add ANTHROPIC_API_KEY (or run `ant auth login`)
npm start
```

Open http://localhost:3000 in Chrome or Edge. Speech recognition needs one of those browsers, and it only runs on `localhost` or HTTPS. Allow microphone access when the browser asks.

## GitHub Pages (static) version

GitHub Pages can't run the Node server, so `npm run build:pages` builds a static copy into `dist/`. In that copy the browser calls Claude directly with an API key that each visitor enters. The key is stored only in that browser's `localStorage` and is sent only to `api.anthropic.com`. ElevenLabs is not available there, so the static copy uses the browser's built-in voices.

`.github/workflows/pages.yml` rebuilds the site on every push to `main` and publishes it to the `gh-pages` branch. If the site doesn't appear, open **Settings → Pages** and set the source to the `gh-pages` branch, `/ (root)` folder.

Anyone who has the page and a key can use it, and the key's usage is billed to its owner. Don't paste a key on a shared computer.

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
server.js                 Express: /api/chat (Claude SSE stream), /api/tts (optional ElevenLabs)
public/index.html         UI shell
public/persona.js         Joi's system prompt and model settings (shared by both modes)
public/app.js             speech recognition, chat streaming, sentence-by-sentence TTS
public/avatar.js          three.js scene, Meshy avatar, talking animation
scripts/generate-avatar.mjs  Meshy pipeline
scripts/build-pages.mjs   static build for GitHub Pages
```

## Configuration (`.env`)

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Claude API key (not needed after `ant auth login`) |
| `JOI_MODEL` | Model override (default `claude-opus-5-5`) |
| `MESHY_API_KEY` | Only for `npm run avatar` |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | Optional higher-quality voice |
| `PORT` | Default 3000 |
