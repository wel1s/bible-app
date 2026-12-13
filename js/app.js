import { BOOKS, parseRef, formatRef } from './books.js';
import {
  loadThemes, loadBible, isBibleLoaded, getChapter, chapterCount, findByPatterns, searchText,
  queryToPatterns, matchRanges, matchThemes, testamentOf,
} from './bible.js';
import { store, passageKey } from './store.js';
import { aiConfig, aiSearch, listModels, PROVIDERS, AIError } from './ai.js';
import { player, ttsSupported, frenchVoices, setAudioManifest, playlistHasFiles, listDuration, textProgress } from './audio.js';
import { voice } from './voice.js';
import { VOICE_TOTAL } from './voice-files.js';

const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');
const PAGE = 60;

let THEMES = [];
let CREDITS = {};
const PASSAGE_THEME = new Map(); // passage -> thème (pour choisir une image)
let currentList = null; // playlist de la vue affichée
let cleanup = [];

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2200);
}

const ICONS = {
  play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="M12 21.4 10.6 20C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.6 11.5z"/></svg>',
  note: '<svg viewBox="0 0 24 24"><path d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75zM20.7 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75z"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M21 5c-1.1-.35-2.3-.5-3.5-.5-1.95 0-4.05.4-5.5 1.5-1.45-1.1-3.55-1.5-5.5-1.5S2.45 4.9 1 6v14.65c0 .25.25.5.5.5.1 0 .15-.05.25-.05C3.1 20.45 5.05 20 6.5 20c1.95 0 4.05.4 5.5 1.5 1.35-.85 3.8-1.5 5.5-1.5 1.65 0 3.35.3 4.75 1.05.1.05.15.05.25.05.25 0 .5-.25.5-.5V6c-.6-.45-1.25-.75-2-1zm0 13.5c-1.1-.35-2.3-.5-3.5-.5-1.7 0-4.15.65-5.5 1.5V8c1.35-.85 3.8-1.5 5.5-1.5 1.2 0 2.4.15 3.5.5z"/></svg>',
  medit: '<svg viewBox="0 0 24 24"><path d="M12 2a3 3 0 1 1 0 6 3 3 0 0 1 0-6zm9 14v-2c-2.2 0-4.2-1-5.6-2.6l-1.3-1.6A2 2 0 0 0 12.5 9h-1a2 2 0 0 0-1.6.8L8.6 11.4A7.4 7.4 0 0 1 3 14v2c2.8 0 5.3-1.2 7-3.1V15l-4 4v1h12v-1l-4-4v-2.1c1.7 1.9 4.2 3.1 7 3.1z"/></svg>',
  spark: '<svg viewBox="0 0 24 24"><path d="M10 2.5 11.8 8l5.7 1.9-5.7 1.9L10 17.4l-1.8-5.6L2.5 9.9 8.2 8zm8 10 .9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M9 3h6l1 1h4v2H4V4h4zm-3 5h12l-1 13H7z"/></svg>',
  save: '<svg viewBox="0 0 24 24"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>',
  info: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16zm-1 7v6h2v-6zm0-4v2h2V7z"/></svg>',
  search: '<svg viewBox="0 0 24 24"><path d="M10.5 3a7.5 7.5 0 0 1 5.96 12.05l4.25 4.24-1.42 1.42-4.24-4.25A7.5 7.5 0 1 1 10.5 3zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15.4 7.4 14 6l-6 6 6 6 1.4-1.4-4.6-4.6z"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path d="M12 4 10.6 5.4l5.6 5.6H4v2h12.2l-5.6 5.6L12 20l8-8z"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 5a3 3 0 1 1 6 0v3H9zm3 7a2 2 0 0 1 1 3.7V20h-2v-2.3A2 2 0 0 1 12 14z"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><path d="M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm0 3v13h10V5zm5 14.2a1 1 0 1 0 0 .01z"/></svg>',
  headphones: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 0 0-9 9v7a2 2 0 0 0 2 2h2v-8H5v-1a7 7 0 0 1 14 0v1h-2v8h2a2 2 0 0 0 2-2v-7a9 9 0 0 0-9-9z"/></svg>',
};

// ---- images des thèmes ------------------------------------------------------------
const themeImg = (id, small = false) => `img/themes/${id}${small ? '-sm' : ''}.webp`;
// cadrage des images (zone importante à garder visible)
const FOCUS = { grace: '50% 10%', louange: '50% 22%', misericorde: '50% 30%', 'vie-eternelle': '50% 70%' };
const focus = (id) => (FOCUS[id] ? ` style="object-position:${FOCUS[id]}"` : '');
/** Image associée à un passage : celle de la liste (thème) ou du premier thème qui contient ce passage. */
const imageFor = (list, p) => list?.theme || (p && PASSAGE_THEME.get(passageKey(p))) || 'parole';

const CATEGORIES = [
  ['tous', 'Tous', null],
  ['dieu', 'Qui est Dieu', ['amour', 'misericorde', 'fidelite', 'grace', 'saint-esprit', 'parole']],
  ['coeur', 'Paix du cœur', ['paix', 'joie', 'esperance', 'consolation', 'force', 'protection', 'guerison']],
  ['vie', 'Vie avec Dieu', ['priere', 'louange', 'reconnaissance', 'foi', 'pardon', 'humilite', 'patience', 'sagesse']],
  ['promesses', 'Promesses', ['provision', 'protection', 'guerison', 'vie-eternelle', 'fidelite']],
];
let homeCat = 'tous';

const fmtMin = (sec) => (sec >= 90 ? `${Math.round(sec / 60)} min` : `${Math.max(1, Math.round(sec))} s`);
const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const themeList = (t) => ({ id: `theme:${t.id}`, title: t.name, theme: t.id, items: t.passages, route: `#/theme/${t.id}` });

function themeCard(t) {
  const dur = listDuration(t.passages);
  return `<article class="tcard" data-id="${t.id}">
    <img src="${themeImg(t.id, true)}" alt="" loading="lazy"${focus(t.id)} />
    <a class="tcard-link" href="#/theme/${t.id}">
      <span class="tcard-title">${esc(t.name)}</span>
      <span class="tcard-meta">${t.passages.length} passages${dur ? ` · ${fmtMin(dur)}` : ''}</span>
    </a>
    <button class="tcard-play" data-play-theme="${t.id}" aria-label="Écouter le thème ${esc(t.name)}">${ICONS.play}</button>
  </article>`;
}

// ---- rendu d'un passage ---------------------------------------------------------
function highlight(text, patterns) {
  if (!patterns?.length) return esc(text);
  const ranges = matchRanges(text, patterns);
  let out = '';
  let pos = 0;
  for (const [a, b] of ranges) {
    out += esc(text.slice(pos, a)) + '<mark>' + esc(text.slice(a, b)) + '</mark>';
    pos = b;
  }
  return out + esc(text.slice(pos));
}

function passageText(p, patterns) {
  if (p.x.length === 1) return highlight(p.x[0], patterns);
  return p.x.map((t, i) => `<sup>${p.f + i}</sup>${highlight(t, patterns)}`).join(' ');
}

