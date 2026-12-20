// Rule schemas written as text, e.g. "A ∧ B", "∀x A", "A[t/x]", "Γ, A ⊢ Δ, B",
// "[A … B]", "[a] A[a/x] … C". They are compiled once and matched against what the
// student wrote.
//
// Metavariables (by convention, inside a schema):
//   A B C D E G H   formulas (single capital letters with no arguments)
//   Γ Δ Σ Π Λ       lists of formulas (sequent contexts)
//   x y z           the variable bound by a quantifier in the schema
//   t u r a b c ... terms; a name listed in fresh(...) must be a fresh variable
//   A[t/x]          the formula A with the term t put in place of x
import { parseFormula, parseTerm, ParseError } from '../parser/parse.js';
import { normalizeInput } from '../parser/parse.js';
import { toLogicSymbols } from './symbols.js';
import {
  F, equal, member, subst, matchInstance, termEqual, freeVars, allNames, termVars, replacesSome, show,
} from './formula.js';
import { t as tr } from '../platform/i18n.js';

const FORMULA_META = /^[A-H]$/;
const CONTEXT_META = /^[ΓΔΣΠΛΘ]$/;
const BINDER_META = /^[xyz]$/;

export class SchemaError extends Error {}

const prepare = text => normalizeInput(toLogicSymbols(String(text)));

/** Compiles one formula schema. Substitutions A[t/x] become placeholders. */
export function compileFormula(text) {
  const src = prepare(text);
  const substs = new Map();
  const free = 'IJKLMNOQRSUVWXYZ'.split('').filter(ch => !src.includes(ch));
  const replaced = src.replace(/([A-H])\[([^\]/]+)\/([a-z])\]/g, (_m, meta, term, v) => {
    const ph = free.shift();
    if (!ph) throw new SchemaError(tr('Too many substitutions in "{text}"', { text }));
    substs.set(ph, { meta, term: parseTerm(term), v });
    return ph;
  });
  let f;
  try {
    f = parseFormula(replaced);
  } catch (e) {
    throw new SchemaError(tr('Cannot read the schema "{text}": {error}', { text, error: e.message }));
  }
  return { text: String(text), f, substs };
}

/** Compiles a sequent schema "Γ, A ⊢ Δ". */
export function compileSequent(text) {
  const src = prepare(text);
  const i = src.indexOf('⊢');
  if (i < 0) throw new SchemaError(`A sequent schema needs ⊢: "${text}"`);
  const side = part => splitTopLevel(part).map(item => (CONTEXT_META.test(item) ? { ctx: item } : { pat: compileFormula(item) }));
  return { text: String(text), ant: side(src.slice(0, i)), suc: side(src.slice(i + 1)) };
}

/** Compiles a Fitch reference: a formula, or a box "[A … B]", "[a] … B", "[a] A … B". */
export function compileRef(text) {
  const src = prepare(text).replace(/\.\.\.|⋯/g, '…').trim();
  if (!src.includes('…')) return { line: compileFormula(src) };
  const eig = src.match(/^\[([a-z])\]\s*(.*)$/);
  if (eig) {
    const [head, last] = eig[2].split('…').map(x => x.trim());
    return { box: { eigen: eig[1], assume: head ? compileFormula(head) : null, last: compileFormula(last) } };
  }
  const inner = src.replace(/^\[/, '').replace(/\]$/, '');
  const [head, last] = inner.split('…').map(x => x.trim());
  return { box: { eigen: null, assume: compileFormula(head), last: compileFormula(last) } };
}

export function splitTopLevel(s) {
  const parts = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
  }
  parts.push(cur);
  return parts.map(p => p.trim()).filter(Boolean);
}

// ---------- bindings ----------

export const emptyBindings = () => ({ f: new Map(), v: new Map(), t: new Map(), ctx: new Map(), pending: [] });

const clone = b => ({ f: new Map(b.f), v: new Map(b.v), t: new Map(b.t), ctx: new Map(b.ctx), pending: [...b.pending] });

function bindTerm(b, name, term) {
  if (b.t.has(name)) return termEqual(b.t.get(name), term);
  b.t.set(name, term);
  return true;
}

function matchTerm(p, q, b, binders) {
  if (p.t === 'v') {
    if (binders.has(p.name)) return q.t === 'v' && q.name === binders.get(p.name);
    return bindTerm(b, p.name, q);
  }
  return q.t === 'f' && p.name === q.name && p.args.length === q.args.length &&
    p.args.every((a, i) => matchTerm(a, q.args[i], b, binders));
}

