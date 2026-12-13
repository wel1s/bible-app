// Synthèse vocale intégrée (Piper, exécuté dans le téléphone) : transforme un texte en fichier WAV.
// Tourne dans un Web Worker pour ne pas bloquer l'interface. Le fichier produit est ensuite lu par
// l'élément <audio> du lecteur, ce qui permet l'écoute écran éteint, comme pour les enregistrements.
import * as ort from '../vendor/ort/ort.wasm.min.js';
import { createPiperPhonemize } from '../vendor/piper/piper-phonemize.js';
import { VOICE_CACHE, VOICE_FILES, LENGTH_SCALE } from './voice-files.js';

let ready = null;
let config, session, phonemizeWasm, phonemizeData;

async function file(name) {
  const cache = await caches.open(VOICE_CACHE);
  const res = await cache.match(VOICE_FILES[name].url);
  if (!res) throw new Error(`voix incomplète (${name})`);
  return res.arrayBuffer();
}

function init() {
  ready ??= (async () => {
    const [cfg, model, ortWasm, phWasm, phData] = await Promise.all(
      ['config', 'model', 'ortWasm', 'phonemizeWasm', 'phonemizeData'].map(file),
    );
    config = JSON.parse(new TextDecoder().decode(cfg));
    phonemizeWasm = phWasm;
    phonemizeData = phData;
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    const wasmUrl = URL.createObjectURL(new Blob([ortWasm], { type: 'application/wasm' }));
    ort.env.wasm.wasmPaths = { 'ort-wasm-simd.wasm': wasmUrl, 'ort-wasm.wasm': wasmUrl };
    session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  })();
  ready.catch(() => (ready = null));
  return ready;
}

/** Texte → listes d'identifiants de phonèmes (une par phrase), via espeak-ng compilé en WebAssembly. */
async function phonemize(text) {
  const lines = [];
  const mod = await createPiperPhonemize({
    noInitialRun: true,
    print: (l) => lines.push(l),
    printErr: () => {},
    wasmBinary: phonemizeWasm,
    getPreloadedPackage: () => phonemizeData,
    locateFile: (f) => f,
  });
  mod.callMain(['-l', config.espeak.voice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
  const out = [];
  for (const l of lines) {
    try {
      const ids = JSON.parse(l).phoneme_ids;
      if (ids?.length) out.push(ids);
    } catch {
      /* ligne non JSON : ignorée */
    }
  }
  return out;
}

async function infer(ids) {
  const { noise_scale, noise_w } = config.inference;
  const feeds = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([noise_scale, LENGTH_SCALE, noise_w]), [3]),
  };
  if (Object.keys(config.speaker_id_map || {}).length) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
  const { output } = await session.run(feeds);
  return output.data;
}

function wav(chunks, rate) {
  const n = chunks.reduce((s, c) => s + c.length, 0);
  const view = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (o, s) => [...s].forEach((ch, i) => view.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF');
  view.setUint32(4, 36 + n * 2, true);
  str(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  str(36, 'data');
  view.setUint32(40, n * 2, true);
  let o = 44;
  for (const c of chunks) {
    for (let i = 0; i < c.length; i++, o += 2) view.setInt16(o, Math.max(-1, Math.min(1, c[i])) * 32767, true);
  }
  return view.buffer;
}

/** parts : textes lus l'un après l'autre (les versets), séparés par `gap` secondes de silence. */
async function synth(parts, gap) {
  await init();
  const rate = config.audio.sample_rate;
  const chunks = [];
  for (const [i, text] of parts.entries()) {
    if (i > 0 && gap > 0) chunks.push(new Float32Array(Math.round(gap * rate)));
    const sentences = await phonemize(text);
    for (const [j, ids] of sentences.entries()) {
      if (j > 0) chunks.push(new Float32Array(Math.round(0.2 * rate)));
      chunks.push(await infer(ids));
    }
  }
  chunks.push(new Float32Array(Math.round(0.15 * rate))); // petite marge à la fin
  return wav(chunks, rate);
}

// Une demande à la fois, dans l'ordre d'arrivée (les plus urgentes sont envoyées en premier).
let queue = Promise.resolve();
self.onmessage = ({ data }) => {
  if (data.type === 'init') {
    init().then(
      () => self.postMessage({ id: data.id, ok: true }),
      (e) => self.postMessage({ id: data.id, error: String(e?.message || e) }),
    );
    return;
  }
  if (data.type === 'phonemize') {
    // diagnostic (tests) : phonèmes seuls, sans le modèle
    Promise.all(['config', 'phonemizeWasm', 'phonemizeData'].map(file))
      .then(([cfg, w, d]) => {
        config = JSON.parse(new TextDecoder().decode(cfg));
        phonemizeWasm = w;
        phonemizeData = d;
        return phonemize(data.text);
      })
      .then(
        (ids) => self.postMessage({ id: data.id, ids }),
        (e) => self.postMessage({ id: data.id, error: String(e?.message || e) }),
      );
    return;
  }
  queue = queue.then(async () => {
    try {
      const buf = await synth(data.parts, data.gap);
      self.postMessage({ id: data.id, wav: buf }, [buf]);
    } catch (e) {
      self.postMessage({ id: data.id, error: String(e?.message || e) });
    }
  });
};
