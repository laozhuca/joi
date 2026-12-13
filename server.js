// Local development server: serves the page and, optionally, ElevenLabs voices.
// Joi's replies come from her reply server (server/joi.py), not from here.
import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '1mb' }));
// Cross-origin isolation lets the in-browser voice model use several CPU threads.
app.use((_req, res, next) => {
  res.set('Cross-Origin-Opener-Policy', 'same-origin');
  res.set('Cross-Origin-Embedder-Policy', 'credentialless');
  next();
});
app.use(express.static(path.join(__dirname, 'public')));
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules', 'three')));

// Optional higher-quality voice via ElevenLabs. Returns 404 when not configured,
// so the browser falls back to its built-in speech synthesis.
app.get('/api/tts/status', (_req, res) => res.json({ enabled: Boolean(process.env.ELEVENLABS_API_KEY) }));
app.post('/api/tts', async (req, res) => {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return res.status(404).json({ error: 'TTS not configured' });
  const text = String(req.body?.text || '').slice(0, 1000);
  if (!text) return res.status(400).json({ error: 'text required' });
  const voice = process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM';
  try {
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: 'eleven_flash_v2_5' }),
    });
    if (!r.ok) return res.status(502).json({ error: `TTS ${r.status}` });
    res.set('Content-Type', 'audio/mpeg');
    res.send(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    res.status(502).json({ error: 'TTS failed' });
  }
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`Joi is listening on http://localhost:${port}`));
