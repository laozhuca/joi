import { Avatar } from './avatar.js';

const $ = (id) => document.getElementById(id);
const log = $('log'), statusEl = $('status'), micBtn = $('mic'), interimEl = $('interim');
const history = [];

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
// Voices, best first:
//   1. ElevenLabs through the local Node server, when it is configured
//   2. Kokoro, a natural open voice model running in this browser (voice.js)
//   3. the browser's built-in voice: while Kokoro loads, for replies that are
//      not in English (Kokoro speaks English only), or if Kokoro fails
const KOKORO_VOICES = [
  ['af_heart', 'Heart — warm, American'],
  ['af_bella', 'Bella — bright, American'],
  ['af_nicole', 'Nicole — soft, American'],
  ['af_sarah', 'Sarah — American'],
  ['af_aoede', 'Aoede — American'],
  ['af_kore', 'Kore — American'],
  ['bf_emma', 'Emma — British'],
  ['bf_isabella', 'Isabella — British'],
];
const VOICE_STORE = 'joi-voice-v2';
const latin = (text) => !/[^\u0000-ɏ -⁯€]/.test(text);

class Speaker {
  constructor() {
    this.queue = [];
    this.busy = false;
    this.useServerTTS = false;
    this.ctx = null;
    this.onIdle = () => {};
    this.gen = 0;
    this.kokoro = { state: 'off', worker: null, pending: new Map(), next: 0 };
    fetch('api/tts/status').then((r) => r.json()).then((j) => { this.useServerTTS = j.enabled; }).catch(() => {});
    this.buildVoiceMenu();
    speechSynthesis.onvoiceschanged = () => this.buildVoiceMenu();
    if (this.choice().startsWith('kokoro:')) this.startKokoro();
  }

  choice() { return $('voice').value || localStorage.getItem(VOICE_STORE) || 'kokoro:af_heart'; }

  buildVoiceMenu() {
    const sel = $('voice');
    const current = sel.value || localStorage.getItem(VOICE_STORE) || 'kokoro:af_heart';
    sel.innerHTML = '';
    const group = (label, items) => {
      const g = document.createElement('optgroup');
      g.label = label;
      for (const [value, text] of items) {
        const o = document.createElement('option');
        o.value = value; o.textContent = text;
        g.append(o);
      }
      sel.append(g);
    };
    group('Natural (Kokoro, runs in your browser)', KOKORO_VOICES.map(([id, label]) => [`kokoro:${id}`, label]));
    const builtIn = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'));
    if (builtIn.length) group('Built-in', builtIn.map((v) => [`browser:${v.name}`, `${v.name} (${v.lang})`]));
    sel.value = [...sel.options].some((o) => o.value === current) ? current : 'kokoro:af_heart';
    sel.onchange = () => {
      localStorage.setItem(VOICE_STORE, sel.value);
      if (sel.value.startsWith('kokoro:')) this.startKokoro();
      this.showVoiceStatus();
    };
    this.showVoiceStatus();
  }

  showVoiceStatus(text) {
    const el = $('voicestatus');
    if (text !== undefined) { el.textContent = text; return; }
    const k = this.kokoro.state;
    el.textContent = !this.choice().startsWith('kokoro:') ? ''
      : k === 'ready' ? '' : k === 'failed' ? 'Natural voice unavailable; using the built-in voice.'
      : 'Loading the natural voice… (built-in voice until then)';
  }

  // Load Kokoro in the background; until it is ready, the built-in voice speaks.
  startKokoro() {
    const k = this.kokoro;
    if (k.worker) return;
    const gpu = new URLSearchParams(location.search).has('gpu') ? '&gpu' : '';
    k.worker = new Worker(new URL(`./voice.js?v=1${gpu}`, import.meta.url), { type: 'module' });
    k.state = 'loading';
    k.worker.onmessage = ({ data }) => {
      if (typeof data.progress === 'number') {
        this.showVoiceStatus(`Loading the natural voice… ${Math.round(data.progress * 100)}%`);
      } else if (data.ready) {
        k.state = 'ready'; this.showVoiceStatus();
      } else if (data.failed) {
        console.warn('Kokoro failed to load:', data.failed);
        k.state = 'failed'; k.worker.terminate(); this.showVoiceStatus();
      } else if (k.pending.has(data.id)) {
        const { resolve, reject } = k.pending.get(data.id);
        k.pending.delete(data.id);
        data.error ? reject(new Error(data.error)) : resolve(data);
      }
    };
    k.worker.onerror = (e) => {
      console.warn('Kokoro worker error', e.message);
      k.state = 'failed'; this.showVoiceStatus();
      for (const { reject } of k.pending.values()) reject(new Error('voice worker failed'));
      k.pending.clear();
    };
    k.worker.postMessage({ load: true });
  }

  async kokoroAudio(text, voice) {
    const k = this.kokoro;
    const id = ++k.next;
    const { audio, rate } = await new Promise((resolve, reject) => {
      k.pending.set(id, { resolve, reject });
      k.worker.postMessage({ id, text, voice });
    });
    this.ctx ||= new AudioContext();
    const buf = this.ctx.createBuffer(1, audio.length, rate);
    buf.copyToChannel(audio, 0);
    return buf;
  }