function passageCard(p, idx, opts = {}) {
  const fav = store.isFavorite(p);
  const note = store.getNote(p);
  const ref = formatRef(p.b, p.c, p.f, p.t);
  return `
  <article class="passage${opts.active ? ' active' : ''}" data-idx="${idx}" id="p-${idx}">
    <header>
      <a class="ref" href="${chapterHref(p)}" data-act="chapter" title="Lire tout le chapitre">${esc(ref)}</a>
      ${opts.badge ? `<span class="badge">${esc(opts.badge)}</span>` : ''}
    </header>
    ${p.why ? `<p class="why">${ICONS.spark}<span>${esc(p.why)}</span></p>` : ''}
    <p class="text" data-act="chapter" title="Toucher pour lire tout le chapitre">${passageText(p, opts.patterns)}</p>
    ${note ? `<p class="note-preview">✎ ${esc(note)}</p>` : ''}
    <div class="actions">
      <button class="act" data-act="play" title="Écouter à partir d'ici">${ICONS.play}<span>Écouter</span></button>
      <button class="act" data-act="meditate" title="Méditer ce passage">${ICONS.medit}<span>Méditer</span></button>
      <button class="act${fav ? ' on' : ''}" data-act="fav" aria-pressed="${fav}" title="Ajouter à mes versets">${ICONS.heart}<span>${fav ? 'Gardé' : 'Garder'}</span></button>
      <button class="act${note ? ' on' : ''}" data-act="note" title="Écrire une note">${ICONS.note}<span>Note</span></button>
      <button class="act" data-act="chapter" title="Lire tout le chapitre">${ICONS.book}<span>Chapitre ${p.c}</span></button>
    </div>
    <div class="note-editor" hidden>
      <textarea rows="3" placeholder="Ce que Dieu me dit à travers ce passage…">${esc(note)}</textarea>
    </div>
  </article>`;
}

function isPlayingList(list) {
  return player.state.playlist && list && player.state.playlist.id === list.id;
}

function listHTML(list, from, to, opts) {
  const active = isPlayingList(list) ? player.state.index : -1;
  return list.items
    .slice(from, to)
    .map((p, i) => passageCard(p, from + i, { ...opts, active: from + i === active, badge: opts.badgeFor?.(p) }))
    .join('');
}

/** Liste paginée de passages + bouton « Afficher plus ». */
function renderList(container, list, opts = {}) {
  let shown = Math.min(PAGE, list.items.length);
  container.innerHTML = `<div class="list">${listHTML(list, 0, shown, opts)}</div>
    ${list.items.length > shown ? `<button class="btn more">Afficher plus (${list.items.length - shown} restants)</button>` : ''}`;
  const more = $('.more', container);
  more?.addEventListener('click', () => {
    const next = Math.min(shown + PAGE, list.items.length);
    $('.list', container).insertAdjacentHTML('beforeend', listHTML(list, shown, next, opts));
    shown = next;
    if (shown >= list.items.length) more.remove();
    else more.textContent = `Afficher plus (${list.items.length - shown} restants)`;
  });
  list.ensureVisible = (idx) => {
    while (idx >= shown && more?.isConnected) more.click();
  };
}

/** Lien vers le chapitre complet, avec le ou les versets mis en évidence. */
const chapterHref = (p) => `#/lire/${p.b}/${p.c}?v=${p.f}${p.t && p.t !== p.f ? `&to=${p.t}` : ''}`;

// Page d'où l'on vient quand on ouvre un chapitre (pour y revenir au même endroit).
let returnTo = null;
function openChapter(p, idx = null) {
  const here = location.hash || '#/';
  if (!here.startsWith('#/lire/')) returnTo = { hash: here, idx };
  location.hash = chapterHref(p);
}

const verseToPassage = (v) => ({ b: v.b, c: v.c, f: v.v, t: v.v, x: [v.t] });

function loadingHTML(msg = 'Chargement de la Bible…') {
  return `<div class="loading"><span class="spinner"></span>${esc(msg)}</div>`;
}

// ---- vues -----------------------------------------------------------------------
function verseOfTheDay() {
  const seen = new Set();
  const all = [];
  for (const t of THEMES)
    for (const p of t.passages) {
      const k = passageKey(p);
      if (!seen.has(k) && p.x.join(' ').length < 320) {
        seen.add(k);
        all.push({ p, t });
      }
    }
  const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
  return all[(day * 7919) % all.length];
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Bonsoir' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
}

function viewHome() {
  const votd = verseOfTheDay();
  const last = THEMES.find((t) => t.id === store.lastTheme);
  currentList = { id: 'votd', title: 'Verset du jour', theme: votd.t.id, items: [votd.p] };
  view.innerHTML = `
    <section class="home-hero">
      <img class="hero-img" src="${themeImg(votd.t.id)}" alt=""${focus(votd.t.id)} />
      <div class="hero-shade"></div>
      <div class="hh-top">
        <a class="logo" href="#/"><img src="icons/icon-192.png" alt="" />Bible par thèmes</a>
        <a class="round glass" href="#/recherche" aria-label="Rechercher">${ICONS.search}</a>
      </div>
      <p class="greet">${greeting()} !</p>
      <p class="greet-sub">${last ? 'Heureux de vous revoir' : 'Étudier, écouter et méditer la Parole'}</p>
      <div class="hh-spacer"></div>
      <a class="pill" href="#/theme/${votd.t.id}">Verset du jour</a>
      <h1 class="hh-title">${esc(votd.t.name)}</h1>
      <p class="hh-verse" id="votd-text" title="Toucher pour lire tout le chapitre">${passageText(votd.p)}</p>
      <a class="hh-ref" href="${chapterHref(votd.p)}">${esc(formatRef(votd.p.b, votd.p.c, votd.p.f, votd.p.t))}</a>
      <div class="hh-actions">
        <button class="btn white" data-votd="play">${ICONS.play} Écouter</button>
        <button class="btn glass" data-votd="meditate">${ICONS.medit} Méditer</button>
      </div>
    </section>

    <h2 class="ask">De quoi votre <em>âme</em> a-t-elle besoin aujourd’hui ?</h2>
    <div class="chips" id="cats">
      ${CATEGORIES.map(([k, l]) => `<button class="chip${k === homeCat ? ' on' : ''}" data-cat="${k}">${l}</button>`).join('')}
    </div>
    ${last ? `<a class="continue" href="#/theme/${last.id}">
        <img src="${themeImg(last.id, true)}" alt="" />
        <span><small>Reprendre</small><strong>${esc(last.name)}</strong></span>
        <span class="round">${ICONS.arrow}</span></a>` : ''}
    ${store.customThemes().length ? `<h2 class="section-title">Mes thèmes</h2>
      <div class="tgrid">${store.customThemes().map((t) => `<article class="tcard">
        <img src="${themeImg(customImage(t), true)}" alt="" loading="lazy"${focus(customImage(t))} />
        <a class="tcard-link" href="#/theme/${t.id}"><span class="tcard-title">${esc(t.name)}</span>
          <span class="tcard-meta">${t.passages.length} passages · recherche intelligente</span></a>
      </article>`).join('')}</div>
      <h2 class="section-title">Tous les thèmes</h2>` : ''}
    <div class="tgrid" id="tgrid">${THEMES.map(themeCard).join('')}</div>
    ${footerHTML()}`;

  const filter = () => {
    const ids = CATEGORIES.find((c) => c[0] === homeCat)[2];
    view.querySelectorAll('.tcard').forEach((c) => (c.hidden = Boolean(ids) && !ids.includes(c.dataset.id)));
    view.querySelectorAll('[data-cat]').forEach((b) => b.classList.toggle('on', b.dataset.cat === homeCat));
  };
  $('#cats').onclick = (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    homeCat = b.dataset.cat;
    filter();
  };
  filter();
  $('#votd-text').onclick = () => !window.getSelection()?.toString() && openChapter(votd.p);
  view.querySelectorAll('[data-votd]').forEach((b) =>
    b.addEventListener('click', () => {
      player.load(currentList, 0, b.dataset.votd === 'play');
      if (b.dataset.votd === 'meditate') openMeditation();
    }),
  );
}

