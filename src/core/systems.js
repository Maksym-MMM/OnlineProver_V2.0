// A logic system is plain data (public/systems/*.json): its rules as schemas, grouped
// for the rule table. compileSystem turns it into something the checkers can use and
// lists every problem it finds, so a lecturer can edit systems without touching code.
//
// {
//   "id": "nd", "name": "Natural deduction", "kind": "tree" | "sequent" | "fitch",
//   "description": "...", "hypothesis": ["Premise"],
//   "maxSuccedentIntuitionistic": 1,            (sequent systems)
//   "maxSuccedent": 1,                          (sequent systems) also in classical tasks
//   "theories": false,                          the settings offer no theories for it
//   "contextAsSet": true,                       (sequent systems) Γ is a set: repeats do not count
//   "rules": [{
//     "name": "⇒I", "ascii": ["->I"], "group": "Implication", "note": "...",
//     "premises": ["B" | { "formula": "B", "assume": "A" } | "Γ, A ⊢ Δ"],   (tree, sequent)
//     "refs": ["A ⇒ B", "A", "[A … B]", "[a] … A[a/x]"],                     (fitch)
//     "conclusion": "A ⇒ B",
//     "conditions": ["fresh(a)", "replaces(B, t, u, C)"],
//     "axioms": true,                        (no premises) also closes an axiom of the active theories
//     "classical": true,                    only in classical tasks
//     "only": "intuitionistic" | "classical",
//     "logic": "PL",                        only in predicate-logic tasks
//     "theory": "robinson",                 only when this theory is switched on
//     "table": false                        a variant that the rule table does not show
//   }],
//   "i18n": { "sk": { "name": "...", "description": "...",   the texts in Slovak
//            "groups": { "Conjunction": "Konjunkcia" }, "notes": { "⇒I": "..." } } }
// }
import { compileFormula, compileSequent, compileRef, compileCondition } from './schema.js';
import { toLogicSymbols } from './symbols.js';
import { t, LANGS, BASE_LANG } from '../platform/i18n.js';

export const KINDS = ['tree', 'sequent', 'fitch'];

/** Rule-name key: "->I", "⇒I", "⇒ I", "⇒I₁" vs "⇒I1" all compare equal. */
export function ruleKey(name) {
  return toLogicSymbols(String(name))
    .replace(/₁/g, '1').replace(/₂/g, '2').replace(/₃/g, '3')
    .replace(/\s+/g, '')
    .toLowerCase();
}

export function compileSystem(json) {
  const errors = [];
  const sys = {
    id: json?.id, name: json?.name || json?.id, kind: json?.kind, description: json?.description || '',
    hypothesis: (json?.hypothesis || ['Premise']).map(ruleKey),
    maxSuccedentIntuitionistic: json?.maxSuccedentIntuitionistic ?? null,
    contextAsSet: !!json?.contextAsSet, maxSuccedent: json?.maxSuccedent ?? null, theories: json?.theories !== false,
    groups: [], rules: [], source: json,
  };
  if (!json || typeof json !== 'object') return { system: null, errors: [t('The system must be a JSON object')] };
  if (!sys.id || !/^[\w-]+$/.test(sys.id)) errors.push(t('"id" must be a short name such as "nd"'));
  if (!KINDS.includes(sys.kind)) errors.push(t('"kind" must be one of {kinds}', { kinds: KINDS.join(', ') }));
  if (!Array.isArray(json.rules) || !json.rules.length) errors.push(t('"rules" must be a non-empty list'));

  for (const [i, r] of (json.rules || []).entries()) {
    const where = `${t('Rule {n}', { n: i + 1 })}${r?.name ? ` (${r.name})` : ''}`;
    try {
      if (!r.name) throw new Error(t('needs a "name"'));
      const rule = {
        name: r.name, keys: [r.name, ...(r.ascii || [])].map(ruleKey), group: r.group || 'Rules', note: r.note || '',
        classical: !!r.classical, only: r.only || null, logic: r.logic || null, theory: r.theory || null, table: r.table !== false, axioms: !!r.axioms, source: r,
        conditions: (r.conditions || []).map(compileCondition),
      };
      if (sys.kind === 'tree') {
        rule.conclusion = compileFormula(r.conclusion);
        rule.premises = (r.premises || []).map(p => (typeof p === 'string'
          ? { pat: compileFormula(p), assume: null, text: p }
          : { pat: compileFormula(p.formula), assume: p.assume ? compileFormula(p.assume) : null, text: p.formula, assumeText: p.assume }));
        rule.labels = rule.premises.filter(p => p.assume).length;
      } else if (sys.kind === 'sequent') {
        rule.conclusion = compileSequent(r.conclusion);
        rule.premises = (r.premises || []).map(p => ({ pat: compileSequent(p), text: p }));
      } else if (sys.kind === 'fitch') {
        rule.conclusion = compileFormula(r.conclusion);
        rule.refs = (r.refs || []).map(p => ({ ...compileRef(p), text: p }));
      }
      if (!sys.groups.includes(rule.group)) sys.groups.push(rule.group);
      sys.rules.push(rule);
    } catch (e) {
      errors.push(`${where}: ${e.message}`);
    }
  }
  errors.push(...translationErrors(json, sys));
  return { system: errors.length ? null : sys, errors };
}

