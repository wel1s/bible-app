// Recherche intelligente : un modèle d'IA (Google Gemini ou Grok de xAI) trouve les passages
// bibliques qui correspondent à une idée, même sans mot-clé commun (ex. « organiser les choses »).
//
// - La clé API de l'utilisateur reste sur son appareil (stockage local) et l'appel part directement
//   du navigateur vers le fournisseur choisi : aucun serveur intermédiaire.
// - L'IA ne donne que des références + les premiers mots du verset. Le texte affiché vient toujours
//   de la Bible Louis Segond 1910 de l'application, et chaque référence est vérifiée : décalage de
//   numérotation corrigé (Psaumes…), référence rejetée si elle ne correspond pas.
import { BOOKS, parseRef, normalize } from './books.js';

export const PROVIDERS = {
  gemini: {
    name: 'Google Gemini',
    note: 'Offre gratuite (avec limites quotidiennes)',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyHelp: 'Créez une clé gratuite sur Google AI Studio (compte Google).',
    defaultModel: 'gemini-2.5-flash',
  },
  grok: {
    name: 'Grok (xAI)',
    note: 'Payant : crédits à acheter sur console.x.ai',
    keyUrl: 'https://console.x.ai',
    keyHelp: 'Créez une clé sur console.x.ai (crédits prépayés).',
    defaultModel: 'grok-4.3',
  },
};

const KEY = 'bible-themes:ai';
const CACHE_KEY = 'bible-themes:ai-cache';

function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* stockage plein ou indisponible */
  }
}

export const aiConfig = {
  get() {
    return { provider: 'gemini', keys: {}, models: {}, ...load(KEY, {}) };
  },
  set(cfg) {
    save(KEY, cfg);
  },
  /** Fournisseur prêt à l'emploi (clé renseignée), ou null. */
  active() {
    const c = this.get();
    const key = c.keys[c.provider];
    return key ? { provider: c.provider, key, model: c.models[c.provider] || PROVIDERS[c.provider].defaultModel } : null;
  },
};

export class AIError extends Error {
  constructor(message, kind) {
    super(message);
    this.kind = kind; // 'key' | 'quota' | 'network' | 'format' | 'other'
  }
}

async function call(url, options) {
  let res;
  try {
    res = await fetch(url, options);
  } catch {
    throw new AIError('Pas de connexion internet : la recherche intelligente en a besoin.', 'network');
  }
  if (res.ok) return res.json();
  let detail = '';
  try {
    const body = await res.json();
    detail = body?.error?.message || body?.error || '';
  } catch {
    /* corps vide */
  }
  if (res.status === 401 || res.status === 403 || (res.status === 400 && /api key|api_key|apikey/i.test(detail))) {
    throw new AIError('Clé API refusée. Vérifiez-la dans les réglages de la recherche intelligente.', 'key');
  }
  if (res.status === 429) {
    throw new AIError('Limite atteinte chez le fournisseur (quota gratuit du jour ou crédits épuisés). Réessayez plus tard.', 'quota');
  }
  if (res.status === 404) throw new AIError('Modèle introuvable : choisissez-en un autre dans les réglages.', 'other');
  throw new AIError(`Erreur du service d'IA (${res.status}). ${String(detail).slice(0, 160)}`, 'other');
}

// ---- liste des modèles disponibles pour une clé ---------------------------------------
export async function listModels(provider, key) {
  if (provider === 'gemini') {
    const data = await call('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
      headers: { 'x-goog-api-key': key },
    });
    return (data.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => m.name.replace(/^models\//, ''))
      .filter((id) => /^gemini/.test(id) && !/(embedding|tts|image|audio|live|vision|robotics|computer)/.test(id))
      .sort(byPreference);
  }
  const data = await call('https://api.x.ai/v1/models', { headers: { Authorization: `Bearer ${key}` } });
  return (data.data || data.models || [])
    .map((m) => m.id)
    .filter((id) => /^grok/.test(id) && !/(image|video|voice|imagine|vision)/.test(id))
    .sort(byPreference);
}

/** Les modèles rapides et récents d'abord (flash > pro pour le coût et le quota gratuit). */
function byPreference(a, b) {
  const score = (id) =>
    (/flash/.test(id) && !/lite/.test(id) ? 0 : /lite/.test(id) ? 1 : 2) + (/preview|exp/.test(id) ? 3 : 0);
  return score(a) - score(b) || b.localeCompare(a, 'en', { numeric: true });
}

// ---- requête --------------------------------------------------------------------------
const BOOK_LIST = BOOKS.map((b) => b.name).join(', ');

const INSTRUCTIONS = `Tu es un bibliste expert et pédagogue. L'utilisateur décrit un thème, une situation de vie ou une question.
Trouve dans la Bible les passages qui traitent vraiment de cette idée, même s'ils n'emploient pas les mêmes mots :
principes, exemples de personnages, paroles de Jésus, proverbes, psaumes, épîtres.

Règles :
- 12 à 25 passages, du plus pertinent au moins pertinent ; Ancien et Nouveau Testament quand c'est possible.
- Chaque passage fait 1 à 6 versets consécutifs d'un même chapitre.
- "ref" : « Livre chapitre:verset » ou « Livre chapitre:verset-verset », avec exactement ces noms de livres : ${BOOK_LIST}.
- Numérotation des versets de la Bible Louis Segond 1910 dans sa forme numérique courante (comme la King James :
  dans les Psaumes, le titre fait partie du verset 1).
- "extrait" : les 6 à 12 premiers mots du premier verset, tels qu'ils figurent dans la Louis Segond 1910.
- "raison" : une phrase courte (25 mots maximum) qui explique le lien avec la demande.
- "resume" : 2 ou 3 phrases qui résument l'enseignement biblique sur ce sujet.
- N'invente jamais de référence. Si tu n'es pas certain d'un numéro de verset, n'inclus pas ce passage.
- Si la demande n'a aucun rapport avec la Bible ou la vie spirituelle, renvoie une liste vide et explique-le dans "resume".`;

const SCHEMA = {
  type: 'object',
  properties: {
    resume: { type: 'string' },
    passages: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ref: { type: 'string' },
          extrait: { type: 'string' },
          raison: { type: 'string' },
        },
        required: ['ref', 'extrait', 'raison'],
      },
    },
  },
  required: ['resume', 'passages'],
};