function footerHTML() {
  return `<footer class="foot">Louis Segond 1910 (domaine public) · Images : Wikimedia Commons ·
    <button data-credits>Crédits</button></footer>`;
}

/** Indique si la liste peut être écoutée écran éteint. */
const OK_NOTE = `<p class="audio-note ok">${ICONS.lock}<span>Écoute possible <strong>écran éteint</strong> ou en utilisant d'autres applications.</span></p>`;
const VOICE_MB = Math.round(VOICE_TOTAL / 1e6 / 10) * 10;
function audioNote(list) {
  if (!list?.items.length) return '';
  if (playlistHasFiles(list)) return OK_NOTE;
  return `<div data-voice-note>${voiceNote()}</div>`;
}
/** Note pour les passages sans enregistrement : dépend de la voix intégrée. */
function voiceNote() {
  if (voice.ready) return OK_NOTE;
  if (voice.status === 'downloading') {
    return `<p class="audio-note">${ICONS.lock}<span>Téléchargement de la voix intégrée… <strong>${Math.floor(voice.progress * 100)} %</strong>
      <span class="voice-bar"><i style="width:${voice.progress * 100}%"></i></span></span></p>`;
  }
  const phone = `Ici, la lecture utilise la voix du téléphone : <strong>gardez l'écran allumé</strong> pendant l'écoute.`;
  if (voice.status === 'unsupported') {
    return `<p class="audio-note">${ICONS.phone}<span>${phone}
      Les <a href="#/">versets clés des thèmes</a> s'écoutent aussi écran éteint.</span></p>`;
  }
  return `<p class="audio-note">${ICONS.phone}<span>${phone}${voice.status === 'error' ? ` <strong>${esc(voice.error)}</strong>` : ''}
    <button class="btn voice-dl" data-voice-install>${ICONS.lock} Écouter écran éteint partout (${VOICE_MB} Mo, une seule fois)</button></span></p>`;
}
function renderVoiceNotes() {
  document.querySelectorAll('[data-voice-note]').forEach((n) => (n.innerHTML = voiceNote()));
  renderVoiceSettings();
}
voice.onChange(renderVoiceNotes);

async function viewTheme(id, tab, params) {
  const custom = store.customThemes().find((t) => t.id === id);
  if (custom) return viewCustomTheme(custom);
  const theme = THEMES.find((t) => t.id === id);
  if (!theme) return viewNotFound();
  store.setLastTheme(id);
  const testament = params.get('t') || '';
  view.innerHTML = `
    <section class="theme-hero">
      <img class="hero-img" src="${themeImg(theme.id)}" alt=""${focus(theme.id)} />
      <div class="hero-shade"></div>
      <div class="hh-top">
        <a class="round glass" href="#/" aria-label="Tous les thèmes">${ICONS.back}</a>
        <button class="round glass" data-credits="${theme.id}" aria-label="Crédit de l'image">${ICONS.info}</button>
      </div>
      <h1>${esc(theme.name)}</h1>
      <p>${esc(theme.description)}</p>
      <div class="theme-meta">
        <span class="pill">${theme.passages.length} passages clés</span>
        ${listDuration(theme.passages) ? `<span class="pill">${fmtMin(listDuration(theme.passages))} d’écoute</span>` : ''}
      </div>
      <div class="hh-actions">
        <button class="btn white" id="listen-all">${ICONS.play} ${tab === 'bible' ? 'Écouter ces versets' : 'Écouter'}</button>
        <button class="btn glass" id="meditate-all">${ICONS.medit} Méditer un à un</button>
      </div>
    </section>
    <nav class="tabs" role="tablist">
      <a role="tab" href="#/theme/${id}" aria-selected="${tab !== 'bible'}">Versets clés <span>${theme.passages.length}</span></a>
      <a role="tab" href="#/theme/${id}/bible" aria-selected="${tab === 'bible'}">Toute la Bible <span id="bible-count">…</span></a>
    </nav>
    <div id="theme-filters"></div>
    <div id="theme-list"></div>`;

  const listEl = $('#theme-list');
  let list;
  if (tab !== 'bible') {
    list = themeList(theme);
    currentList = list;
    $('#theme-filters').innerHTML = audioNote(list);
    renderList(listEl, list);
  } else {
    listEl.innerHTML = loadingHTML();
  }

  const bindHero = () => {
    $('#listen-all').onclick = () => player.load(currentList, 0, true);
    $('#meditate-all').onclick = () => {
      player.load(currentList, 0, false);
      openMeditation();
    };
  };
  bindHero();

  try {
    await loadBible();
  } catch (e) {
    if (tab === 'bible') listEl.innerHTML = `<p class="empty">${esc(e.message)}. Vérifiez votre connexion.</p>`;
    return;
  }
  if (!view.contains(listEl)) return; // l'utilisateur a changé de page
  const verses = findByPatterns(theme.keywords);
  $('#bible-count').textContent = verses.length;
  if (tab === 'bible') {
    const filtered = testament ? verses.filter((v) => testamentOf(v.b) === testament) : verses;
    list = {
      id: `theme:${id}:bible:${testament}`,
      title: `${theme.name} — toute la Bible`,
      theme: theme.id,
      items: filtered.map(verseToPassage),
      route: location.hash,
    };
    currentList = list;
    $('#theme-filters').innerHTML = `
      <p class="intro">Tous les versets de la Bible contenant les mots liés au thème
      (${theme.keywords.length > 1 ? 'par ex.' : ''} <em>${esc(sampleWords(theme))}</em>).</p>
      <div class="chips">
        ${[['', 'Toute la Bible'], ['AT', 'Ancien Testament'], ['NT', 'Nouveau Testament']]
          .map(([k, l]) => `<a class="chip${k === testament ? ' on' : ''}" href="#/theme/${id}/bible${k ? '?t=' + k : ''}">${l}</a>`)
          .join('')}
        <span class="count">${filtered.length} versets</span>
      </div>
      ${audioNote(list)}`;
    renderList(listEl, list, { patterns: theme.keywords });
  }
}

function sampleWords(theme) {
  const words = {
    amour: 'amour, aimer, charité', louange: 'louange, louer, célébrer, exalter, cantique', foi: 'foi, croire, croyant',
    esperance: 'espérance, espérer', paix: 'paix, paisible', joie: 'joie, se réjouir, allégresse', pardon: 'pardon, pardonner, rémission', misericorde: 'miséricorde, compassion, pitié',
    priere: 'prière, prier, invoquer, exaucer', grace: 'grâce, salut, sauver, rédemption', force: 'fortifier, courage, ne crains point',
    protection: 'refuge, bouclier, forteresse, confiance', consolation: 'consoler, larmes, affliction, épreuve', guerison: 'guérir, malade, santé',
    sagesse: 'sage, sagesse, intelligence, discernement', provision: 'pourvoir, besoins, nourrir, abondance, bénédiction',
    reconnaissance: 'rendre grâces, remercier', 'saint-esprit': 'Saint-Esprit, Esprit de Dieu, Consolateur', humilite: 'humble, humilier, orgueil',
    parole: 'parole, loi, Écritures, préceptes, commandements', fidelite: 'fidèle, fidélité, bonté, promesse',
    patience: 'patience, persévérance, constance', 'vie-eternelle': 'vie éternelle, résurrection, ressusciter',
  };
  return words[theme.id] || theme.name.toLowerCase();
}