  async elevenLabsAudio(text) {
    const r = await fetch('api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
    if (!r.ok) throw new Error(`tts ${r.status}`);
    this.ctx ||= new AudioContext();
    return this.ctx.decodeAudioData(await r.arrayBuffer());
  }

  // Audio for each sentence starts generating as soon as the sentence is
  // queued, so the next one is ready while the current one plays.
  say(text) {
    const choice = this.choice();
    let audio = null;
    if (this.useServerTTS) audio = this.elevenLabsAudio(text);
    else if (choice.startsWith('kokoro:') && this.kokoro.state === 'ready' && latin(text)) {
      audio = this.kokoroAudio(text, choice.slice(7));
    }
    audio?.catch(() => {}); // handled when played
    this.queue.push({ text, audio });
    if (!this.busy) this.next();
  }

  stop() {
    this.gen++;
    this.queue = [];
    speechSynthesis.cancel();
    try { this.source?.stop(); } catch {}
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
      if (item.audio) {
        const buf = await item.audio;
        if (gen === this.gen) await this.playBuffer(buf);
      } else {
        await this.playBrowser(item.text);
      }
    } catch (e) {
      console.warn('voice failed, using the built-in voice', e);
      if (gen === this.gen) await this.playBrowser(item.text).catch(() => {});
    }
    if (gen === this.gen) this.next();
  }

  // Real audio: drive the mouth from the measured loudness.
  async playBuffer(audio) {
    this.ctx ||= new AudioContext();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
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

  // The built-in voice the visitor picked, or a female English one.
  browserVoice() {
    const voices = speechSynthesis.getVoices();
    const choice = this.choice();
    if (choice.startsWith('browser:')) {
      const v = voices.find((x) => x.name === choice.slice(8));
      if (v) return v;
    }
    const female = /female|samantha|victoria|karen|moira|tessa|zira|aria|jenny|libby|sonia|google uk english female|google us english/i;
    return voices.find((v) => v.lang.startsWith('en') && female.test(v.name)) || null;
  }

  // Browser speech synthesis gives no audio stream, so simulate syllables
  // from word-boundary events plus a natural flutter.
  playBrowser(text) {
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      const v = latin(text) ? this.browserVoice() : null; // other languages: the browser picks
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
    // Speak sentence by sentence (short utterances avoid browser TTS cut-offs).
    const re = /^(.+?[.!?…]+["')\]]?)(\s+|$)/s;
    let m;
    while ((m = pending.match(re)) && (m[2] || force)) {
      speaker.say(m[1].trim());
      pending = pending.slice(m[0].length);
    }
    if (force && pending.trim()) { speaker.say(pending.trim()); pending = ''; }
  };

  try {
    const answer = await getAnswer();
    full = answer; pending = answer;
    el.textContent = full; log.scrollTop = log.scrollHeight;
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

// ---------------------------------------------------------------- brain
// Joi's reply server (server/joi.py, on Cloud Run) holds the OpenRouter key and
// answers with DeepSeek V4 Flash, so visitors need no key. When it can't be
// reached, a small model is loaded into the browser instead (model.js).
// The same pattern as laozhuca/navigator.
const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const servers = [
  ...(local ? ['http://localhost:8080'] : []),
  'https://joi-oracle-14883962202.us-central1.run.app',
];

async function healthy(server) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 4000);
  try {
    return (await fetch(server + '/health', { cache: 'no-store', signal: stop.signal })).ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// The first server that answers, or null. Checking also wakes it from sleep.
async function findServer() {
  const answers = await Promise.all(servers.map(healthy));
  return servers[answers.indexOf(true)] ?? null;
}

async function askServer(server) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 25000);
  try {
    // Sent as text/plain so the browser needn't ask permission first (no CORS preflight).
    const body = JSON.stringify({
      messages: history.slice(-12),
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
      offset: -new Date().getTimezoneOffset(),
    });
    const response = await fetch(server + '/reply', { method: 'POST', body, signal: stop.signal });
    const data = await response.json();
    if (response.ok && data.answer) return data.answer;
    if (response.status === 429 || response.status === 413) return data.error;
  } catch {
  } finally {
    clearTimeout(timer);
  }
  return null;
}

let worker, pendingReply;
const lostThought = "Sorry, I lost my train of thought. Could you say that again?";
function startWorker() {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  worker = new Worker(new URL('./model.js?v=1' + (apple ? '&cpu&small' : ''), import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.ready) return;
    if (typeof data.progress === 'number') {
      interimEl.textContent = `Loading Joi's offline brain… ${Math.round(data.progress * 100)}%`;
      return;
    }
    interimEl.textContent = '';
    pendingReply?.(data.error ? lostThought : data.answer);
    pendingReply = null;
  };
  worker.onerror = () => {
    worker.terminate();
    worker = undefined;
    pendingReply?.(lostThought);
    pendingReply = null;
  };
}
function askBrowser() {
  if (!worker) startWorker();
  return new Promise((resolve) => {
    pendingReply = resolve;
    worker.postMessage(history.slice(-6));
  });
}

// Wake the server on open (it sleeps when idle); where none answers, warm up
// the browser model in the background instead.
const serverCheck = findServer();
serverCheck.then((server) => {
  if (server) return;
  navigator.storage?.persist?.().catch(() => {});
  try { startWorker(); worker.postMessage({ load: true }); } catch {}
});

async function getAnswer() {
  const server = await serverCheck;
  if (server) {
    const answer = await askServer(server);
    if (answer) return answer;
  }
  return askBrowser();
}
