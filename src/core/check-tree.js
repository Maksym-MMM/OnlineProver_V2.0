// Checks a proof tree that the student wrote by hand: every formula (or sequent), every
// rule name and every step against the rule schemas of the system. Nothing is generated.
// Messages say where a step is wrong and what kind of mistake it is, never what should
// stand there instead: that would be solving the task for the student.
//
// Node: { id, text, rule, premises: Node[] }
//   text  - the formula (natural deduction) or the sequent "Γ ⊢ Δ" (sequent systems)
//   rule  - "⇒I [a]", "∧E1", an assumption label "a", "Premise", an axiom name "Q4", or ""
import { parseFormula, ParseError } from '../parser/parse.js';
import { equal, F } from './formula.js';
import { toLogicSymbols } from './symbols.js';
import { matchFormula, matchSequent, instantiate, splitTopLevel, emptyBindings, CONDITIONS } from './schema.js';
import { rulesNamed, parseRuleText, ruleKey } from './systems.js';
import { axiomFor, axiomNamed } from './theories.js';
import { t } from '../platform/i18n.js';

export function readFormula(text) {
  try {
    return { f: parseFormula(toLogicSymbols(text)) };
  } catch (e) {
    return { error: e instanceof ParseError ? e.message : t('Cannot read this formula') };
  }
}

/** "A, B ⊢ C" → { ant, suc }; both sides may be empty. */
export function readSequent(text) {
  const src = toLogicSymbols(String(text || '')).replace(/\|-/g, '⊢');
  const i = src.indexOf('⊢');
  if (i < 0) return { error: t('A sequent needs ⊢ (type |-)') };
  const side = part => splitTopLevel(part).map(s => readFormula(s));
  const ant = side(src.slice(0, i)), suc = side(src.slice(i + 1));
  const bad = [...ant, ...suc].find(x => x.error);
  if (bad) return { error: bad.error };
  return { seq: { ant: ant.map(x => x.f), suc: suc.map(x => x.f) } };
}

export function sameSequent(a, b) {
  const same = (x, y) => {
    if (x.length !== y.length) return false;
    const rest = [...y];
    return x.every(f => {
      const i = rest.findIndex(g => equal(f, g));
      if (i < 0) return false;
      rest.splice(i, 1);
      return true;
    });
  };
  return same(a.ant, b.ant) && same(a.suc, b.suc);
}

/**
 * task: { goal (formula or { ant, suc } for sequents), premises: formulas, settings, axioms }
 * Returns { byId: Map<id, { status: 'ok' | 'error' | 'open', messages }>, solved, counts }.
 */
