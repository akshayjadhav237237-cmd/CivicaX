/* global WeakRef */
/**
 * Whole-page Hindi.
 *
 * Most of the app's text is written directly in components, not through t(). Rather than wrap
 * thousands of strings, this layer watches the page and swaps every English phrase it knows for
 * its Hindi version: text, placeholders, tooltips, labels, toasts, map pop-ups and the tab title.
 * Switching back to English restores the original text exactly.
 *
 * The phrase list (hi-phrases.json) is generated from the source by scripts/i18n-extract.cjs, so
 * `npm run i18n:check` lists any new English text that still needs a Hindi line.
 *
 * Phrases with numbers or names inside ("{0} people waiting") are stored as patterns; the parts
 * that fill a pattern are translated too when they are known phrases ("Active" → "सक्रिय").
 * Text people type themselves (reports, names) is left as written.
 */
import phrases from './hi-phrases.json';
import terms from './hi-terms.json';

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'CODE', 'PRE', 'svg:style']);

const exact = new Map();
const patterns = [];
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const norm = (s) => s.replace(/\s+/g, ' ').trim();

// "WATCH: rain is heavy…" is sometimes shown with the label in its own bold span, so each
// labelled phrase is also learned without its label.
const entries = [];
for (const [en, hi] of Object.entries(phrases)) {
  if (!hi) continue;
  entries.push([en, hi]);
  const lab = en.match(/^[A-Z][A-Z ]+:\s+(.+)$/s);
  const hiLab = hi.match(/^[^:]{1,30}:\s+(.+)$/s);
  if (lab && hiLab) entries.push([lab[1], hiLab[1]]);
}
for (const [en, hi] of entries) {
  if (/\{\d\}/.test(en)) {
    const slots = [];
    const source = escapeRe(norm(en)).replace(/\\\{(\d)\\\}/g, (_, n) => { slots.push(Number(n)); return '(.*?)'; });
    patterns.push({ re: new RegExp(`^${source}$`), slots, hi, weight: en.replace(/\{\d\}/g, '').length, bare: !/[A-Za-z]{2}/.test(en.replace(/\{\d\}/g, '')) });
  } else {
    exact.set(norm(en), hi);
  }
}
// Try the most specific patterns first
patterns.sort((a, b) => b.weight - a.weight);

// Lower-case index, so "OTHER", "Other" and "other" all find the same line. hi-terms.json holds
// words that come from the database rather than the source (statuses, categories, roles).
const lower = new Map();
for (const [en, hi] of exact) lower.set(en.toLowerCase(), hi);
for (const [en, hi] of Object.entries(terms)) if (!lower.has(en)) lower.set(en, hi);

const MONTHS = { jan: 'जनवरी', feb: 'फ़रवरी', mar: 'मार्च', apr: 'अप्रैल', may: 'मई', jun: 'जून', jul: 'जुलाई', aug: 'अगस्त', sep: 'सितंबर', oct: 'अक्टूबर', nov: 'नवंबर', dec: 'दिसंबर' };
const DAYS = { sun: 'रविवार', mon: 'सोमवार', tue: 'मंगलवार', wed: 'बुधवार', thu: 'गुरुवार', fri: 'शुक्रवार', sat: 'शनिवार' };
const DATE_WORD = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/gi;
/** "Friday, 18 December" → "शुक्रवार, 18 दिसंबर"; only for text made of dates, times and numbers. */
function dateToHindi(text) {
  const rest = text.replace(DATE_WORD, '').replace(/\b(am|pm|IST|UTC)\b/gi, '');
  if (/[A-Za-z]/.test(rest) || rest === text) return null;
  return text.replace(DATE_WORD, (w) => { const k = w.slice(0, 3).toLowerCase(); return MONTHS[k] || DAYS[k] || w; });
}