const searchHref = (q, ia) => {
  const p = new URLSearchParams();
  if (ia) p.set('mode', 'ia');
  if (q) p.set('q', q);
  const qs = p.toString();
  return `#/recherche${qs ? '?' + qs : ''}`;
};

async function viewSearch(params) {
  const q = params.get('q') || '';
  const ia = params.get('mode') === 'ia';
  view.innerHTML = `
    <div class="page-top"><h1>Recherche</h1></div>
    <div class="mode-switch" role="tablist">
      <a role="tab" href="${searchHref(q, false)}" aria-selected="${!ia}">${ICONS.search} Mots et références</a>
      <a role="tab" href="${searchHref(q, true)}" aria-selected="${ia}">${ICONS.spark} Recherche intelligente</a>
    </div>
    <form class="searchbox" id="search-form" role="search">
      ${ia ? ICONS.spark : ICONS.search}
      <input name="q" type="search" autocomplete="off" value="${esc(q)}" aria-label="Rechercher" autofocus
        placeholder="${ia ? 'Une idée, une situation : organiser ma vie…' : 'amour, « ne crains point », Psaume 23…'}" />
      <button class="btn primary">Chercher</button>
    </form>
    <p class="hint">${
      ia
        ? 'Décrivez une idée ou une situation : l’IA trouve les passages qui en parlent, même sans les mêmes mots.'
        : 'Plusieurs mots : versets contenant tous ces mots. Entre guillemets : expression exacte. Accents facultatifs.'
    }</p>
    <div id="search-results"></div>`;
  const form = $('#search-form');
  const input = form.elements.q;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    location.hash = searchHref(input.value.trim(), ia);
  });
  if (ia) return viewAISearch(q, input);
  if (!q) {
    $('#search-results').innerHTML = `<div class="suggest"><h2 class="section-title">Idées de recherche</h2>
      <div class="chips" style="flex-wrap:wrap">${['amour', 'louange', 'ne crains point', 'paix', 'lumière', 'berger', 'Psaume 23', 'Jean 3:16', '1 Corinthiens 13']
        .map((s) => `<a class="chip" href="#/recherche?q=${encodeURIComponent(s)}">${esc(s)}</a>`)
        .join('')}</div></div>`;
    input.focus();
    return;
  }

  const res = $('#search-results');
  let html = '';
  const ref = parseRef(q);
  if (ref && ref.chapter <= 150) {
    html += `<a class="ref-jump" href="#/lire/${ref.book.id}/${ref.chapter}${ref.from ? '?v=' + ref.from : ''}">
      ${ICONS.book} <span>Lire <strong>${esc(formatRef(ref.book.id, ref.chapter, ref.from, ref.to))}</strong></span></a>`;
  }
  const themes = matchThemes(THEMES, q);
  if (themes.length) {
    html += `<h2 class="section-title">Thèmes</h2><div class="theme-row">${themes
      .map((t) => `<a class="theme-pill" href="#/theme/${t.id}"><img src="${themeImg(t.id, true)}" alt="" />${esc(t.name)}</a>`)
      .join('')}</div>`;
  }
  res.innerHTML = html + loadingHTML();
  try {
    await loadBible();
  } catch (e) {
    res.innerHTML = html + `<p class="empty">${esc(e.message)}</p>`;
    return;
  }
  if (!view.contains(res)) return;
  const verses = searchText(q);
  const list = { id: `search:${q}`, title: `Recherche : ${q}`, items: verses.map(verseToPassage), route: location.hash };
  currentList = list;
  const patterns = queryToPatterns(q);
  html += `<div class="results-head"><h2 class="section-title">${verses.length} verset${verses.length > 1 ? 's' : ''} contenant « ${esc(q)} »</h2>
    ${verses.length ? `<button class="btn primary" id="listen-results">${ICONS.play} Tout écouter</button>` : ''}</div>
    ${audioNote(list)}
    <div id="result-list"></div>`;
  res.innerHTML = html;
  if (!verses.length) {
    $('#result-list').innerHTML = `<p class="empty">Aucun verset trouvé. Essayez un mot plus court (ex. « aim » pour aimer, aimé, aime…).</p>`;
    return;
  }
  $('#listen-results').onclick = () => player.load(list, 0, true);
  renderList($('#result-list'), list, { patterns, badgeFor: (p) => testamentOf(p.b) });
}

// ---- recherche intelligente (IA) ---------------------------------------------------------
const AI_IDEAS = ['organiser les choses', 'gérer mon argent', 'je me sens seul', 'pardonner à un proche',
  'réussir mes études', 'choisir un conjoint', 'la colère', 'le travail bien fait', 'prendre une décision'];

async function viewAISearch(q, input) {
  const res = $('#search-results');
  const active = aiConfig.active();
  if (!active) {
    res.innerHTML = `<div class="ai-card">
      <h2>${ICONS.spark} Activer la recherche intelligente</h2>
      <p>Une IA (Google Gemini, gratuite, ou Grok) comprend votre idée et trouve les passages bibliques qui en parlent,
      même s’ils n’emploient pas les mêmes mots. Il suffit d’une clé personnelle, qui reste sur votre appareil.</p>
      <button class="btn primary" data-ai-settings>Configurer en 2 minutes</button>
    </div>`;
    return;
  }
  const providerLine = `<p class="ai-provider">${esc(PROVIDERS[active.provider].name)} · ${esc(active.model)} ·
    <button class="link" data-ai-settings>réglages</button></p>`;
  if (!q) {
    res.innerHTML = `${providerLine}<h2 class="section-title">Exemples</h2>
      <div class="chips" style="flex-wrap:wrap">${AI_IDEAS.map((s) => `<a class="chip" href="${searchHref(s, true)}">${esc(s)}</a>`).join('')}</div>`;
    input.focus();
    return;
  }
  res.innerHTML = providerLine + loadingHTML('L’IA cherche dans la Bible…');
  let result;
  try {
    await loadBible();
    result = await aiSearch(q, (b, c) => getChapter(b, c)?.map((v) => v.t) || null);
  } catch (e) {
    if (!view.contains(res)) return;
    const msg = e instanceof AIError ? e.message : `Erreur inattendue : ${e.message}`;
    res.innerHTML = `${providerLine}<div class="ai-card error"><p>${esc(msg)}</p>
      ${e.kind === 'key' ? '<button class="btn primary" data-ai-settings>Vérifier la clé</button>' : `<a class="btn" href="${searchHref(q, true)}">Réessayer</a>`}</div>`;
    return;
  }
  if (!view.contains(res)) return;
  const list = { id: `ia:${q}`, title: q, items: result.passages, route: location.hash };
  currentList = list;
  res.innerHTML = `${providerLine}
    ${result.summary ? `<div class="ai-summary">${ICONS.spark}<p>${esc(result.summary)}</p></div>` : ''}
    <div class="results-head"><h2 class="section-title">${result.passages.length} passage${result.passages.length > 1 ? 's' : ''} sur « ${esc(q)} »</h2></div>
    ${result.passages.length ? `<div class="hh-actions">
        <button class="btn primary" id="ia-listen">${ICONS.play} Tout écouter</button>
        <button class="btn" id="ia-med">${ICONS.medit} Méditer</button>
        <button class="btn" id="ia-save">${ICONS.save} Enregistrer comme thème</button>
      </div>${audioNote(list)}` : ''}
    <div id="result-list"></div>
    <p class="hint">Références proposées par l’IA puis vérifiées une à une sur le texte Louis Segond 1910${
      result.rejected ? ` (${result.rejected} écartée${result.rejected > 1 ? 's' : ''} car non conforme${result.rejected > 1 ? 's' : ''})` : ''
    }. Le texte affiché est toujours celui de la Bible.</p>`;
  if (!result.passages.length) {
    $('#result-list').innerHTML = `<p class="empty">Aucun passage trouvé. Essayez de décrire l’idée autrement.</p>`;
    return;
  }
  renderList($('#result-list'), list);
  $('#ia-listen').onclick = () => player.load(list, 0, true);
  $('#ia-med').onclick = () => {
    player.load(list, 0, false);
    openMeditation();
  };
  $('#ia-save').onclick = () => {
    const id = 'perso-' + q.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    store.saveCustomTheme({ id, name: q.charAt(0).toUpperCase() + q.slice(1), summary: result.summary, passages: result.passages, created: Date.now() });
    toast('Thème enregistré dans « Mes thèmes »');
    location.hash = `#/theme/${id}`;
  };
}

