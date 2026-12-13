// Service worker : l'application et la Bible complète restent disponibles hors connexion.
const VERSION = 'v7';
const CACHE = `bible-themes-${VERSION}`;
const ASSETS = [
  './',
  'index.html',
  'css/style.css',
  'js/app.js',
  'js/audio.js',
  'js/bible.js',
  'js/books.js',
  'js/store.js',
  'js/speech-text.js',
  'js/ai.js',
  'js/voice.js',
  'js/voice-files.js',
  'js/voice-worker.js',
  'vendor/ort/ort.wasm.min.js',
  'vendor/piper/piper-phonemize.js',
  'data/audio.json',
  'data/images.json',
  'fonts/plus-jakarta-sans-latin-400-normal.woff2',
  'fonts/plus-jakarta-sans-latin-500-normal.woff2',
  'fonts/plus-jakarta-sans-latin-600-normal.woff2',
  'fonts/plus-jakarta-sans-latin-700-normal.woff2',
  'fonts/lora-latin-400-normal.woff2',
  'data/themes.json',
  'data/bible.json',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-180.png',
];

// petites images des thèmes (cartes), mises en cache dès l'installation
const THEMES = ['amour', 'louange', 'foi', 'esperance', 'paix', 'joie', 'misericorde', 'pardon', 'priere', 'grace', 'force',
  'protection', 'consolation', 'guerison', 'sagesse', 'provision', 'reconnaissance', 'saint-esprit', 'humilite', 'parole',
  'fidelite', 'patience', 'vie-eternelle'];
ASSETS.push(...THEMES.map((t) => `img/themes/${t}-sm.webp`));

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      // (la voix intégrée, cache « bible-voix-… », est gardée d'une version à l'autre)
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('bible-themes-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Réseau d'abord pour avoir la dernière version, cache en secours (hors ligne).
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Fichiers audio : laissés au navigateur (requêtes partielles « Range » nécessaires à la lecture).
  if (url.pathname.includes('/audio/')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))),
  );
});