/** Is the rule usable in a task with these settings? */
export function ruleAllowed(rule, settings) {
  const classical = settings?.paradigm !== 'intuitionistic';
  if (rule.classical && !classical) return false;
  if (rule.only === 'classical' && !classical) return false;
  if (rule.only === 'intuitionistic' && classical) return false;
  if (rule.logic === 'PL' && settings?.logic !== 'PL') return false;
  if (rule.theory && !settings?.theories?.[rule.theory]) return false;
  return true;
}

/** Rules of the system that the name could mean, split into allowed and not allowed. */
export function rulesNamed(sys, name, settings) {
  const key = ruleKey(name);
  const all = sys.rules.filter(r => r.keys.includes(key));
  return { allowed: all.filter(r => ruleAllowed(r, settings)), blocked: all.filter(r => !ruleAllowed(r, settings)) };
}

/** Splits "⇒I [a]" into the name and the bracketed labels. */
export function parseRuleText(text) {
  const src = toLogicSymbols(String(text || '')).trim();
  const labels = [...src.matchAll(/\[([^\]]*)\]/g)].map(m => m[1].trim()).filter(Boolean);
  const name = src.replace(/\[[^\]]*\]/g, '').trim();
  return { name, labels };
}

/** Checks "i18n": every language is known, and groups and notes name groups and rules of the system. */
function translationErrors(json, sys) {
  if (json.i18n == null) return [];
  const known = LANGS.map(([c]) => c).filter(c => c !== BASE_LANG);
  if (typeof json.i18n !== 'object' || Array.isArray(json.i18n)) return [t('"i18n" must be an object such as { "sk": { "name": "..." } }')];
  const errors = [];
  for (const [code, tr] of Object.entries(json.i18n)) {
    const where = `i18n.${code}`;
    if (!known.includes(code)) { errors.push(t('{where}: unknown language, use one of {langs}', { where, langs: known.join(', ') })); continue; }
    if (!tr || typeof tr !== 'object' || Array.isArray(tr)) { errors.push(t('{where} must be an object', { where })); continue; }
    for (const key of ['name', 'description']) {
      if (tr[key] != null && typeof tr[key] !== 'string') errors.push(t('{where} must be a text', { where: `${where}.${key}` }));
    }
    for (const [key, names] of [['groups', sys.groups], ['notes', [...new Set(sys.rules.map(r => r.name))]]]) {
      if (tr[key] == null) continue;
      if (typeof tr[key] !== 'object' || Array.isArray(tr[key])) { errors.push(t('{where} must be an object', { where: `${where}.${key}` })); continue; }
      for (const [k, v] of Object.entries(tr[key])) {
        if (!names.includes(k)) errors.push(t(key === 'groups' ? '{where}: there is no group "{name}"' : '{where}: there is no rule "{name}"', { where: `${where}.${key}`, name: k }));
        else if (typeof v !== 'string') errors.push(t('{where} must be a text', { where: `${where}.${key}.${k}` }));
      }
    }
  }
  return errors;
}

/** A Slovak (or other) part for "i18n" with every group and note of the system, to fill in. */
export function translationTemplate(json, code, translate = x => x) {
  const old = json?.i18n?.[code] || {};
  const rules = Array.isArray(json?.rules) ? json.rules : [];
  const groups = [...new Set(rules.map(r => r?.group || 'Rules'))];
  const notes = [...new Map(rules.filter(r => r?.note && r.name).map(r => [r.name, r.note]))];
  return {
    name: old.name || '',
    description: old.description || '',
    groups: Object.fromEntries(groups.map(g => [g, old.groups?.[g] || translate(g)])),
    notes: Object.fromEntries(notes.map(([n, note]) => [n, old.notes?.[n] || translate(note)])),
  };
}
