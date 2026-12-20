// All user data lives in this browser's localStorage, as in Rocq Game:
// progress (solved levels with their solutions) and the lecturer's edited worlds.
import { DEFAULT_SETTINGS } from './content.js';
import { defaultWorlds } from './registry.js';
import { t, loc } from './i18n.js';

const KEYS = { progress: 'op2.progress', content: 'op2.content', showAll: 'op2.showAll' };
export const APP = 'OnlineProver 2.0';

function read(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
const clone = o => JSON.parse(JSON.stringify(o));

// ---------- content (worlds and levels) ----------

export function getContent() {
  return read(KEYS.content, null) || defaultWorlds();
}
export function saveContent(content) {
  write(KEYS.content, content);
}
export function resetContent() {
  localStorage.removeItem(KEYS.content);
}
export const isContentCustomized = () => read(KEYS.content, null) !== null;

/** Built-in worlds whose id is not in the saved content. */
export function missingBuiltIns(content = getContent()) {
  const have = new Set(content.worlds.map(w => w.id));
  return defaultWorlds().worlds.filter(w => !have.has(w.id));
}
export function addMissingBuiltIns() {
  const content = getContent();
  const missing = missingBuiltIns(content);
  content.worlds.push(...clone(missing));
  saveContent(content);
  return missing.length;
}

/**
 * Texts in other languages (i18n) that the built-in worlds and levels have and the saved
 * ones lack: content edited before the Slovak texts were added. Only missing texts count.
 */
function builtInTranslations(content) {
  const builtIn = new Map();
  defaultWorlds().worlds.forEach(w => {
    builtIn.set(`w:${w.id}`, w.i18n);
    w.levels.forEach(l => builtIn.set(`l:${l.id}`, l.i18n));
  });
  const todo = [];
  const want = (obj, key) => {
    for (const [code, fields] of Object.entries(builtIn.get(key) || {})) {
      for (const [field, text] of Object.entries(fields)) if (!obj.i18n?.[code]?.[field]) todo.push({ obj, code, field, text });
    }
  };
  content.worlds.forEach(w => { want(w, `w:${w.id}`); w.levels.forEach(l => want(l, `l:${l.id}`)); });
  return todo;
}
export const missingBuiltInTranslations = (content = getContent()) => builtInTranslations(content).length;
export function addBuiltInTranslations() {
  const content = getContent();
  const todo = builtInTranslations(content);
  todo.forEach(({ obj, code, field, text }) => {
    obj.i18n = obj.i18n || {};
    obj.i18n[code] = obj.i18n[code] || {};
    obj.i18n[code][field] = text;
  });
  saveContent(content);
  return todo.length;
}

/** The system and category of a world; older worlds without them get them from their levels. */
export function worldGroup(world) {
  const settings = world.levels.map(l => normalizeSettings(l.settings));
  const counts = {};
  settings.forEach(st => { counts[st.system] = (counts[st.system] || 0) + 1; });
  const system = world.system || Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || 'nd';
  const category = world.category || (settings.some(st => st.theories.robinson || st.theories.order) ? 'theories'
    : settings.some(st => st.logic === 'PL') ? 'predicate' : 'propositional');
  return { system, category };
}

export function findWorld(content, worldId) {
  return content.worlds.find(w => w.id === worldId) || null;
}
export function findLevel(content, worldId, levelId) {
  const world = findWorld(content, worldId);
  const index = world ? world.levels.findIndex(l => l.id === levelId) : -1;
  return index === -1 ? null : { world, level: world.levels[index], index };
}

export function normalizeSettings(s = {}) {
  return { ...DEFAULT_SETTINGS, ...s, theories: { ...DEFAULT_SETTINGS.theories, ...(s.theories || {}) } };
}

export function newId(prefix) {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// ---------- progress ----------

export function getProgress() {
  return read(KEYS.progress, {});
}
export function isSolved(levelId) {
  return !!getProgress()[levelId]?.solved;
}
export function markSolved(levelId, info) {
  const progress = getProgress();
  progress[levelId] = { solved: true, solvedAt: new Date().toISOString(), ...info };
  write(KEYS.progress, progress);
}
export function clearProgress() {
  localStorage.removeItem(KEYS.progress);
  localStorage.removeItem(KEYS.showAll);
}

export const getShowAll = () => read(KEYS.showAll, false);
export const setShowAll = v => write(KEYS.showAll, !!v);

/** A level is unlocked when it is the first one or the previous one is solved. */
export function isUnlocked(world, index, everything = false) {
  return everything || index === 0 || isSolved(world.levels[index - 1].id);
}

// ---------- export / import ----------

export function download(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const today = () => new Date().toISOString().slice(0, 10);

export function exportProgress() {
  download(`onlineprover-progress-${today()}.json`, {
    app: APP, kind: 'progress', version: 1, exportedAt: new Date().toISOString(), progress: getProgress(),
  });
}

export function exportContent() {
  download(`onlineprover-worlds-${today()}.json`, {
    app: APP, kind: 'worlds', version: 1, exportedAt: new Date().toISOString(), content: getContent(),
  });
}

export function readJsonFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try { resolve(JSON.parse(reader.result)); } catch { reject(new Error(t('The file is not valid JSON'))); }
    };
    reader.onerror = () => reject(new Error(t('The file could not be read')));
    reader.readAsText(file);
  });
}

/** Merges imported progress; imported entries replace local ones. Returns how many were imported. */
export function importProgress(data) {
  if (data?.kind !== 'progress' || typeof data.progress !== 'object') throw new Error(t('This is not an OnlineProver progress file'));
  const progress = getProgress();
  let n = 0;
  for (const [id, entry] of Object.entries(data.progress)) {
    if (entry && typeof entry === 'object') { progress[id] = entry; n++; }
  }
  write(KEYS.progress, progress);
  return n;
}

/** Replaces the worlds with an exported worlds file. */
export function importContent(data) {
  const content = data?.kind === 'worlds' ? data.content : Array.isArray(data?.worlds) ? data : null;
  if (!content || !Array.isArray(content.worlds)) throw new Error(t('This is not an OnlineProver worlds file'));
  content.worlds.forEach(w => {
    if (!w.id || !loc(w, 'title') || !Array.isArray(w.levels)) throw new Error(t('A world is missing its id, title or levels'));
    w.levels.forEach(l => {
      if (!l.id || !l.goal) throw new Error(t('A level in "{world}" is missing its id or goal', { world: loc(w, 'title') }));
      l.settings = normalizeSettings(l.settings);
    });
  });
  saveContent(content);
  return content.worlds.length;
}