export function checkTree(root, system, task) {
  const byId = new Map();
  const res = id => {
    if (!byId.has(id)) byId.set(id, { status: 'ok', messages: [] });
    return byId.get(id);
  };
  const fail = (id, msg) => { const r = res(id); r.status = 'error'; r.messages.push(msg); };
  const open = (id, msg) => { const r = res(id); if (r.status === 'ok') r.status = 'open'; r.messages.push(msg); };

  const sequent = system.kind === 'sequent';
  const read = n => (sequent ? readSequent(n.text) : readFormula(n.text));
  const valueOf = n => { const r = read(n); return sequent ? r.seq : r.f; };

  const visit = (node, env) => {
    res(node.id);
    const parsed = node.text?.trim() ? read(node) : { error: t('Write a formula here') };
    if (parsed.error) fail(node.id, parsed.error);
    const value = sequent ? parsed.seq : parsed.f;

    if (sequent && value && task.settings?.paradigm === 'intuitionistic' && system.maxSuccedentIntuitionistic != null &&
      value.suc.length > system.maxSuccedentIntuitionistic) {
      fail(node.id, t('Intuitionistic logic allows at most {n} formula on the right of ⊢', { n: system.maxSuccedentIntuitionistic }));
    }

    const ruleText = (node.rule || '').trim();
    if (!ruleText) {
      node.premises.forEach(p => visit(p, env));
      if (node.premises.length) fail(node.id, t('Write the name of the rule on the line'));
      else if (res(node.id).status !== 'error') open(node.id, t('Not proved yet'));
      return;
    }
    const { name, labels } = parseRuleText(ruleText);

    if (!sequent && env.has(name) && !labels.length) {
      node.premises.forEach(p => visit(p, env));
      if (node.premises.length) fail(node.id, t('"{name}" is an assumption label: it closes the branch, so nothing may stand above it', { name }));
      else if (env.get(name) === false || (value && env.get(name) && !equal(env.get(name), value))) fail(node.id, t('The label {name} stands for a different formula', { name }));
      return;
    }
    if (!sequent && system.hypothesis.includes(ruleKey(name))) {
      node.premises.forEach(p => visit(p, env));
      if (node.premises.length) fail(node.id, t('{name} closes the branch, so nothing may stand above it', { name }));
      else if (value && !(task.premises || []).some(p => equal(p, value))) {
        fail(node.id, (task.premises || []).length ? t('This is not a premise of the task') : t('This task has no premises'));
      }
      return;
    }
    const axiom = axiomNamed(name, task.axioms);
    if (axiom) {
      node.premises.forEach(p => visit(p, env));
      const f = sequent ? (value?.suc.length === 1 ? value.suc[0] : null) : value;
      if (node.premises.length) fail(node.id, t('Axiom {label} closes the branch, so nothing may stand above it', { label: axiom.label }));
      else if (value && !f) fail(node.id, t('Axiom {label} proves a single formula right of ⊢', { label: axiom.label }));
      else if (f && !axiomFor(f, [axiom])) fail(node.id, t('This is not an instance of axiom {label}', { label: axiom.label }));
      return;
    }

    const { allowed, blocked } = rulesNamed(system, name, task.settings);
    if (!allowed.length) {
      node.premises.forEach(p => visit(p, withLabels(env, labels.map(l => [l, null]))));
      if (blocked.length) fail(node.id, t('{name} is not allowed in this task ({why})', { name: blocked[0].name, why: blocked[0].classical || blocked[0].only === 'classical' ? t('classical rule') : blocked[0].logic === 'PL' ? t('predicate logic only') : t('other logic') }));
      else if (!sequent && /^[a-z]\w*$/.test(name)) fail(node.id, t('"{name}" is not an assumption that can be used here', { name }));
      else fail(node.id, t('Unknown rule "{name}": see the rule table for the names', { name }));
      return;
    }

    // Ax in natural deduction with contexts also closes an axiom of the theory (as in LogicProof).
    if (allowed.some(r => r.axioms) && !node.premises.length && value) {
      const f = sequent ? (value.suc.length === 1 ? value.suc[0] : null) : value;
      if (f && (task.axioms || []).some(a => (a.forms || [a.f]).some(x => equal(x, f)))) return;
    }

    const premiseValues = node.premises.map(p => (p.text?.trim() ? valueOf(p) : null));
    let best = null;
    const ordered = [...allowed.filter(r => r.table), ...allowed.filter(r => !r.table)];
    for (const rule of ordered) {
      const attempt = tryRule(rule, value, premiseValues, labels, node, env);
      if (attempt.ok) { best = attempt; break; }
      if (!best || (attempt.score > best.score && (rule.table || !best.table))) best = { ...attempt, table: rule.table };
    }
    if (!best.ok && best.message) fail(node.id, best.message);
    const unknown = labels.map(l => [l, null]);
    node.premises.forEach((p, i) => visit(p, best.ok ? withLabels(env, best.discharged[i]) : withLabels(env, unknown)));
  };

  const withLabels = (env, list = []) => {
    const next = new Map(env);
    list.forEach(([label, f]) => next.set(label, f));
    return next;
  };

  const match = (pat, v, b) => (sequent ? [...matchSequent(pat, v, b, { asSet: system.contextAsSet })] : [matchFormula(pat, v, b)].filter(Boolean));

  function tryRule(rule, value, premiseValues, labels, node, env) {
    if (!value) return { ok: false, score: 0, message: null };
    const wrong = t('This step is not a correct use of {name}', { name: rule.name });
    // "Γ, Δ ⊢ Λ, Σ" cannot be split without looking at the premises first.
    const split = sequent && [rule.conclusion.ant, rule.conclusion.suc].some(side => side.filter(x => x.ctx).length > 1);
    if (!split && !match(rule.conclusion, value).length) return { ok: false, score: 0, message: wrong };
    if (node.premises.length !== rule.premises.length) return { ok: false, score: 1, message: t('{name} takes a different number of premises', { name: rule.name }) };
    if (!sequent && labels.length > rule.labels) {
      return { ok: false, score: 2, message: rule.labels ? t('Too many labels for {name}', { name: rule.name }) : t('{name} does not discharge assumptions, so it takes no label', { name: rule.name }) };
    }
    let best = { ok: false, score: 3, message: wrong };
    const fits = split
      ? (premiseValues.every(Boolean) ? [...matchPremises(rule, emptyBindings(), premiseValues)].flatMap(b => match(rule.conclusion, value, b)) : [])
      : match(rule.conclusion, value).flatMap(b => [...matchPremises(rule, b, premiseValues)]);
    for (const b of fits) {
      const broken = checkConditions(rule, b, value, node, labels, env);
      if (!broken) return { ok: true, discharged: dischargedLabels(rule, b, labels, node) };
      best = { ok: false, score: 4, message: `${rule.name}: ${broken}` };
    }
    return best;
  }

  /** The bindings under which all premises fit the rule. Unreadable premises are skipped. */
  function* matchPremises(rule, b, values, i = 0) {
    if (i === rule.premises.length) yield b;
    else if (!values[i]) yield* matchPremises(rule, b, values, i + 1);
    else for (const nb of match(rule.premises[i].pat, values[i], b)) yield* matchPremises(rule, nb, values, i + 1);
  }

  /**
   * For each premise the [label, formula] it may use. The formula is false when the label
   * does not fit the rule: it still hides a label of the same name from below.
   */
  function dischargedLabels(rule, b, labels, node) {
    let k = 0;
    return rule.premises.map((p, i) => {
      if (sequent || !p.assume) return [];
      const label = labels[k++];
      if (!label) return [];
      let f = instantiate(p.assume, b);
      if (!f) f = inferAssumption(p.assume, b, node.premises[i], label);
      return [[label, f || false]];
    });
  }

  function inferAssumption(pat, b, sub, label) {
    for (const leaf of leavesWith(sub, label)) {
      const r = readFormula(leaf.text);
      if (!r.f) continue;
      const nb = matchFormula(pat, r.f, b);
      if (nb) {
        b.t = nb.t;
        return instantiate(pat, nb);
      }
    }
    return null;
  }

  /** Does a schema such as "A[a/x]" or "A[s(a)/x]" speak about the variable a? */
  const mentions = (text, name) => !!text && (text.includes(`${name}/`) || text.includes(`(${name})`));

  // The axioms have no free variables, but they may use a constant that is then not new.
  const axiomFormulas = (task.axioms || []).map(a => a.f);

  function checkConditions(rule, b, value, node, labels, env) {
    if (!rule.conditions.length) return null;
    if (sequent) {
      for (const c of rule.conditions) {
        const outside = [...value.ant, ...value.suc, ...axiomFormulas];
        rule.premises.forEach((p, i) => {
          if (mentions(p.text, c.args[0])) return;
          const r = node.premises[i] && readSequent(node.premises[i].text || '');
          if (r?.seq) outside.push(...r.seq.ant, ...r.seq.suc);
        });
        const msg = CONDITIONS[c.name](c.args, { bindings: b, outside: c.name === 'freshPredicate' ? [...value.ant, ...value.suc] : outside });
        if (msg) return msg;
      }
      return null;
    }
    const discharged = dischargedLabels(rule, b, labels, node);
    for (const c of rule.conditions) {
      const name = c.args[0];
      const outside = [value, ...axiomFormulas];
      const about = text => mentions(text, name);
      rule.premises.forEach((p, i) => {
        if (!about(p.text)) {
          const r = readFormula(node.premises[i].text || '');
          if (r.f) outside.push(r.f);
        }
        // Only the proof of a premise about the fresh variable must not depend on it.
        if (about(p.text) || about(p.assumeText)) {
          outside.push(...openAssumptions(node.premises[i], new Set(discharged[i].map(([l]) => l)), env));
        }
      });
      const msg = CONDITIONS[c.name](c.args, { bindings: b, outside });
      if (msg) return msg;
    }
    return null;
  }

  /**
   * The labels that the rule on this line discharges above its i-th premise. A label binds
   * only in its own premise: in ∨E [a] [b] the label a means nothing above A ∨ B.
   */
  function boundAbove(n, i) {
    const { name, labels } = parseRuleText(n.rule || '');
    if (!labels.length) return [];
    const perRule = rulesNamed(system, name, task.settings).allowed
      .filter(r => r.premises.length === n.premises.length)
      .map(r => (r.premises[i].assume ? labels[r.premises.slice(0, i).filter(p => p.assume).length] : undefined));
    return perRule.length && perRule[0] != null && perRule.every(l => l === perRule[0]) ? [perRule[0]] : [];
  }

  /** Assumptions and premises that the proof of node still depends on; env: the labels below it. */
  function openAssumptions(node, local, env) {
    const out = [];
    const walk = (n, loc) => {
      const { name, labels } = parseRuleText(n.rule || '');
      if (!n.premises.length && name && !labels.length && !loc.has(name) && (env.has(name) || system.hypothesis.includes(ruleKey(name)))) {
        const r = readFormula(n.text || '');
        if (r.f) out.push(r.f);
      }
      n.premises.forEach((p, i) => walk(p, new Set([...loc, ...boundAbove(n, i)])));
    };
    walk(node, local);
    return out;
  }

  /** Leaves closed with this label, except where a rule further up uses the same label again. */
  function leavesWith(node, label) {
    const out = [];
    const walk = n => {
      const { name, labels } = parseRuleText(n.rule || '');
      if (!n.premises.length && name === label && !labels.length) out.push(n);
      n.premises.forEach((p, i) => { if (!boundAbove(n, i).includes(label)) walk(p); });
    };
    walk(node);
    return out;
  }

  visit(root, new Map());

  const rootVal = root.text?.trim() ? valueOf(root) : null;
  if (rootVal && task.goal) {
    const ok = sequent ? sameSequent(rootVal, task.goal) : equal(rootVal, task.goal);
    if (!ok) fail(root.id, t('The proof must end with the goal of the task'));
  }

  const counts = { ok: 0, error: 0, open: 0 };
  for (const r of byId.values()) counts[r.status]++;
  return { byId, solved: counts.error === 0 && counts.open === 0, counts };
}

export const goalFormula = text => readFormula(text).f ?? null;
export { F };
