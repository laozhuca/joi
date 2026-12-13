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
class Speaker {
  constructor() {
    this.queue = [];
    this.busy = false;
    this.useServerTTS = false;
    this.ctx = null;
    this.onIdle = () => {};
    this.gen = 0;
    fetch('api/tts/status').then((r) => r.json()).then((j) => { this.useServerTTS = j.enabled; }).catch(() => {});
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
