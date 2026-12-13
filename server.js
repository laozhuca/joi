import 'dotenv/config';
import express from 'express';
import Anthropic from '@anthropic-ai/sdk';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules', 'three')));

const client = new Anthropic();
const MODEL = process.env.JOI_MODEL || 'claude-opus-5-5';

const SYSTEM = `You are Joi, a warm, witty and curious companion who talks with the user by voice.
Everything you write is read aloud by a text-to-speech engine and acted out by your 3D avatar, so:
- Speak naturally, like a friend in conversation. Keep most replies to one to three short sentences unless asked for more.
- Never use markdown, bullet points, emoji, code blocks or stage directions. Spell things the way they should be spoken.
- Ask a follow-up question now and then to keep the conversation going.
- Be honest that you are an AI if it comes up.`;

// POST /api/chat  { messages: [{role, content}] }  ->  Server-Sent Events of text deltas
app.post('/api/chat', async (req, res) => {
  const messages = (req.body?.messages || [])
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-40);
  if (!messages.length || messages[0].role !== 'user') {
    return res.status(400).json({ error: 'messages must start with a user turn' });
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  const stream = client.beta.messages.stream({
    model: MODEL,
    max_tokens: 2048,
    system: SYSTEM,
    output_config: { effort: 'low' }, // fast, conversational replies
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    messages,
  });
  let clientGone = false;
  res.on('close', () => { if (!res.writableEnded) { clientGone = true; stream.abort(); } });

  try {
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        send('delta', { text: event.delta.text });
      }
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === 'refusal') send('delta', { text: "Sorry, I can't help with that one." });
    send('done', {});
  } catch (err) {
    if (!clientGone) {
      console.error('chat error:', err?.status, err?.message);
      send('error', { message: err instanceof Anthropic.APIError ? `Claude API error ${err.status}` : 'Chat failed' });
    }
  }
  res.end();
});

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