function lookup(key, depth) {
  let out = exact.get(key) ?? lower.get(key.toLowerCase()) ?? null;
  if (out != null) return out;
  // "Label:" or "Label…" when only "Label" is known
  const tail = key.match(/^(.*?[A-Za-z)])(\s*[:：…]+|\s*\.{3}|\s*\(\s*)$/);
  if (tail) { const base = exact.get(tail[1]) ?? lower.get(tail[1].toLowerCase()); if (base) return base + tail[2]; }
  if (depth > 5) return null;
  const date = dateToHindi(key);
  if (date) return date;
  // Several sentences, or "2. AREA AFFECTED: …", are split before any pattern can swallow them whole
  const many = sentences(key, depth);
  if (many) return many;
  const labelled = key.match(/^(\d+\.\s+)?([A-Z][A-Z &/]{2,}):\s+(.+)$/);
  if (labelled) {
    const label = lookup(labelled[2], depth + 1);
    const rest = lookup(labelled[3], depth + 1);
    if (label && rest) return `${labelled[1] || ''}${label}: ${rest}`;
  }
  // "first aid, driving" → each item on its own
  if (key.includes(', ') && !/[.!?]$/.test(key)) {
    const parts = key.split(', ').map((x) => lookup(x, depth + 1));
    if (parts.every(Boolean)) return parts.join(', ');
  }
  for (const p of patterns) {
    const m = key.match(p.re);
    if (!m) continue;
    let missing = false;
    const out = p.hi.replace(/\{(\d)\}/g, (_, n) => {
      const part = norm(m[p.slots.indexOf(Number(n)) + 1] ?? '');
      if (!/[A-Za-z]/.test(part)) return part;
      const hi = lookup(part, depth + 1);
      if (!hi) missing = true;
      return hi || part;
    });
    // "{0} · {1}" says nothing by itself; use it only when its parts are known
    if (missing && p.bare) continue;
    return out;
  }
  return unitsToHindi(key);
}

const UNITS = { 'mm/hr': 'मिमी/घं', 'mm/h': 'मिमी/घं', 'km/h': 'किमी/घं', mm: 'मिमी', km: 'किमी', min: 'मिनट', hrs: 'घंटे', hr: 'घंटा', h: 'घं', m: 'मी', people: 'लोग', ppl: 'लोग', pts: 'अंक' };
const UNIT_RE = /(?<![A-Za-z])(mm\/hr|mm\/h|km\/h|mm|km|min|hrs|hr|h|m|people|ppl|pts)(?![A-Za-z])/g;
/** "0.0 mm/hr" → "0.0 मिमी/घं"; only for text made of numbers and units. */
function unitsToHindi(text) {
  if (!/\d/.test(text) || /[A-Za-z]/.test(text.replace(UNIT_RE, '').replace(/m³\/s|m\/s/g, ''))) return null;
  const out = text.replace(UNIT_RE, (u) => UNITS[u]);
  return out === text ? null : out;
}

/** Several sentences in one text node, each translated; null unless every one is known. */
function sentences(text, depth) {
  const parts = text.split(/(?<=[.!?।])\s+(?=[A-Z0-9])/);
  if (parts.length < 2) return null;
  const hi = parts.map((x) => lookup(x, depth + 1));
  return hi.every(Boolean) ? hi.join(' ') : null;
}

const cache = new Map();
/** Hindi for one phrase, or null when it is not a known phrase. */
export function toHindi(text) {
  const key = norm(text);
  if (!key || !/[A-Za-z]/.test(key)) return null;
  if (cache.has(key)) return cache.get(key);
  const out = lookup(key, 0);
  if (cache.size > 5000) cache.clear();
  cache.set(key, out);
  return out;
}

// Multi-line text (a briefing, a report) goes line by line, so the line breaks survive.
function swapLines(original) {
  let changed = false;
  const out = original.split('\n').map((line) => {
    const hi = line.trim() ? toHindi(line) : null;
    if (hi == null) return line;
    changed = true;
    return line.match(/^\s*/)[0] + hi;
  });
  return changed ? out.join('\n') : null;
}

