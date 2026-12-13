// Fichiers de la voix intégrée (Piper « siwis », la même que les enregistrements du dossier audio/).
// Téléchargés une seule fois à la demande, puis gardés sur l'appareil (Cache Storage) pour l'écoute hors connexion.
export const VOICE_CACHE = 'bible-voix-v1';

const HF = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/fr/fr_FR/siwis/medium/fr_FR-siwis-medium';
const CDN = 'https://cdn.jsdelivr.net/npm';

/** size : taille approximative en octets (pour la barre de progression). */
export const VOICE_FILES = {
  config: { url: `${HF}.onnx.json`, size: 7_000 },
  model: { url: `${HF}.onnx`, size: 63_201_294 },
  ortWasm: { url: `${CDN}/onnxruntime-web@1.18.0/dist/ort-wasm-simd.wasm`, size: 10_595_041 },
  phonemizeWasm: { url: `${CDN}/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.wasm`, size: 635_212 },
  phonemizeData: { url: `${CDN}/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.data`, size: 18_077_249 },
};

export const VOICE_TOTAL = Object.values(VOICE_FILES).reduce((s, f) => s + f.size, 0);

// Mêmes réglages que tools/build_audio.py, pour que la voix soit identique aux enregistrements.
export const LENGTH_SCALE = 1.08;
export const VERSE_GAP = 0.45; // secondes de silence entre deux versets d'un passage