async function askGemini(query, key, model) {
  const data = await call(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: INSTRUCTIONS }] },
      contents: [{ role: 'user', parts: [{ text: query }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.3 },
    }),
  });
  const cand = data.candidates?.[0];
  if (!cand) throw new AIError(data.promptFeedback?.blockReason ? 'Demande refusée par le service.' : 'Réponse vide du service.', 'format');
  return (cand.content?.parts || []).map((p) => p.text || '').join('');
}

async function askGrok(query, key, model) {
  const data = await call('https://api.x.ai/v1/responses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      instructions: INSTRUCTIONS,
      input: query,
      store: false,
      text: { format: { type: 'json_schema', name: 'passages_bibliques', schema: SCHEMA } },
    }),
  });
  if (typeof data.output_text === 'string') return data.output_text;
  return (data.output || [])
    .filter((o) => o.type === 'message')
    .flatMap((o) => o.content || [])
    .filter((c) => c.type === 'output_text')
    .map((c) => c.text)
    .join('');
}

function parseJSON(text) {
  const clean = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '');
  try {
    return JSON.parse(clean);
  } catch {
    const m = clean.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new AIError("Réponse de l'IA illisible. Réessayez.", 'format');
  }
}

// ---- vérification des références contre le texte Louis Segond --------------------------
const words = (s) => normalize(s).match(/[a-z]{3,}/g) || [];

function similarity(extrait, verse) {
  const w = words(extrait);
  if (!w.length) return 0;
  const text = new Set(words(verse));
  return w.filter((x) => text.has(x)).length / w.length;
}

/**
 * Transforme la réponse de l'IA en passages vérifiés.
 * `chapter(b, c)` renvoie les versets d'un chapitre (tableau de textes) ou null.
 */
export function verifyPassages(items, chapter) {
  const out = [];
  const seen = new Set();
  let rejected = 0;
  for (const it of items || []) {
    const ref = parseRef(String(it.ref || '').replace(/\s+/g, ' '));
    const verses = ref && chapter(ref.book.id, ref.chapter);
    if (!ref || !verses) {
      rejected++;
      continue;
    }
    const from = ref.from || 1;
    const len = Math.min(6, Math.max(1, (ref.to || from) - from + 1));
    // cherche le meilleur alignement autour de la référence donnée (décalages de numérotation)
    let best = { score: -1, shift: 0 };
    for (const shift of [0, -1, 1, -2, 2, -3, 3]) {
      const v = from + shift;
      if (v < 1 || v > verses.length) continue;
      const s = it.extrait ? similarity(it.extrait, verses[v - 1]) : 0.6;
      if (s > best.score + 0.15 || (shift === 0 && s >= best.score)) best = { score: s, shift };
    }
    if (best.score < 0.45) {
      rejected++;
      continue;
    }
    const f = from + best.shift;
    const t = Math.min(verses.length, f + len - 1);
    const key = `${ref.book.id}:${ref.chapter}:${f}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ b: ref.book.id, c: ref.chapter, f, t, x: verses.slice(f - 1, t), why: String(it.raison || '').slice(0, 220) });
  }
  return { passages: out, rejected };
}

// ---- point d'entrée -------------------------------------------------------------------
export async function aiSearch(query, chapter) {
  const active = aiConfig.active();
  if (!active) throw new AIError('Aucune clé API configurée.', 'key');
  const cacheId = `${active.provider}:${active.model}:${normalize(query).trim()}`;
  const cache = load(CACHE_KEY, {});
  let raw = cache[cacheId]?.raw;
  if (!raw) {
    const text = await (active.provider === 'gemini' ? askGemini : askGrok)(query, active.key, active.model);
    raw = parseJSON(text);
    // garde les 30 dernières recherches pour ne pas consommer le quota deux fois
    const entries = Object.entries(cache).sort((a, b) => b[1].at - a[1].at).slice(0, 29);
    save(CACHE_KEY, Object.fromEntries([...entries, [cacheId, { raw, at: Date.now() }]]));
  }
  const { passages, rejected } = verifyPassages(raw.passages, chapter);
  return { summary: String(raw.resume || ''), passages, rejected, provider: active.provider, model: active.model };
}
