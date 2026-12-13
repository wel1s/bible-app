// Voix intégrée : synthèse vocale exécutée dans le téléphone (voir voice-worker.js).
// Elle produit de vrais fichiers audio, lus par le même lecteur que les enregistrements :
// l'écoute continue écran éteint ou dans une autre application, pour toute la Bible.
import { VOICE_CACHE, VOICE_FILES, VOICE_TOTAL, VERSE_GAP } from './voice-files.js';

const hasWindow = typeof window !== 'undefined';
const FLAG = 'bible-themes:voix';

// test WebAssembly SIMD (nécessaire au moteur ; présent sur tous les téléphones récents)
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
const supported =
  hasWindow &&
  'caches' in window &&
  typeof Worker !== 'undefined' &&
  typeof WebAssembly !== 'undefined' &&
  (() => {
    try {
      return WebAssembly.validate(SIMD);
    } catch {
      return false;
    }
  })();

const listeners = new Set();
export const voice = {
  /** unsupported | absent | downloading | ready | error */
  status: supported ? 'absent' : 'unsupported',
  progress: 0, // 0 → 1 pendant le téléchargement
  error: '',
  get ready() {
    return this.status === 'ready';
  },
  onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  install,
  remove,
  synth,
  prefetch,
};
const emit = () => listeners.forEach((fn) => fn(voice));
const set = (patch) => {
  Object.assign(voice, patch);
  emit();
};

// ---- installation -------------------------------------------------------------------
async function checkInstalled() {
  if (!supported) return;
  try {
    if (localStorage.getItem(FLAG) !== 'ok') return;
    const cache = await caches.open(VOICE_CACHE);
    const all = await Promise.all(Object.values(VOICE_FILES).map((f) => cache.match(f.url)));
    if (all.every(Boolean)) set({ status: 'ready' });
  } catch {
    /* stockage indisponible */
  }
}
if (supported) checkInstalled();

let installing = null;
/** Télécharge la voix (≈ 90 Mo, une seule fois). */
function install() {
  if (!supported) return Promise.resolve(false);
  installing ??= (async () => {
    set({ status: 'downloading', progress: 0, error: '' });
    try {
      navigator.storage?.persist?.().catch(() => {});
      const cache = await caches.open(VOICE_CACHE);
      const loaded = {};
      const update = () => set({ progress: Math.min(1, Object.values(loaded).reduce((s, n) => s + n, 0) / VOICE_TOTAL) });
      await Promise.all(
        Object.entries(VOICE_FILES).map(async ([name, f]) => {
          if (await cache.match(f.url)) {
            loaded[name] = f.size;
            return update();
          }
          const res = await fetch(f.url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const reader = res.body.getReader();
          const parts = [];
          loaded[name] = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            parts.push(value);
            loaded[name] += value.length;
            update();
          }
          await cache.put(f.url, new Response(new Blob(parts)));
        }),
      );
      localStorage.setItem(FLAG, 'ok');
      set({ status: 'ready', progress: 1 });
      return true;
    } catch (e) {
      set({ status: 'error', error: navigator.onLine === false ? 'Pas de connexion internet.' : 'Le téléchargement a échoué.' });
      console.warn('voix intégrée :', e);
      return false;
    } finally {
      installing = null;
    }
  })();
  return installing;
}

async function remove() {
  try {
    localStorage.removeItem(FLAG);
    await caches.delete(VOICE_CACHE);
  } catch {
    /* ignore */
  }
  worker?.terminate();
  worker = null;
  for (const e of made.values()) e.url.then((u) => u && URL.revokeObjectURL(u)).catch(() => {});
  made.clear();
  set({ status: supported ? 'absent' : 'unsupported', progress: 0 });
}

// ---- synthèse ------------------------------------------------------------------------
let worker = null;
let nextId = 1;
const pending = new Map(); // id → { resolve }
const waiting = []; // demandes pas encore envoyées : { key, parts, gap, priority, resolve }
let busy = false;

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./voice-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    const p = pending.get(data.id);
    pending.delete(data.id);
    busy = false;
    if (data.error) console.warn('voix intégrée :', data.error);
    p?.resolve(data.wav ? URL.createObjectURL(new Blob([data.wav], { type: 'audio/wav' })) : null);
    pump();
  };
  worker.onerror = (e) => {
    console.warn('voix intégrée :', e.message);
    for (const p of pending.values()) p.resolve(null);
    pending.clear();
    worker?.terminate();
    worker = null;
    busy = false;
    pump();
  };
  return worker;
}

function pump() {
  if (busy || !waiting.length) return;
  waiting.sort((a, b) => a.priority - b.priority);
  const job = waiting.shift();
  busy = true;
  const id = nextId++;
  pending.set(id, { resolve: job.resolve });
  getWorker().postMessage({ id, type: 'synth', parts: job.parts, gap: job.gap });
}

// fichiers déjà produits (les plus récents gardés en mémoire)
const MAX = 24;
const made = new Map(); // key → { url: Promise<string|null>, job }

/**
 * Fichier audio (URL blob) pour une suite de textes. priority : 0 = à lire tout de suite,
 * plus grand = préparé à l'avance.
 */
function synth(key, parts, priority = 0) {
  if (!voice.ready) return Promise.resolve(null);
  const hit = made.get(key);
  if (hit) {
    made.delete(key);
    made.set(key, hit); // le plus récent à la fin
    if (hit.job && priority < hit.job.priority) hit.job.priority = priority;
    return hit.url;
  }
  let job = null;
  const url = new Promise((resolve) => {
    job = { key, parts, gap: VERSE_GAP, priority, resolve };
    waiting.push(job);
  });
  const entry = { url, job };
  url.then((u) => {
    entry.job = null;
    if (!u) made.delete(key); // échec : on pourra réessayer
  });
  made.set(key, entry);
  while (made.size > MAX) {
    const [oldKey, old] = made.entries().next().value;
    made.delete(oldKey);
    if (old.job) {
      const i = waiting.indexOf(old.job);
      if (i >= 0) waiting.splice(i, 1);
      old.job.resolve(null);
    }
    old.url.then((u) => u && setTimeout(() => URL.revokeObjectURL(u), 60_000));
  }
  pump();
  return url;
}

/** Prépare à l'avance des fichiers qui seront lus bientôt. */
function prefetch(jobs) {
  jobs.forEach(([key, parts], i) => synth(key, parts, 1 + i));
}
