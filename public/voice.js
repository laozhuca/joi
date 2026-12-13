// Joi's natural voice: Kokoro-82M (https://huggingface.co/hexgrad/Kokoro-82M),
// a small open text-to-speech model that runs in the visitor's browser.
// Runs in a worker so speech is generated without freezing the avatar.
//
// Messages in:  {load: true}                      -> {ready: true, device}
//               {id, text, voice, speed}          -> {id, audio: Float32Array, rate}
// Messages out also include {progress: 0..1} while the model downloads.
const KOKORO = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js';
const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';

let tts, loader, device = 'wasm';

// Download progress of the model weights (the other files are tiny).
const files = new Map();
let shown = -1;
function report(event) {
  if (event.status !== 'progress' || !/\.onnx/.test(event.file || '') || !event.total) return;
  files.set(event.file, [event.loaded, event.total]);
  let loaded = 0, total = 0;
  for (const [done, size] of files.values()) { loaded += done; total += size; }
  const percent = Math.floor((loaded / total) * 100);
  if (percent === shown) return;
  shown = percent;
  self.postMessage({ progress: loaded / total });
}

// 8-bit weights on the CPU: an ~90 MB download that runs everywhere. A browser
// can ask for the graphics card with ?gpu, which needs the ~330 MB full-precision
// weights (the model is only accurate on WebGPU at full precision).
const wantGpu = new URL(self.location.href).searchParams.has('gpu');

async function loadModel() {
  const { KokoroTTS } = await import(KOKORO);
  const adapter = wantGpu ? await navigator.gpu?.requestAdapter().catch(() => null) : null;
  if (adapter && !(adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter)) {
    try {
      const gpu = await KokoroTTS.from_pretrained(MODEL, { dtype: 'fp32', device: 'webgpu', progress_callback: report });
      await gpu.generate('Hi.', { voice: 'af_heart' });
      device = 'webgpu';
      return gpu;
    } catch (error) {
      console.warn('Kokoro on WebGPU failed, using the CPU instead:', error);
      files.clear();
    }
  }
  return KokoroTTS.from_pretrained(MODEL, { dtype: 'q8', device: 'wasm', progress_callback: report });
}

// Load once; a failed load is tried again with the next request.
function load() {
  loader ??= loadModel().then((model) => { tts = model; }).catch((error) => {
    loader = undefined;
    throw error;
  });
  return loader;
}

// One sentence at a time: the model can't run two generations at once.
let queue = Promise.resolve();

self.onmessage = ({ data }) => {
  if (data.load) {
    load().then(() => self.postMessage({ ready: true, device }))
      .catch((error) => self.postMessage({ failed: error.message || String(error) }));
    return;
  }
  const { id, text, voice = 'af_heart', speed = 1 } = data;
  queue = queue.then(async () => {
    try {
      await load();
      const audio = await tts.generate(text, { voice, speed });
      self.postMessage({ id, audio: audio.audio, rate: audio.sampling_rate }, [audio.audio.buffer]);
    } catch (error) {
      self.postMessage({ id, error: error.message || String(error) });
    }
  });
};