const customImage = (t) => PASSAGE_THEME.get(passageKey(t.passages[0] || {})) || 'parole';

function viewCustomTheme(theme) {
  const img = customImage(theme);
  const list = { id: `theme:${theme.id}`, title: theme.name, theme: img, items: theme.passages, route: location.hash };
  currentList = list;
  view.innerHTML = `
    <section class="theme-hero">
      <img class="hero-img" src="${themeImg(img)}" alt=""${focus(img)} />
      <div class="hero-shade"></div>
      <div class="hh-top">
        <a class="round glass" href="#/" aria-label="Accueil">${ICONS.back}</a>
        <button class="round glass" id="ct-delete" aria-label="Supprimer ce thème">${ICONS.trash}</button>
      </div>
      <h1>${esc(theme.name)}</h1>
      ${theme.summary ? `<p>${esc(theme.summary)}</p>` : ''}
      <div class="theme-meta"><span class="pill">${ICONS.spark} Mon thème</span><span class="pill">${theme.passages.length} passages</span></div>
      <div class="hh-actions">
        <button class="btn white" id="listen-all">${ICONS.play} Écouter</button>
        <button class="btn glass" id="meditate-all">${ICONS.medit} Méditer un à un</button>
      </div>
    </section>
    <div style="height:16px"></div>
    ${audioNote(list)}
    <div id="theme-list"></div>`;
  renderList($('#theme-list'), list);
  $('#listen-all').onclick = () => player.load(list, 0, true);
  $('#meditate-all').onclick = () => {
    player.load(list, 0, false);
    openMeditation();
  };
  $('#ct-delete').onclick = () => {
    if (!confirm(`Supprimer le thème « ${theme.name} » ?`)) return;
    store.deleteCustomTheme(theme.id);
    toast('Thème supprimé');
    location.hash = '#/';
  };
}

async function viewReader(b, c, params) {
  b = Number(b);
  c = Number(c);
  const v = Number(params.get('v')) || 0;
  const to = Math.max(v, Number(params.get('to')) || v);
  const book = BOOKS[b - 1];
  if (!book) return viewNotFound();
  view.innerHTML = loadingHTML();
  try {
    await loadBible();
  } catch (e) {
    view.innerHTML = `<p class="empty">${esc(e.message)}</p>`;
    return;
  }
  const verses = getChapter(b, c);
  if (!verses) return viewNotFound();
  store.setLastRead(b, c);
  const n = chapterCount(b);
  const prev = c > 1 ? [b, c - 1] : b > 1 ? [b - 1, chapterCount(b - 1)] : null;
  const next = c < n ? [b, c + 1] : b < 66 ? [b + 1, 1] : null;
  const list = {
    id: `read:${b}:${c}`,
    title: formatRef(b, c),
    items: verses.map(verseToPassage),
    route: `#/lire/${b}/${c}`,
  };
  currentList = list;
  const active = isPlayingList(list) ? player.state.index : -1;
  view.innerHTML = `
    ${returnTo ? `<a class="back-link" href="${esc(returnTo.hash)}">${ICONS.back} Retour ${esc(backLabel(returnTo.hash))}</a>` : ''}
    <div class="page-top${returnTo ? ' has-back' : ''}"><h1>${esc(formatRef(b, c))}</h1></div>
    <section class="reader-head">
      <div class="reader-nav">
        <select id="rd-book" aria-label="Livre">${BOOKS.map((x) => `<option value="${x.id}"${x.id === b ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        <select id="rd-chap" aria-label="Chapitre">${Array.from({ length: n }, (_, i) => `<option${i + 1 === c ? ' selected' : ''}>${i + 1}</option>`).join('')}</select>
      </div>
      <button class="btn primary" id="rd-listen">${ICONS.play} Écouter le chapitre${v ? ` depuis le verset ${v}` : ''}</button>
    </section>
    ${audioNote(list)}
    <div class="chapter">${verses
      .map(
        (x, i) => `<p class="verse${v && x.v >= v && x.v <= to ? ' target' : ''}${i === active ? ' active' : ''}" data-idx="${i}" id="p-${i}">
          <button class="vnum" data-act="menu" aria-label="Écouter depuis le verset ${x.v}" title="Écouter depuis ce verset">${x.v}</button>
          <span>${esc(x.t)}</span></p>`,
      )
      .join('')}</div>
    <nav class="pager">
      ${prev ? `<a class="btn ghost" href="#/lire/${prev[0]}/${prev[1]}">← ${esc(formatRef(prev[0], prev[1]))}</a>` : '<span></span>'}
      ${next ? `<a class="btn ghost" href="#/lire/${next[0]}/${next[1]}">${esc(formatRef(next[0], next[1]))} →</a>` : ''}
    </nav>`;
  $('#rd-book').onchange = (e) => (location.hash = `#/lire/${e.target.value}/1`);
  $('#rd-chap').onchange = (e) => (location.hash = `#/lire/${b}/${e.target.value}`);
  $('#rd-listen').onclick = () => player.load(list, v ? v - 1 : 0, true);
  if (v) requestAnimationFrame(() => $(`#p-${v - 1}`)?.scrollIntoView({ block: 'center' }));
}

function backLabel(hash) {
  const m = hash.match(/^#\/theme\/([^/?]+)/);
  if (m) {
    const t = THEMES.find((x) => x.id === decodeURIComponent(m[1]));
    if (t) return `au thème « ${t.name} »`;
  }
  if (hash.startsWith('#/recherche')) return 'à la recherche';
  if (hash.startsWith('#/mes-versets')) return 'à mes versets';
  return "à l'accueil";
}

function viewMine(params) {
  const tab = params.get('tab') === 'notes' ? 'notes' : 'fav';
  const items = tab === 'notes' ? store.notes() : store.favorites();
  const list = { id: `mine:${tab}`, title: tab === 'notes' ? 'Mes méditations' : 'Mes versets', items, route: location.hash };
  currentList = list;
  view.innerHTML = `
    <div class="page-top"><h1>Mes versets</h1></div>
    <p class="page-sub">Les passages que vous gardez et vos notes de méditation restent sur cet appareil.</p>
    ${items.length ? `<div class="hh-actions"><button class="btn primary" id="mine-listen">${ICONS.play} Tout écouter</button>
      <button class="btn" id="mine-med">${ICONS.medit} Méditer un à un</button></div>${audioNote(list)}` : ''}
    <nav class="tabs" role="tablist">
      <a role="tab" href="#/mes-versets" aria-selected="${tab === 'fav'}">Gardés <span>${store.favorites().length}</span></a>
      <a role="tab" href="#/mes-versets?tab=notes" aria-selected="${tab === 'notes'}">Mes notes <span>${store.notes().length}</span></a>
    </nav>
    <div id="mine-list"></div>`;
  if (!items.length) {
    $('#mine-list').innerHTML = `<p class="empty">${
      tab === 'notes'
        ? 'Aucune note pour le moment. Touchez « Note » sous un passage pour écrire ce que Dieu vous dit.'
        : 'Aucun verset gardé. Touchez « Garder » sous un passage pour le retrouver ici.'
    }</p>`;
    return;
  }
  renderList($('#mine-list'), list);
  $('#mine-listen').onclick = () => player.load(list, 0, true);
  $('#mine-med').onclick = () => {
    player.load(list, 0, false);
    openMeditation();
  };
}

function viewNotFound() {
  view.innerHTML = `<p class="empty">Page introuvable. <a href="#/">Retour aux thèmes</a></p>`;
}

// ---- actions sur les passages (délégation) -----------------------------------------
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-ai-settings]')) return openAISettings();
  if (e.target.closest('[data-voice-install]')) {
    e.preventDefault();
    return voice.install().then((ok) => ok && toast('Voix installée : écoute écran éteint pour toute la Bible'));
  }
  const cr = e.target.closest('[data-credits]');
  if (cr) return openCredits(cr.dataset.credits);
  const tp = e.target.closest('[data-play-theme]');
  if (tp) {
    const t = THEMES.find((x) => x.id === tp.dataset.playTheme);
    if (t) player.load(themeList(t), 0, true);
  }
});

