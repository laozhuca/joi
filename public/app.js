import { Avatar } from './avatar.js';
import { SYSTEM, MODEL, REQUEST } from './persona.js';

const $ = (id) => document.getElementById(id);
const log = $('log'), statusEl = $('status'), micBtn = $('mic'), interimEl = $('interim');
const history = [];

// Static mode (GitHub Pages): no server, so the browser calls Claude directly
// with the visitor's own API key, stored only in this browser's localStorage.
const STATIC = await fetch('static.json').then((r) => r.ok).catch(() => false);
const KEY_STORE = 'joi-anthropic-key';
if (STATIC) {
  $('keyrow').hidden = false;
  const input = $('apikey');
  input.value = localStorage.getItem(KEY_STORE) || '';
  input.onchange = () => {
    const v = input.value.trim();
    if (v) localStorage.setItem(KEY_STORE, v); else localStorage.removeItem(KEY_STORE);
    claude = null;
  };
}
let claude = null;
let state = 'idle';

const avatar = new Avatar($('avatar'));
window.joi = { avatar };
avatar.load().then(() => $('loading').remove()).catch((e) => {
  console.error(e);
  $('loading').textContent = 'Avatar not found — run `npm run avatar` to generate one with Meshy.';
});

function setState(s) {
  state = s;
  statusEl.textContent = s;
  statusEl.className = `status ${s}`;
  micBtn.classList.toggle('on', s === 'listening');
  avatar.setMood(s);
}

function addMsg(role, text = '') {
  const el = document.createElement('div');
  el.className = `msg ${role}`;
  el.textContent = text;
  log.append(el);
  log.scrollTop = log.scrollHeight;
  return el;
}

// ---------------------------------------------------------------- voice out
class Speaker {
  constructor() {
    this.queue = [];
    this.busy = false;
    this.useServerTTS = false;
    this.ctx = null;
    this.onIdle = () => {};
    this.gen = 0;
    if (!STATIC) fetch('api/tts/status').then((r) => r.json()).then((j) => { this.useServerTTS = j.enabled; }).catch(() => {});
    this.loadVoices();
    speechSynthesis.onvoiceschanged = () => this.loadVoices();
  }

  loadVoices() {
    const sel = $('voice');
    const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'));
    if (!voices.length) return;
    const saved = localStorage.getItem('joi-voice');
    const female = /female|samantha|victoria|karen|moira|tessa|zira|aria|jenny|libby|sonia|google uk english female|google us english/i;
    sel.innerHTML = '';
    for (const v of voices) {
      const o = document.createElement('option');
      o.value = v.name; o.textContent = `${v.name} (${v.lang})`;
      sel.append(o);
    }
    sel.value = saved && voices.some((v) => v.name === saved) ? saved
      : (voices.find((v) => female.test(v.name)) || voices[0]).name;
    sel.onchange = () => localStorage.setItem('joi-voice', sel.value);
  }

  // Pre-fetch server audio as soon as a sentence arrives, so playback is gapless.
  say(text) {
    const item = { text, audio: this.useServerTTS ? this.fetchAudio(text) : null };
    this.queue.push(item);
    if (!this.busy) this.next();
  }

  stop() {
    this.gen++;
    this.queue = [];
    speechSynthesis.cancel();
    this.source?.stop();
    this.busy = false;
    avatar.setLevel(0);
  }

  async next() {
    const item = this.queue.shift();
    if (!item) { this.busy = false; avatar.setLevel(0); this.onIdle(); return; }
    this.busy = true;
    setState('speaking');
    const gen = this.gen;
    try {
      if (item.audio) await this.playServer(await item.audio);
      else await this.playBrowser(item.text);
    } catch (e) {
      console.warn('tts failed, falling back', e);
      await this.playBrowser(item.text).catch(() => {});
    }
    if (gen === this.gen) this.next();
  }

  async fetchAudio(text) {
    const r = await fetch('api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
    if (!r.ok) throw new Error(`tts ${r.status}`);
    return r.arrayBuffer();
  }

  // Real audio: drive the mouth from the measured loudness.
  async playServer(buf) {
    this.ctx ||= new AudioContext();
    const audio = await this.ctx.decodeAudioData(buf);
    const src = this.ctx.createBufferSource();
    const an = this.ctx.createAnalyser();
    an.fftSize = 512;
    src.buffer = audio;
    src.connect(an); an.connect(this.ctx.destination);
    this.source = src;
    const data = new Uint8Array(an.fftSize);
    let raf;
    const meter = () => {
      an.getByteTimeDomainData(data);
      let sum = 0;
      for (const v of data) { const x = (v - 128) / 128; sum += x * x; }
      avatar.setLevel(Math.sqrt(sum / data.length) * 4.5);
      raf = requestAnimationFrame(meter);
    };
    meter();
    await new Promise((res) => { src.onended = res; src.start(); });
    cancelAnimationFrame(raf);
    avatar.setLevel(0);
  }

  // Browser speech synthesis gives no audio stream, so simulate syllables
  // from word-boundary events plus a natural flutter.
  playBrowser(text) {
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      const v = speechSynthesis.getVoices().find((x) => x.name === $('voice').value);
      if (v) u.voice = v;
      u.rate = 1.02; u.pitch = 1.1;
      let pulse = 0, timer;
      u.onboundary = () => { pulse = 1; };
      u.onstart = () => {
        timer = setInterval(() => {
          pulse *= 0.8;
          const flutter = 0.35 + 0.35 * Math.abs(Math.sin(performance.now() / 70)) * Math.random();
          avatar.setLevel(Math.min(1, flutter + pulse * 0.4));
        }, 50);
      };
      const done = () => { clearInterval(timer); avatar.setLevel(0); resolve(); };
      u.onend = done; u.onerror = done;
      speechSynthesis.speak(u);
    });
  }
}
const speaker = new Speaker();