function matchF(p, q, b, schema, binders) {
  if (p.t === 'atom' && p.args.length === 0 && schema.substs.has(p.name)) {
    b.pending.push({ sub: schema.substs.get(p.name), target: q });
    return true;
  }
  if (p.t === 'atom' && p.args.length === 0 && FORMULA_META.test(p.name)) {
    if (b.f.has(p.name)) return equal(b.f.get(p.name), q);
    b.f.set(p.name, q);
    return true;
  }
  if (p.t !== q.t) return false;
  switch (p.t) {
    case 'atom':
      return p.name === q.name && p.args.length === q.args.length && p.args.every((a, i) => matchTerm(a, q.args[i], b, binders));
    case 'bot': case 'top': return true;
    case 'not': return matchF(p.a, q.a, b, schema, binders);
    case 'all': case 'ex': {
      if (BINDER_META.test(p.v)) {
        if (b.v.has(p.v) && b.v.get(p.v) !== q.v) {
          const renamed = { t: q.t, v: b.v.get(p.v), a: subst(q.a, q.v, { t: 'v', name: b.v.get(p.v) }) };
          if (!equal(renamed, q)) return false;
          return matchF(p.a, renamed.a, b, schema, new Map([...binders, [p.v, b.v.get(p.v)]]));
        }
        b.v.set(p.v, q.v);
      }
      return matchF(p.a, q.a, b, schema, new Map([...binders, [p.v, q.v]]));
    }
    default: return matchF(p.a, q.a, b, schema, binders) && matchF(p.b, q.b, b, schema, binders);
  }
}

/** Resolves A[t/x] constraints whose A and x are known. Returns false on a clash. */
function settle(b) {
  let progress = true;
  while (progress) {
    progress = false;
    for (const item of [...b.pending]) {
      const { sub, target } = item;
      if (!b.f.has(sub.meta) || !b.v.has(sub.v)) continue;
      b.pending.splice(b.pending.indexOf(item), 1);
      progress = true;
      const body = b.f.get(sub.meta);
      const x = b.v.get(sub.v);
      const known = instTerm(sub.term, b);
      if (known) {
        if (!equal(subst(body, x, known), target)) return false;
        continue;
      }
      const m = matchInstance(body, x, target);
      if (!m.ok) return false;
      if (m.term && !matchTerm(sub.term, m.term, b, new Map())) return false;
    }
  }
  return true;
}

/** Matches a compiled formula schema against a formula; returns the new bindings or null. */
export function matchFormula(schema, formula, bindings = emptyBindings()) {
  const b = clone(bindings);
  if (!matchF(schema.f, formula, b, schema, new Map())) return null;
  return settle(b) ? b : null;
}

/**
 * Matches a sequent schema against { ant, suc } (lists of formulas, order free).
 * asSet: the left side is a set of hypotheses, so repeated formulas count once.
 */
export function* matchSequent(schema, seq, bindings = emptyBindings(), { asSet = false } = {}) {
  for (const b1 of matchSide(schema.ant, seq.ant, bindings, asSet)) {
    yield* matchSide(schema.suc, seq.suc, b1);
  }
}

function* matchSide(items, list, b, asSet = false) {
  const pats = items.filter(i => i.pat);
  const ctxs = items.filter(i => i.ctx);
  function* place(k, used, cur) {
    if (k === pats.length) {
      const rest = list.filter((_, i) => !used.has(i));
      yield* placeContexts(ctxs, rest, cur, asSet ? list.filter((_, i) => used.has(i)) : null);
      return;
    }
    for (let i = 0; i < list.length; i++) {
      if (used.has(i)) continue;
      const nb = matchFormula(pats[k].pat, list[i], cur);
      if (nb) yield* place(k + 1, new Set([...used, i]), nb);
    }
  }
  yield* place(0, new Set(), b);
}

/** placed: the formulas already matched, when the side is a set; otherwise null. */
function* placeContexts(ctxs, rest, b, placed) {
  if (placed && ctxs.length && ctxs.every(c => b.ctx.has(c.ctx))) {
    const known = ctxs.flatMap(c => b.ctx.get(c.ctx));
    const here = [...rest, ...placed];
    if (known.every(f => member(f, here)) && rest.every(f => member(f, [...known, ...placed]))) yield b;
    return;
  }
  if (!ctxs.length) {
    if (!rest.length) yield b;
    return;
  }
  const unbound = ctxs.filter(c => !b.ctx.has(c.ctx));
  let remaining = [...rest];
  for (const c of ctxs.filter(c => b.ctx.has(c.ctx))) {
    for (const f of b.ctx.get(c.ctx)) {
      const i = remaining.findIndex(g => equal(f, g));
      if (i < 0) return;
      remaining.splice(i, 1);
    }
  }
  if (!unbound.length) {
    if (!remaining.length) yield b;
    return;
  }
  if (unbound.length > 1) throw new SchemaError(tr('Only one new context (Γ, Δ …) may appear on each side'));
  const nb = clone(b);
  nb.ctx.set(unbound[0].ctx, remaining);
  yield nb;
}

