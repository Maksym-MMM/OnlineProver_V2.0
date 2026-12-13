// Axiom instances: the axioms themselves are data (public/theories.json).
import { equal, matchVars } from './formula.js';
import { ruleKey } from './systems.js';

/** The axiom that a student means by "Q4", "Ax4" or "Axiom 4". */
export const axiomNamed = (name, axioms = []) => axioms.find(a => (a.names || [a.label]).some(n => ruleKey(n) === ruleKey(name))) || null;

function stripForalls(f) {
  const vars = [];
  while (f.t === 'all') { vars.push(f.v); f = f.a; }
  return { vars, body: f };
}

/** The axiom that f is (or is an instance of, after removing the leading ∀), or null. */
export function axiomFor(f, axioms) {
  return axioms.find(ax => (ax.forms || [ax.f]).some(form => isInstance(f, form))) || null;
}

function isInstance(f, axiom) {
  if (equal(axiom, f)) return true;
  let { vars, body } = stripForalls(axiom);
  while (vars.length) {
    if (matchVars(body, vars, f)) return true;
    body = { t: 'all', v: vars.pop(), a: body };
  }
  return false;
}
