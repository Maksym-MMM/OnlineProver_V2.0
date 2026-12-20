// Everything the platform teaches comes from data files next to the page, so a lecturer
// can publish new systems and tasks on GitHub Pages by replacing files, without a build:
//   systems/index.json   ["nd", "lk", ...]        systems/<id>.json  one logic system each
//   theories.json        axioms of theories       worlds.json        worlds and levels
// Systems edited in lecturer mode are kept in localStorage and win over the files.
import { compileSystem } from '../core/systems.js';
import { parseFormula } from '../parser/parse.js';
import { loc, t } from './i18n.js';

const BASE = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';
const LOCAL_SYSTEMS = 'op2.systems';

const state = {
  sources: new Map(),
  systems: new Map(),
  errors: new Map(),
  order: [],
  theories: {},
  worlds: { version: 3, worlds: [] },
  loaded: false,
  problems: [],
};

async function fetchJson(path) {
  const res = await fetch(`${BASE}${path}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

function readLocal() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_SYSTEMS) || '{}') || {};
  } catch {
    return {};
  }
}

function writeLocal(map) {
  try {
    localStorage.setItem(LOCAL_SYSTEMS, JSON.stringify(map));
  } catch { /* storage may be blocked */ }
}

/** Loads the data files. Call once before rendering. */
export async function loadRegistry({ fetcher } = {}) {
  const get = fetcher || fetchJson;
  state.problems = [];
  let ids = [];
  try {
    ids = await get('systems/index.json');
  } catch (e) {
    state.problems.push(`Could not load systems/index.json (${e.message})`);
  }
  const files = await Promise.all(ids.map(id => get(`systems/${id}.json`).catch(e => { state.problems.push(`systems/${id}.json: ${e.message}`); return null; })));
  state.fileSources = new Map(files.filter(Boolean).map(s => [s.id, s]));
  try {
    state.theories = await get('theories.json');
  } catch (e) {
    state.problems.push(`theories.json: ${e.message}`);
  }
  try {
    state.worlds = await get('worlds.json');
  } catch (e) {
    state.problems.push(`worlds.json: ${e.message}`);
  }
  rebuild();
  state.loaded = true;
  return state;
}

function rebuild() {
  const local = readLocal();
  state.sources = new Map([...(state.fileSources || new Map())]);
  for (const [id, src] of Object.entries(local)) state.sources.set(id, src);
  state.systems.clear();
  state.errors.clear();
  state.order = [...state.sources.keys()];
  for (const [id, src] of state.sources) {
    const { system, errors } = compileSystem(src);
    if (system) state.systems.set(id, system);
    else state.errors.set(id, errors);
  }
}

export const registryProblems = () => [...state.problems, ...[...state.errors].map(([id, errs]) => `System ${id}: ${errs[0]}`)];
export const listSystems = () => state.order.filter(id => state.systems.has(id)).map(id => state.systems.get(id));
export const allSystemIds = () => [...state.order];
export const getSystem = id => state.systems.get(id) || null;
export const getSystemSource = id => state.sources.get(id) || null;
export const systemErrors = id => state.errors.get(id) || [];
export const isSystemCustomized = id => id in readLocal();
export const isSystemBuiltIn = id => !!state.fileSources?.has(id);
/** The name of a system in the chosen language. */
export const systemName = id => loc(state.sources.get(id), 'name') || state.systems.get(id)?.name || id;
/** The description of a system in the chosen language. */
export const systemDescription = id => loc(state.sources.get(id), 'description');
/** The name of a theory (Robinson arithmetic, Order axioms) in the chosen language. */
export const theoryName = key => loc(state.theories[key], 'name') || t({ robinson: 'Robinson arithmetic', order: 'Order axioms' }[key] || key);
export const defaultWorlds = () => JSON.parse(JSON.stringify(state.worlds));

/** Saves a lecturer's version of a system (validated first). Returns the compile errors. */
export function saveSystem(json) {
  const { errors } = compileSystem(json);
  if (errors.length) return errors;
  const local = readLocal();
  local[json.id] = json;
  writeLocal(local);
  rebuild();
  return [];
}

export function resetSystem(id) {
  const local = readLocal();
  delete local[id];
  writeLocal(local);
  rebuild();
}

/**
 * Theories as data: { robinson: { name, prefix, first, axioms: [text | { axiom, also: [text] }] } }.
 * also: forms of the axiom that are accepted under its name; first: the number of the first
 * axiom in LogicProof's numbering (Ax1, Ax2 ...).
 */
export const theories = () => state.theories;

const axiomCache = new Map();
/** Axioms of the theories switched on in the settings: [{ f, forms, theory, label, names }]. */
export function activeAxioms(settings) {
  const out = [];
  if (settings?.logic !== 'PL') return out;
  for (const [key, t] of Object.entries(state.theories)) {
    if (!settings.theories?.[key]) continue;
    t.axioms.forEach((entry, i) => {
      const forms = (typeof entry === 'string' ? [entry] : [entry.axiom, ...(entry.also || [])]).map(text => {
        if (!axiomCache.has(text)) axiomCache.set(text, parseFormula(text));
        return axiomCache.get(text);
      });
      const n = (t.first || 1) + i, label = `${t.prefix || key}${i + 1}`;
      out.push({ f: forms[0], forms, theory: key, label, names: [label, `Ax${n}`, `Axiom${n}`] });
    });
  }
  return out;
}

/** For tests and tools that read the files directly. */
export function useData({ systems = [], theories: th = {}, worlds = null }) {
  state.fileSources = new Map(systems.map(s => [s.id, s]));
  state.theories = th;
  if (worlds) state.worlds = worlds;
  rebuild();
  state.loaded = true;
}