view.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const card = btn.closest('[data-idx]');
  if (!card) return;
  const idx = Number(card.dataset.idx);
  const p = currentList?.items[idx];
  if (!p) return;
  switch (btn.dataset.act) {
    case 'chapter':
      e.preventDefault();
      // ne pas changer de page si l'utilisateur sélectionne du texte pour le copier
      if (btn.matches('.text') && window.getSelection()?.toString()) return;
      openChapter(p, idx);
      break;
    case 'play':
      if (isPlayingList(currentList)) player.goto(idx), player.state.status !== 'playing' && player.play();
      else player.load(currentList, idx, true);
      break;
    case 'meditate':
      if (!isPlayingList(currentList)) player.load(currentList, idx, false);
      else player.goto(idx);
      openMeditation();
      break;
    case 'fav': {
      const on = store.toggleFavorite(p);
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on);
      btn.querySelector('span').textContent = on ? 'Gardé' : 'Garder';
      toast(on ? 'Ajouté à « Mes versets »' : 'Retiré de « Mes versets »');
      break;
    }
    case 'note': {
      const ed = $('.note-editor', card);
      ed.hidden = !ed.hidden;
      if (!ed.hidden) $('textarea', ed).focus();
      break;
    }
    case 'menu':
      if (isPlayingList(currentList)) player.goto(idx), player.state.status !== 'playing' && player.play();
      else player.load(currentList, idx, true);
      break;
  }
});

let noteTimer;
view.addEventListener('input', (e) => {
  if (!e.target.matches('.note-editor textarea')) return;
  const card = e.target.closest('[data-idx]');
  const p = currentList?.items[Number(card.dataset.idx)];
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => {
    store.setNote(p, e.target.value);
    $('[data-act="note"]', card).classList.toggle('on', Boolean(e.target.value.trim()));
  }, 400);
});

// ---- lecteur ----------------------------------------------------------------------
const pl = {
  root: $('#player'),
  thumb: $('#pl-thumb'),
  title: $('#pl-title'),
  ref: $('#pl-ref'),
  toggle: $('#pl-toggle'),
  bar: $('#pl-bar'),
};
$('#pl-next').onclick = () => player.next();
$('#pl-toggle').onclick = () => player.toggle();
$('#pl-close').onclick = () => {
  player.stop();
  closeMeditation();
};
$('#pl-open').onclick = () => openMeditation();
pl.thumb.onclick = () => openMeditation();

function statusText(s) {
  if (s.error) return s.error;
  if (s.status === 'waiting') return s.countdown > 0 ? `Silence pour méditer… ${s.countdown} s` : 'Passage suivant…';
  if (s.status === 'paused') return s.ended ? 'Terminé' : 'En pause';
  if (s.status === 'playing' && s.preparing) return 'Préparation de la voix…';
  if (s.status === 'playing') return s.background ? 'Lecture · écran éteint possible' : 'Lecture (gardez l’écran allumé)';
  return 'Prêt';
}

let lastIndex = -1;
let lastList = null;
player.onChange((s) => {
  const cur = player.current;
  document.body.classList.toggle('has-player', Boolean(s.playlist));
  pl.root.hidden = !s.playlist;
  if (!s.playlist) {
    markActive(-1);
    return;
  }
  const playing = s.status === 'playing' || s.status === 'waiting';
  pl.title.textContent = `${s.playlist.title} · ${s.index + 1}/${s.playlist.items.length}`;
  pl.ref.textContent = `${formatRef(cur.b, cur.c, cur.f, cur.t)} — ${statusText(s)}`;
  for (const t of [pl.toggle, $('#med-toggle')]) {
    t.classList.toggle('playing', playing);
    t.setAttribute('aria-label', playing ? 'Pause' : 'Lecture');
  }
  pl.bar.style.width = `${((s.index + 1) / s.playlist.items.length) * 100}%`;
  const img = themeImg(imageFor(s.playlist, cur), true);
  if (pl.thumb.getAttribute('src') !== img) pl.thumb.src = img;
  if (s.index !== lastIndex || s.playlist !== lastList) {
    lastIndex = s.index;
    lastList = s.playlist;
    markActive(isPlayingList(currentList) ? s.index : -1, playing);
    renderMeditation();
  }
  $('#med-status').textContent = statusText(s);
  updateTiles();
});

