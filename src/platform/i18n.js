// Languages of the interface: English and Slovak. The interface is written in English;
// t('English text', { name }) gives the text in the chosen language, with {name} filled in.
// A Slovak text may be a function of the parameters (plurals: 1 úroveň, 2 úrovne, 5 úrovní).
//
// Worlds, levels and proof systems are data. Their own fields (title, description, name)
// are the English text; the Slovak one is kept next to it:
//   { "title": "Identity", "i18n": { "sk": { "title": "Identita" } } }
// loc(obj, 'title') picks the text of the chosen language and falls back to the other one.
import { SK } from './i18n-sk.js';

export const LANG_KEY = 'op2.lang';
/** [code, name in that language, short name] */
export const LANGS = [['en', 'English', 'EN'], ['sk', 'Slovenčina', 'SK']];
export const BASE_LANG = 'en';
export const OTHER_LANGS = LANGS.map(([c]) => c).filter(c => c !== BASE_LANG);

const DICTS = { sk: SK };

// English texts that depend on a number.
const EN = {
  '{n} levels': p => `${p.n} level${p.n === 1 ? '' : 's'}`,
  '{done} / {n} levels': p => `${p.done} / ${p.n} level${p.n === 1 ? '' : 's'}`,
  '{n} mistakes': p => `${p.n} mistake${p.n === 1 ? '' : 's'}`,
  '{n} places still to prove': p => `${p.n} place${p.n === 1 ? '' : 's'} still to prove`,
  'Imported {n} solved levels': p => `Imported ${p.n} solved level${p.n === 1 ? '' : 's'}`,
  'Imported {n} worlds': p => `Imported ${p.n} world${p.n === 1 ? '' : 's'}`,
  'Added {n} built-in worlds': p => `Added ${p.n} built-in world${p.n === 1 ? '' : 's'}`,
  'Added {n} texts': p => `Added ${p.n} text${p.n === 1 ? '' : 's'}`,
  '{n} rules': p => `${p.n} rule${p.n === 1 ? '' : 's'}`,
};

const isLang = l => LANGS.some(([c]) => c === l);

function saved() {
  try {
    const l = globalThis.localStorage?.getItem(LANG_KEY);
    return isLang(l) ? l : null;
  } catch {
    return null;
  }
}

function detect() {
  const nav = globalThis.navigator?.languages || [globalThis.navigator?.language];
  return (nav || []).some(l => /^(sk|cs)\b/i.test(l || '')) ? 'sk' : BASE_LANG;
}

// Without a browser (tests, tools) the interface is English.
let current = globalThis.document ? (saved() || detect()) : BASE_LANG;

export const lang = () => current;

export function setLang(l) {
  if (!isLang(l)) return;
  current = l;
  try { globalThis.localStorage?.setItem(LANG_KEY, l); } catch { /* storage may be blocked */ }
  if (globalThis.document) document.documentElement.lang = l;
}

/** Reads the choice again, e.g. after another tab changed it. */
export function applyLang() {
  current = saved() || current;
  if (globalThis.document) document.documentElement.lang = current;
}

const fill = (s, p) => s.replace(/\{(\w+)\}/g, (m, k) => (p[k] != null ? String(p[k]) : m));

/** The interface text in the chosen language. */
export function t(key, params = {}, l = current) {
  const v = DICTS[l]?.[key] ?? EN[key] ?? key;
  return fill(typeof v === 'function' ? v(params) : v, params);
}

/** Slovak plural: 1, 2-4, 0 and 5+. */
export const plural = (n, one, few, many) => (n === 1 ? one : n >= 2 && n <= 4 ? few : many);

/** The text of a field of a world, level or system in the chosen language. */
export function loc(obj, field, l = current) {
  if (!obj) return '';
  const own = l === BASE_LANG ? obj[field] : obj.i18n?.[l]?.[field];
  if (own) return own;
  if (l !== BASE_LANG && obj[field]) return obj[field];
  for (const c of OTHER_LANGS) if (obj.i18n?.[c]?.[field]) return obj.i18n[c][field];
  return '';
}

/** Sets a field of a world or level in one language; an empty text removes it. */
export function setLoc(obj, field, l, text) {
  const value = String(text ?? '').trim();
  if (l === BASE_LANG) { obj[field] = value; return obj; }
  obj.i18n = { ...(obj.i18n || {}) };
  obj.i18n[l] = { ...(obj.i18n[l] || {}) };
  if (value) obj.i18n[l][field] = value;
  else delete obj.i18n[l][field];
  if (!Object.keys(obj.i18n[l]).length) delete obj.i18n[l];
  if (!Object.keys(obj.i18n).length) delete obj.i18n;
  return obj;
}

/** Does the object have this field in this language (not only through the fallback)? */
export const hasLoc = (obj, field, l) => !!(l === BASE_LANG ? obj?.[field] : obj?.i18n?.[l]?.[field]);

/** The name of a rule group, and the note of a rule, in the chosen language. */
export function groupName(system, group, l = current) {
  if (l === BASE_LANG) return group;
  return system?.source?.i18n?.[l]?.groups?.[group] || t(group, {}, l);
}
export function ruleNote(system, rule, l = current) {
  if (!rule.note || l === BASE_LANG) return rule.note;
  return system?.source?.i18n?.[l]?.notes?.[rule.name] || t(rule.note, {}, l);
}