// Keep the leading/trailing spaces of a text node; only the words change
function swap(original) {
  if (original.trim().includes('\n')) {
    // A numbered list stored as one phrase keeps its line breaks
    const whole = toHindi(original);
    if (whole) return whole.replace(/\s(?=\d+\.\s)/g, '\n');
    return swapLines(original);
  }
  const hi = toHindi(original);
  if (hi == null) return null;
  const lead = original.match(/^\s*/)[0];
  const tail = original.match(/\s*$/)[0];
  return lead + hi + tail;
}

const textOriginal = new WeakMap();   // Text node → English it had before we changed it
const textShown = new WeakMap();      // Text node → Hindi we put there
const attrOriginal = new WeakMap();   // Element → { attr: English }
const touchedText = new Set();
const touchedEls = new Set();
let active = false;
let observer = null;
let titleOriginal = null;

function skip(node) {
  for (let el = node.nodeType === 1 ? node : node.parentElement; el; el = el.parentElement) {
    if (SKIP_TAGS.has(el.tagName) || el.isContentEditable || el.hasAttribute?.('data-no-translate')) return true;
  }
  return false;
}

function translateTextNode(node) {
  const current = node.data;
  if (textShown.get(node) === current) return;          // already ours
  const next = swap(current);
  if (next == null) { textOriginal.delete(node); textShown.delete(node); return; }
  textOriginal.set(node, current);
  textShown.set(node, next);
  touchedText.add(new WeakRef(node));
  node.data = next;
}

function translateAttrs(el) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const saved = attrOriginal.get(el) || {};
    if (saved[`${a}:shown`] === v) continue;
    const next = toHindi(v);
    if (next == null) continue;
    saved[a] = v; saved[`${a}:shown`] = next;
    attrOriginal.set(el, saved);
    touchedEls.add(new WeakRef(el));
    el.setAttribute(a, next);
  }
}

function translateTree(root) {
  if (!root || skip(root)) return;
  if (root.nodeType === 3) { translateTextNode(root); return; }
  if (root.nodeType !== 1) return;
  translateAttrs(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (n) => (n.nodeType === 1 && (SKIP_TAGS.has(n.tagName) || n.isContentEditable || n.hasAttribute('data-no-translate'))
      ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === 3) translateTextNode(n); else translateAttrs(n);
  }
}

function translateTitle() {
  const hi = toHindi(document.title);
  if (hi != null && document.title !== hi) { titleOriginal = document.title; document.title = hi; }
}

function onMutations(list) {
  for (const m of list) {
    if (m.type === 'characterData') translateTextNode(m.target);
    else if (m.type === 'attributes') translateAttrs(m.target);
    else m.addedNodes.forEach((n) => translateTree(n));
  }
  translateTitle();
}

function start() {
  if (active || typeof document === 'undefined') return;
  active = true;
  translateTree(document.body);
  translateTitle();
  observer = new MutationObserver(onMutations);
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  observer.observe(document.head.querySelector('title') || document.head, { subtree: true, childList: true, characterData: true });
}

function stop() {
  if (!active) return;
  active = false;
  observer?.disconnect();
  observer = null;
  for (const ref of touchedText) {
    const node = ref.deref();
    if (node && textShown.get(node) === node.data) node.data = textOriginal.get(node);
    if (node) { textShown.delete(node); textOriginal.delete(node); }
  }
  for (const ref of touchedEls) {
    const el = ref.deref();
    const saved = el && attrOriginal.get(el);
    if (!saved) continue;
    for (const a of ATTRS) if (saved[a] != null && el.getAttribute(a) === saved[`${a}:shown`]) el.setAttribute(a, saved[a]);
    attrOriginal.delete(el);
  }
  touchedText.clear();
  touchedEls.clear();
  if (titleOriginal && document.title === toHindi(titleOriginal)) document.title = titleOriginal;
  titleOriginal = null;
}

/** Show the whole page in Hindi ('hi') or in English ('en'). */
export function setPageLanguage(lang) {
  if (lang === 'hi') start(); else stop();
}