function markActive(idx, scroll) {
  view.querySelectorAll('.active[data-idx]').forEach((el) => el.classList.remove('active'));
  if (idx < 0) return;
  currentList?.ensureVisible?.(idx);
  const el = $(`#p-${idx}`);
  if (!el) return;
  el.classList.add('active');
  if (scroll && $('#meditation').hidden) {
    const r = el.getBoundingClientRect();
    if (r.top < 70 || r.bottom > innerHeight - 180) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

// ---- lecteur plein écran / méditation ------------------------------------------------
const med = $('#meditation');
let progressTimer = null;
function openMeditation() {
  if (!player.state.playlist) return;
  med.hidden = false;
  document.body.classList.add('no-scroll');
  renderMeditation();
  clearInterval(progressTimer);
  progressTimer = setInterval(updateProgress, 250);
}
function closeMeditation() {
  med.hidden = true;
  $('#med-sheet').hidden = true;
  document.body.classList.remove('no-scroll');
  clearInterval(progressTimer);
}
function renderMeditation() {
  if (med.hidden) return;
  const p = player.current;
  if (!p) return closeMeditation();
  const s = player.state;
  const img = themeImg(imageFor(s.playlist, p));
  if ($('#med-bg').getAttribute('src') !== img) {
    $('#med-bg').src = img;
    $('#med-bg').style.objectPosition = FOCUS[imageFor(s.playlist, p)] || '';
  }
  $('#med-title').textContent = `${s.playlist.title} · ${s.index + 1}/${s.playlist.items.length}`;
  $('#med-ref').textContent = formatRef(p.b, p.c, p.f, p.t);
  $('#med-chapter').textContent = `Lire tout le chapitre ${p.c}`;
  $('#med-text').innerHTML = passageText(p);
  $('#med-text').scrollTop = 0;
  $('#med-note').value = store.getNote(p);
  $('#med-fav').classList.toggle('on', store.isFavorite(p));
  $('#med-status').textContent = statusText(s);
  updateTiles();
  updateProgress();
}
function updateProgress() {
  const pr = textProgress();
  const s = player.state;
  if (pr && player.state.status !== 'idle') {
    $('#med-bar').style.width = `${Math.min(100, (pr.cur / pr.dur) * 100)}%`;
    $('#med-cur').textContent = fmtTime(pr.cur);
    $('#med-dur').textContent = fmtTime(pr.dur);
  } else if (s.playlist) {
    $('#med-bar').style.width = `${((s.index + 1) / s.playlist.items.length) * 100}%`;
    $('#med-cur').textContent = `${s.index + 1}`;
    $('#med-dur').textContent = `${s.playlist.items.length}`;
  }
}
function updateTiles() {
  const st = store.settings;
  $('#med-rate-v').textContent = `${st.rate.toFixed(2).replace(/0$/, '').replace('.', ',')}×`;
  $('#med-gap-v').textContent = st.gap ? `${st.gap} s` : 'Aucun';
  const p = player.current;
  $('#med-note-v').textContent = p && store.getNote(p) ? 'Écrite' : 'Écrire…';
  $('#med-sleep-v').textContent = st.sleep ? `${st.sleep}′` : '';
  $('#med-sleep').classList.toggle('on', Boolean(st.sleep));
}
const cycle = (list, v) => list[(list.indexOf(v) + 1) % list.length] ?? list[0];
$('#med-rate').onclick = () => {
  store.setSetting('rate', cycle([0.8, 0.9, 1, 1.1, 1.25], store.settings.rate));
  updateTiles();
  toast(`Vitesse ${store.settings.rate}× (au prochain passage)`);
};
$('#med-gap').onclick = () => {
  store.setSetting('gap', cycle([0, 2, 4, 8, 15, 30, 60], store.settings.gap));
  updateTiles();
  toast(store.settings.gap ? `Silence de ${store.settings.gap} s entre les passages` : 'Sans silence entre les passages');
};
$('#med-sleep').onclick = () => {
  store.setSetting('sleep', cycle([0, 10, 20, 30, 60], store.settings.sleep));
  player.resetSleep();
  updateTiles();
  toast(store.settings.sleep ? `Arrêt automatique dans ${store.settings.sleep} min` : 'Arrêt automatique désactivé');
};
$('#med-note-btn').onclick = () => {
  $('#med-sheet').hidden = false;
  $('#med-note').focus();
};
$('#med-sheet-close').onclick = () => {
  $('#med-sheet').hidden = true;
  updateTiles();
};
$('#med-close').onclick = closeMeditation;
$('#med-settings').onclick = () => openSettings();
$('#med-stop').onclick = () => {
  player.stop();
  closeMeditation();
};
$('#med-chapter').onclick = () => {
  const p = player.current;
  if (!p) return;
  const idx = isPlayingList(currentList) ? player.state.index : null;
  closeMeditation();
  openChapter(p, idx);
};
$('#med-prev').onclick = () => player.prev();
$('#med-next').onclick = () => player.next();
$('#med-toggle').onclick = () => player.toggle();
$('#med-fav').onclick = () => {
  const on = store.toggleFavorite(player.current);
  $('#med-fav').classList.toggle('on', on);
  toast(on ? 'Ajouté à « Mes versets »' : 'Retiré de « Mes versets »');
};
let medTimer;
$('#med-note').addEventListener('input', (e) => {
  const p = player.current;
  clearTimeout(medTimer);
  medTimer = setTimeout(() => store.setNote(p, e.target.value), 400);
});
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea, select')) return;
  if (e.key === 'Escape' && !med.hidden) closeMeditation();
  if (!player.state.playlist) return;
  if (e.key === ' ') (e.preventDefault(), player.toggle());
  if (e.key === 'ArrowRight' && !med.hidden) player.next();
  if (e.key === 'ArrowLeft' && !med.hidden) player.prev();
});

// ---- crédits des images ------------------------------------------------------------
function openCredits(themeId) {
  const ids = themeId ? [themeId] : THEMES.map((t) => t.id);
  $('#credits-list').innerHTML = ids
    .map((id) => {
      const c = CREDITS[id];
      const t = THEMES.find((x) => x.id === id);
      if (!c || !t) return '';
      return `<li><strong>${esc(t.name)}</strong> : « ${esc(c.title)} », ${esc(c.author || 'auteur inconnu')}, ${esc(c.license)} —
        <a href="${esc(c.source)}" target="_blank" rel="noopener">source</a></li>`;
    })
    .join('');
  $('#credits').showModal();
}
$('#credits').addEventListener('click', (e) => e.target === $('#credits') && $('#credits').close());

// ---- réglages ------------------------------------------------------------------
const dlg = $('#settings');
function fillVoices() {
  const sel = $('#set-voice');
  const voices = frenchVoices();
  sel.innerHTML = voices.length
    ? voices.map((v) => `<option value="${esc(v.voiceURI)}">${esc(v.name)} (${esc(v.lang)})</option>`).join('')
    : '<option value="">Voix par défaut</option>';
  sel.value = store.settings.voice || voices[0]?.voiceURI || '';
  $('#voice-hint').textContent = voice.ready
    ? 'La voix intégrée lit toute la Bible (écoute écran éteint). La voix de l’appareil ne sert qu’en secours.'
    : 'Les versets clés des thèmes sont lus par la voix enregistrée de l’application (écoute écran éteint possible). ' +
    (!ttsSupported
      ? 'Ailleurs, ce navigateur ne propose pas de lecture à voix haute.'
      : voices.length
        ? 'Ailleurs (chapitres, recherche), c’est la voix choisie ici qui lit : les voix « naturelles » ou « Google » sont les plus agréables.'
        : 'Ailleurs, aucune voix française n’est installée sur cet appareil (réglages → synthèse vocale).');
}
function renderVoiceSettings() {
  const box = $('#set-builtin');
  if (!box) return;
  box.hidden = voice.status === 'unsupported';
  const st = {
    ready: 'Installée : chapitres, recherche et résultats de l’IA s’écoutent aussi écran éteint, même hors connexion.',
    downloading: `Téléchargement… ${Math.floor(voice.progress * 100)} %`,
    error: voice.error,
    absent: `Pour écouter toute la Bible écran éteint. Téléchargement unique d’environ ${VOICE_MB} Mo (de préférence en Wi-Fi).`,
  }[voice.status] || '';
  $('#builtin-status').textContent = st;
  const btn = $('#builtin-btn');
  btn.hidden = voice.status === 'downloading';
  btn.textContent = voice.ready ? 'Supprimer la voix' : 'Télécharger la voix';
}
$('#builtin-btn').onclick = () => {
  if (voice.ready) {
    voice.remove();
    toast('Voix intégrée supprimée');
  } else voice.install().then((ok) => ok && toast('Voix installée : écoute écran éteint pour toute la Bible'));
};
function openSettings() {
  const s = store.settings;
  fillVoices();
  renderVoiceSettings();
  $('#set-rate').value = s.rate;
  $('#rate-out').textContent = `${s.rate.toFixed(2)}×`;
  $('#set-gap').value = String(s.gap);
  $('#set-repeat').value = String(s.repeat);
  $('#set-sleep').value = String(s.sleep);
  $('#set-ref').checked = s.readRef;
  $('#set-loop').checked = s.loop;
  $('#set-font').value = s.fontSize;
  dlg.showModal();
}
$('#set-voice').onchange = (e) => store.setSetting('voice', e.target.value);
$('#set-rate').oninput = (e) => {
  store.setSetting('rate', Number(e.target.value));
  $('#rate-out').textContent = `${Number(e.target.value).toFixed(2)}×`;
};
$('#set-gap').onchange = (e) => store.setSetting('gap', Number(e.target.value));
$('#set-repeat').onchange = (e) => store.setSetting('repeat', Number(e.target.value));
$('#set-sleep').onchange = (e) => {
  store.setSetting('sleep', Number(e.target.value));
  player.resetSleep();
};
$('#set-ref').onchange = (e) => store.setSetting('readRef', e.target.checked);
$('#set-loop').onchange = (e) => store.setSetting('loop', e.target.checked);
$('#set-font').oninput = (e) => {
  store.setSetting('fontSize', Number(e.target.value));
  applyFont();
};
dlg.addEventListener('click', (e) => e.target === dlg && dlg.close());
const applyFont = () => document.documentElement.style.setProperty('--fs', store.settings.fontSize);

