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
//   }]
// }
import { compileFormula, compileSequent, compileRef, compileCondition } from './schema.js';
import { toLogicSymbols } from './symbols.js';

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
  if (!json || typeof json !== 'object') return { system: null, errors: ['The system must be a JSON object'] };
  if (!sys.id || !/^[\w-]+$/.test(sys.id)) errors.push('"id" must be a short name such as "nd"');
  if (!KINDS.includes(sys.kind)) errors.push(`"kind" must be one of ${KINDS.join(', ')}`);
  if (!Array.isArray(json.rules) || !json.rules.length) errors.push('"rules" must be a non-empty list');

  for (const [i, r] of (json.rules || []).entries()) {
    const where = `Rule ${i + 1}${r?.name ? ` (${r.name})` : ''}`;
    try {
      if (!r.name) throw new Error('needs a "name"');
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