// ---------- instantiation ----------

function instTerm(p, b) {
  if (p.t === 'v') return b.t.get(p.name) ?? null;
  const args = p.args.map(a => instTerm(a, b));
  return args.every(Boolean) ? { t: 'f', name: p.name, args } : null;
}

function instF(p, b, schema, binders = new Map()) {
  if (p.t === 'atom' && p.args.length === 0 && schema.substs.has(p.name)) {
    const s = schema.substs.get(p.name);
    const body = b.f.get(s.meta), x = b.v.get(s.v), t = instTerm(s.term, b);
    if (!body || !x) return null;
    if (!freeVars(body).has(x)) return body; // A[t/x] is A, whatever t is
    return t ? subst(body, x, t) : null;
  }
  if (p.t === 'atom' && p.args.length === 0 && FORMULA_META.test(p.name)) return b.f.get(p.name) ?? null;
  switch (p.t) {
    case 'atom': {
      const args = p.args.map(a => (a.t === 'v' && binders.has(a.name) ? { t: 'v', name: binders.get(a.name) } : instTerm(a, b)));
      return args.every(Boolean) ? F.atom(p.name, args) : null;
    }
    case 'bot': case 'top': return p;
    case 'not': { const a = instF(p.a, b, schema, binders); return a && F.not(a); }
    case 'all': case 'ex': {
      const v = BINDER_META.test(p.v) ? b.v.get(p.v) ?? null : p.v;
      if (!v) return null;
      const a = instF(p.a, b, schema, new Map([...binders, [p.v, v]]));
      return a && { t: p.t, v, a };
    }
    default: {
      const a = instF(p.a, b, schema, binders), c = instF(p.b, b, schema, binders);
      return a && c && { t: p.t, a, b: c };
    }
  }
}

/** The formula a schema stands for under the bindings, or null if something is unknown. */
export function instantiate(schema, b) {
  return instF(schema.f, b, schema);
}

export const showSeq = s => `${s.ant.map(f => show(f)).join(', ')}${s.ant.length ? ' ' : ''}⊢${s.suc.length ? ' ' : ''}${s.suc.map(f => show(f)).join(', ')}`;

// ---------- side conditions ----------

/** Parses "fresh(a)", "replaces(B, t, u, C)" … */
export function compileCondition(text) {
  const m = String(text).trim().match(/^(\w+)\s*\((.*)\)$/);
  if (!m) throw new SchemaError(tr('Cannot read the condition "{text}"', { text }));
  const args = m[2].split(',').map(s => s.trim()).filter(Boolean);
  if (!CONDITIONS[m[1]]) throw new SchemaError(tr('Unknown condition "{name}". Known: {known}', { name: m[1], known: Object.keys(CONDITIONS).join(', ') }));
  return { name: m[1], args, text: String(text) };
}

/**
 * Condition checks. ctx: { bindings, outside: formulas that must not contain a fresh name }.
 * Each returns null when it holds, otherwise a message. The message names the condition
 * that fails, not the formula that breaks it: finding that is the student's job.
 */
const notFresh = () => tr('The variable condition of the rule is not met: the variable must be fresh');
export const CONDITIONS = {
  fresh: ([a], { bindings, outside }) => {
    const t = bindings.t.get(a);
    if (!t) return null;
    // As in LogicProof, a new constant (a capital letter) is as good as a new variable.
    const constant = t.t === 'f' && !t.args.length && /^[A-ZΑ-Ω]/.test(t.name);
    if (t.t !== 'v' && !constant) return notFresh();
    return outside.some(f => (constant ? allNames(f) : freeVars(f)).has(t.name)) ? notFresh() : null;
  },
  replaces: ([from, a, b, to], { bindings }) => {
    const p = bindings.f.get(from), q = bindings.f.get(to), s = bindings.t.get(a), t = bindings.t.get(b);
    if (!p || !q || !s || !t) return null;
    return replacesSome(p, q, s, t) ? null : tr('The formula is not obtained by replacing equal terms');
  },
  freshPredicate: ([name], { outside }) => {
    const uses = f => f.t === 'atom' ? f.name === name : f.t === 'not' ? uses(f.a) : f.a ? uses(f.a) || (f.b ? uses(f.b) : false) : false;
    return outside.some(uses) ? tr('The predicate condition of the rule is not met: {name} must be new', { name }) : null;
  },
  notfree: ([a, meta], { bindings }) => {
    const t = bindings.t.get(a), f = bindings.f.get(meta);
    if (!t || !f || t.t !== 'v') return null;
    return freeVars(f).has(t.name) ? tr('The variable condition of the rule is not met') : null;
  },
};

export { termVars, ParseError };