// ---------------------------------------------------------------- voice in
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
if (SR) {
  rec = new SR();
  rec.lang = navigator.language || 'en-US';
  rec.interimResults = true;
  rec.continuous = false;
  let finalText = '';
  rec.onstart = () => { finalText = ''; setState('listening'); };
  rec.onresult = (ev) => {
    let interim = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const r = ev.results[i];
      if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript;
    }
    interimEl.textContent = interim || finalText;
  };
  rec.onerror = (ev) => {
    if (ev.error === 'not-allowed') addMsg('error', 'Microphone permission denied.');
    else if (ev.error !== 'no-speech' && ev.error !== 'aborted') addMsg('error', `Speech recognition: ${ev.error}`);
  };
  rec.onend = () => {
    interimEl.textContent = '';
    if (finalText.trim()) send(finalText.trim());
    else if (state === 'listening') setState('idle');
  };
} else {
  micBtn.disabled = true;
  micBtn.title = 'Speech recognition is not supported in this browser — try Chrome or Edge.';
}

function listen() {
  if (!rec) return;
  speaker.stop();
  try { rec.start(); } catch { /* already started */ }
}

micBtn.onclick = () => (state === 'listening' ? rec?.stop() : listen());
addEventListener('keydown', (e) => {
  if (e.code === 'Space' && document.activeElement?.id !== 'text') { e.preventDefault(); micBtn.click(); }
});
speaker.onIdle = () => {
  if (state !== 'speaking') return;
  setState('idle');
  if ($('handsfree').checked) listen();
};

$('textform').onsubmit = (e) => {
  e.preventDefault();
  const t = $('text').value.trim();
  if (t) { $('text').value = ''; send(t); }
};

// ---------------------------------------------------------------- chat
async function send(text) {
  speaker.stop();
  addMsg('user', text);
  history.push({ role: 'user', content: text });
  setState('thinking');
  const el = addMsg('assistant');
  let full = '', pending = '';

  const flush = (force) => {
    // Speak complete sentences as soon as they arrive.
    const re = /^(.+?[.!?…]+["')\]]?)(\s+|$)/s;
    let m;
    while ((m = pending.match(re)) && (m[2] || force)) {
      speaker.say(m[1].trim());
      pending = pending.slice(m[0].length);
    }
    if (force && pending.trim()) { speaker.say(pending.trim()); pending = ''; }
  };

  try {
    const onText = (t) => {
      full += t; pending += t;
      el.textContent = full; log.scrollTop = log.scrollHeight;
      flush(false);
    };
    await (STATIC ? streamDirect(onText) : streamFromServer(onText));
    flush(true);
    history.push({ role: 'assistant', content: full || '…' });
    if (!full) { el.remove(); setState('idle'); }
  } catch (e) {
    el.remove();
    history.pop();
    addMsg('error', `Couldn't reach Joi: ${e.message}`);
    setState('idle');
  }
}

// Local server mode: the Node server holds the API key and relays the stream.
async function streamFromServer(onText) {
  const res = await fetch('api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: history }),
  });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      const event = chunk.match(/^event: (.*)$/m)?.[1];
      const data = JSON.parse(chunk.match(/^data: (.*)$/m)?.[1] || '{}');
      if (event === 'delta') onText(data.text);
      else if (event === 'error') throw new Error(data.message);
    }
  }
}

// Static mode: call Claude from the browser with the visitor's key.
async function streamDirect(onText) {
  const apiKey = localStorage.getItem(KEY_STORE);
  if (!apiKey) {
    $('apikey').focus();
    throw new Error('add your Anthropic API key in the box below first');
  }
  if (!claude) {
    const { default: Anthropic } = await import('./vendor/anthropic.js');
    claude = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  }
  const stream = claude.beta.messages.stream({ ...REQUEST, model: MODEL, system: SYSTEM, messages: history });
  try {
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') onText(event.delta.text);
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === 'refusal') onText(" Sorry, I can't help with that one.");
  } catch (e) {
    if (e?.status === 401) throw new Error('that API key was rejected — check it and try again');
    throw new Error(e?.status ? `Claude API error ${e.status}` : (e?.message || 'request failed'));
  }
}
