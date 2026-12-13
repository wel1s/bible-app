# Bibliothèques incluses (voix intégrée)

- `ort/ort.wasm.min.js` — [onnxruntime-web](https://github.com/microsoft/onnxruntime) 1.18.0, licence MIT.
  Le moteur WebAssembly (`ort-wasm-simd.wasm`) est téléchargé à la demande depuis jsDelivr.
- `piper/piper-phonemize.js` — chargeur de [piper-phonemize](https://github.com/rhasspy/piper-phonemize)
  compilé en WebAssembly, issu de [@diffusionstudio/vits-web](https://github.com/diffusionstudio/vits-web) 1.0.3 (MIT).
  Les fichiers `piper_phonemize.wasm/.data` (avec les données d'[espeak-ng](https://github.com/espeak-ng/espeak-ng), GPL-3.0)
  sont téléchargés à la demande depuis jsDelivr (`@diffusionstudio/piper-wasm@1.0.0`).
- Voix : [Piper](https://github.com/rhasspy/piper) `fr_FR-siwis-medium` (données SIWIS, CC-BY 4.0), depuis Hugging Face.