// ---- réglages de la recherche intelligente --------------------------------------------
const aiDlg = $('#ai-settings');
let aiDraft = null;
function renderAISettings() {
  const p = PROVIDERS[aiDraft.provider];
  aiDlg.querySelectorAll('[name=ai-provider]').forEach((r) => (r.checked = r.value === aiDraft.provider));
  $('#ai-key').value = aiDraft.keys[aiDraft.provider] || '';
  $('#ai-key-help').innerHTML = `${esc(p.keyHelp)} <a href="${p.keyUrl}" target="_blank" rel="noopener">Obtenir une clé</a>`;
  const sel = $('#ai-model');
  const current = aiDraft.models[aiDraft.provider] || p.defaultModel;
  const options = aiDraft.lists?.[aiDraft.provider] || [current];
  if (!options.includes(current)) options.unshift(current);
  sel.innerHTML = options.map((m) => `<option${m === current ? ' selected' : ''}>${esc(m)}</option>`).join('');
  $('#ai-privacy').textContent =
    aiDraft.provider === 'gemini'
      ? 'Offre gratuite de Google : limites quotidiennes, et selon les conditions de Google les échanges de l’offre gratuite peuvent servir à améliorer ses produits. N’y écrivez pas d’informations personnelles.'
      : 'Grok est payant : chaque recherche consomme quelques centièmes de centime de vos crédits xAI.';
}
function openAISettings() {
  aiDraft = { ...aiConfig.get(), lists: {} };
  aiDraft.keys = { ...aiDraft.keys };
  aiDraft.models = { ...aiDraft.models };
  $('#ai-status').textContent = '';
  renderAISettings();
  aiDlg.showModal();
}
aiDlg.querySelectorAll('[name=ai-provider]').forEach((r) =>
  r.addEventListener('change', () => {
    aiDraft.keys[aiDraft.provider] = $('#ai-key').value.trim();
    aiDraft.provider = r.value;
    $('#ai-status').textContent = '';
    renderAISettings();
  }),
);
$('#ai-model').onchange = (e) => (aiDraft.models[aiDraft.provider] = e.target.value);
$('#ai-test').onclick = async () => {
  const key = $('#ai-key').value.trim();
  if (!key) return ($('#ai-status').textContent = 'Collez d’abord votre clé.');
  $('#ai-status').textContent = 'Vérification…';
  try {
    const models = await listModels(aiDraft.provider, key);
    aiDraft.keys[aiDraft.provider] = key;
    aiDraft.lists[aiDraft.provider] = models.length ? models : [PROVIDERS[aiDraft.provider].defaultModel];
    const wanted = aiDraft.models[aiDraft.provider] || PROVIDERS[aiDraft.provider].defaultModel;
    aiDraft.models[aiDraft.provider] = models.includes(wanted) ? wanted : aiDraft.lists[aiDraft.provider][0];
    renderAISettings();
    $('#ai-status').textContent = `Clé valide : ${models.length} modèle${models.length > 1 ? 's' : ''} disponible${models.length > 1 ? 's' : ''}.`;
  } catch (e) {
    $('#ai-status').textContent = e.message;
  }
};
$('#ai-save').onclick = (e) => {
  e.preventDefault();
  aiDraft.keys[aiDraft.provider] = $('#ai-key').value.trim();
  aiDraft.models[aiDraft.provider] = $('#ai-model').value;
  const { lists, ...cfg } = aiDraft;
  aiConfig.set(cfg);
  aiDlg.close();
  toast(cfg.keys[cfg.provider] ? 'Recherche intelligente prête' : 'Réglages enregistrés');
  if (location.hash.includes('mode=ia')) route();
};
$('#ai-forget').onclick = (e) => {
  e.preventDefault();
  delete aiDraft.keys[aiDraft.provider];
  $('#ai-key').value = '';
  $('#ai-status').textContent = 'Clé effacée (pensez à enregistrer).';
};
aiDlg.addEventListener('click', (e) => e.target === aiDlg && aiDlg.close());

// ---- routeur -------------------------------------------------------------------
async function route() {
  cleanup.forEach((fn) => fn());
  cleanup = [];
  const [path, query] = location.hash.replace(/^#/, '').split('?');
  const params = new URLSearchParams(query || '');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const section = parts[0] || '';
  const lr = store.lastRead;
  $('[data-nav="read"]').href = `#/lire/${lr.b}/${lr.c}`;
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const map = { '': 'home', theme: 'home', recherche: 'search', lire: 'read', 'mes-versets': 'mine' };
    a.classList.toggle('on', a.dataset.nav === map[section]);
  });
  currentList = null;
  window.scrollTo(0, 0);
  if (section === '') viewHome();
  else if (section === 'theme') await viewTheme(parts[1], parts[2], params);
  else if (section === 'recherche') await viewSearch(params);
  else if (section === 'lire') await viewReader(parts[1], parts[2] || 1, params);
  else if (section === 'mes-versets') viewMine(params);
  else viewNotFound();
  if (isPlayingList(currentList)) markActive(player.state.index, false);

  // Retour depuis un chapitre : on retrouve le passage d'où l'on était parti.
  if (returnTo && section !== 'lire') {
    const back = returnTo;
    returnTo = null;
    if (back.hash === location.hash && back.idx != null && currentList) {
      currentList.ensureVisible?.(back.idx);
      const el = $(`#p-${back.idx}`);
      if (el) {
        el.scrollIntoView({ block: 'center' });
        el.classList.add('flash');
        setTimeout(() => el.classList.remove('flash'), 1600);
      }
    }
  }
}

async function start() {
  applyFont();
  try {
    [THEMES, CREDITS] = await Promise.all([
      loadThemes(),
      fetch('data/images.json')
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({})),
      fetch('data/audio.json')
        .then((r) => (r.ok ? r.json() : null))
        .then(setAudioManifest)
        .catch(() => {}),
    ]);
  } catch (e) {
    view.innerHTML = `<p class="empty">${esc(e.message)}</p>`;
    return;
  }
  for (const t of THEMES) for (const p of t.passages) if (!PASSAGE_THEME.has(passageKey(p))) PASSAGE_THEME.set(passageKey(p), t.id);
  window.addEventListener('hashchange', route);
  route();
  // précharge la Bible en arrière-plan pour la recherche et « Toute la Bible »
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
  idle(() => !isBibleLoaded() && loadBible().catch(() => {}));
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

start();
