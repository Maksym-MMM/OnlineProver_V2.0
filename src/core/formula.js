// Formulas and terms of first-order logic (propositional logic is the special case
// without terms and quantifiers). Strict comparison and printing follow LogicProof
// (js/core/deductiveEngine.js, js/core/formatter.js, MIT).
//
// Term:    { t: 'v', name }                 variable (lowercase name)
//          { t: 'f', name, args }           constant / function: A, 0, s(x), x + y, f(x)
// Formula: { t: 'atom', name, args }        P, P(x), x = y, x < y   (args: terms)
//          { t: 'bot' } { t: 'top' } { t: 'not', a }
//          { t: 'and' | 'or' | 'imp', a, b }
//          { t: 'all' | 'ex', v, a }

export const T = {
  v: name => ({ t: 'v', name }),
  f: (name, args = []) => ({ t: 'f', name, args }),
};

/** The numeral n is the term s(...s(0)); num only remembers how it was written, for printing. */
export function numeral(n) {
  let t = T.f('0');
  for (let i = 1; i <= n; i++) t = { ...T.f('s', [t]), num: i };
  return t;
}

export const F = {
  atom: (name, args = []) => ({ t: 'atom', name, args }),
  eq: (a, b) => ({ t: 'atom', name: '=', args: [a, b] }),
  bot: () => ({ t: 'bot' }),
  top: () => ({ t: 'top' }),
  not: a => ({ t: 'not', a }),
  and: (a, b) => ({ t: 'and', a, b }),
  or: (a, b) => ({ t: 'or', a, b }),
  imp: (a, b) => ({ t: 'imp', a, b }),
  all: (v, a) => ({ t: 'all', v, a }),
  ex: (v, a) => ({ t: 'ex', v, a }),
};

export const isBinary = f => f.t === 'and' || f.t === 'or' || f.t === 'imp';
export const isQuant = f => f.t === 'all' || f.t === 'ex';
const RELATIONS = new Set(['=', '<', '>', '<=', '>=']);
export const isEquality = f => f.t === 'atom' && f.name === '=' && f.args.length === 2;

// ---------- equality ----------

export function termEqual(x, y) {
  if (x.t !== y.t || x.name !== y.name) return false;
  if (x.t === 'v') return true;
  return x.args.length === y.args.length && x.args.every((a, i) => termEqual(a, y.args[i]));
}

/** Structural equality up to renaming of bound variables (no commutativity). */
export function equal(x, y) {
  return eqWith(x, y, []);
}

function eqWith(x, y, bound) {
  if (x === y && !bound.length) return true;
  if (!x || !y || x.t !== y.t) return false;
  switch (x.t) {
    case 'atom':
      return x.name === y.name && x.args.length === y.args.length &&
        x.args.every((a, i) => termEqBound(a, y.args[i], bound));
    case 'bot': case 'top': return true;
    case 'not': return eqWith(x.a, y.a, bound);
    case 'all': case 'ex': return eqWith(x.a, y.a, [[x.v, y.v], ...bound]);
    default: return eqWith(x.a, y.a, bound) && eqWith(x.b, y.b, bound);
  }
}

function termEqBound(x, y, bound) {
  if (x.t !== y.t) return false;
  if (x.t === 'v') {
    const i = bound.findIndex(([a]) => a === x.name);
    const j = bound.findIndex(([, b]) => b === y.name);
    if (i === -1 && j === -1) return x.name === y.name;
    return i === j;
  }
  return x.name === y.name && x.args.length === y.args.length &&
    x.args.every((a, k) => termEqBound(a, y.args[k], bound));
}

export const member = (f, list) => list.some(g => equal(f, g));

// ---------- variables and substitution ----------

export function termVars(t, acc = new Set()) {
  if (t.t === 'v') acc.add(t.name);
  else t.args.forEach(a => termVars(a, acc));
  return acc;
}

export function freeVars(f, acc = new Set(), bound = new Set()) {
  switch (f.t) {
    case 'atom':
      f.args.forEach(a => termVars(a).forEach(v => { if (!bound.has(v)) acc.add(v); }));
      break;
    case 'not': freeVars(f.a, acc, bound); break;
    case 'all': case 'ex': freeVars(f.a, acc, new Set([...bound, f.v])); break;
    case 'and': case 'or': case 'imp': freeVars(f.a, acc, bound); freeVars(f.b, acc, bound); break;
  }
  return acc;
}

/** Every variable or constant name used anywhere in f (for picking fresh names). */
export function allNames(f, acc = new Set()) {
  const term = t => { acc.add(t.name); if (t.t === 'f') t.args.forEach(term); };
  switch (f.t) {
    case 'atom': f.args.forEach(term); break;
    case 'not': allNames(f.a, acc); break;
    case 'all': case 'ex': acc.add(f.v); allNames(f.a, acc); break;
    case 'and': case 'or': case 'imp': allNames(f.a, acc); allNames(f.b, acc); break;
  }
  return acc;
}

export function freshName(base, used) {
  const stem = (base || 'x').replace(/\d+$/, '');
  if (!used.has(base)) return base;
  for (let i = 1; ; i++) if (!used.has(stem + i)) return stem + i;
}

function substTerm(t, x, s) {
  if (t.t === 'v') return t.name === x ? s : t;
  const args = t.args.map(a => substTerm(a, x, s));
  return args.every((a, i) => a === t.args[i]) ? t : T.f(t.name, args);
}

/** Capture-avoiding substitution f[s/x]. */
export function subst(f, x, s) {
  switch (f.t) {
    case 'atom': return F.atom(f.name, f.args.map(a => substTerm(a, x, s)));
    case 'bot': case 'top': return f;
    case 'not': return F.not(subst(f.a, x, s));
    case 'all': case 'ex': {
      if (f.v === x) return f;
      const sv = termVars(s);
      if (sv.has(f.v) && freeVars(f.a).has(x)) {
        const used = new Set([...allNames(f), ...sv, x]);
        const nv = freshName(f.v, used);
        return { t: f.t, v: nv, a: subst(subst(f.a, f.v, T.v(nv)), x, s) };
      }
      return { t: f.t, v: f.v, a: subst(f.a, x, s) };
    }
    default: return { t: f.t, a: subst(f.a, x, s), b: subst(f.b, x, s) };
  }
}

/**
 * Finds a term s with body[s/x] = target, or reports that x does not occur
 * (then any term works). Returns { ok, term } .
 */
export function matchInstance(body, x, target) {
  const m = matchVars(body, [x], target);
  return { ok: !!m, term: m ? m.get(x) ?? null : null };
}

/**
 * Matches `pattern` against `target`, where the free variables in `vars` may stand
 * for any terms. Returns a Map var -> term, or null when there is no match.
 */
export function matchVars(pattern, vars, target) {
  const binding = new Map();
  return matchF(pattern, target, new Set(vars), binding, []) ? binding : null;
}

function matchF(p, q, vars, b, bound) {
  if (p.t !== q.t) return false;
  switch (p.t) {
    case 'atom':
      return p.name === q.name && p.args.length === q.args.length &&
        p.args.every((a, i) => matchT(a, q.args[i], vars, b, bound));
    case 'bot': case 'top': return true;
    case 'not': return matchF(p.a, q.a, vars, b, bound);
    case 'all': case 'ex': {
      const inner = new Set([...vars].filter(v => v !== p.v));
      return matchF(p.a, q.a, inner, b, [[p.v, q.v], ...bound]);
    }
    default: return matchF(p.a, q.a, vars, b, bound) && matchF(p.b, q.b, vars, b, bound);
  }
}

function matchT(p, q, vars, b, bound) {
  if (p.t === 'v' && vars.has(p.name) && !bound.some(([a]) => a === p.name)) {
    if ([...termVars(q)].some(v => bound.some(([, bb]) => bb === v))) return false;
    if (!b.has(p.name)) { b.set(p.name, q); return true; }
    return termEqual(b.get(p.name), q);
  }
  if (p.t === 'v') return termEqBound(p, q, bound);
  return q.t === 'f' && p.name === q.name && p.args.length === q.args.length &&
    p.args.every((a, i) => matchT(a, q.args[i], vars, b, bound));
}

/**
 * True when `to` equals `from` with some (possibly none) occurrences of term a
 * replaced by term b - the shape of Leibniz' =E.
 */
export function replacesSome(from, to, a, b) {
  const tm = (p, q) => termEqual(p, q) || (termEqual(p, a) && termEqual(q, b)) ||
    (p.t === 'f' && q.t === 'f' && p.name === q.name && p.args.length === q.args.length &&
      p.args.every((x, i) => tm(x, q.args[i])));
  const fm = (p, q) => {
    if (p.t !== q.t) return false;
    switch (p.t) {
      case 'atom': return p.name === q.name && p.args.length === q.args.length && p.args.every((x, i) => tm(x, q.args[i]));
      case 'bot': case 'top': return true;
      case 'not': return fm(p.a, q.a);
      case 'all': case 'ex': {
        // One fresh name for both bound variables: they may be named differently, and a
        // variable of a or b can then never be confused with a bound one.
        const v = T.v(freshName('v0', new Set([...allNames(p), ...allNames(q), ...termVars(a), ...termVars(b)])));
        return fm(subst(p.a, p.v, v), subst(q.a, q.v, v));
      }
      default: return fm(p.a, q.a) && fm(p.b, q.b);
    }
  };
  return fm(from, to);
}

/** Replaces every occurrence of term a by term b. */
export function replaceAll(f, a, b) {
  const free = new Set([...termVars(a), ...termVars(b)]);
  const tm = t => (termEqual(t, a) ? b : t.t === 'f' ? T.f(t.name, t.args.map(tm)) : t);
  const fm = p => {
    switch (p.t) {
      case 'atom': return F.atom(p.name, p.args.map(tm));
      case 'bot': case 'top': return p;
      case 'not': return F.not(fm(p.a));
      case 'all': case 'ex': return free.has(p.v) ? p : { t: p.t, v: p.v, a: fm(p.a) };
      default: return { t: p.t, a: fm(p.a), b: fm(p.b) };
    }
  };
  return fm(f);
}

/** All terms occurring in f (outermost first, no duplicates). */
export function termsOf(f, acc = []) {
  const add = t => {
    if (!acc.some(x => termEqual(x, t))) acc.push(t);
    if (t.t === 'f') t.args.forEach(add);
  };
  switch (f.t) {
    case 'atom': f.args.forEach(add); break;
    case 'not': termsOf(f.a, acc); break;
    case 'all': case 'ex': termsOf(f.a, acc); break;
    case 'and': case 'or': case 'imp': termsOf(f.a, acc); termsOf(f.b, acc); break;
  }
  return acc;
}

export const hasTerms = f => f.t === 'atom' ? f.args.length > 0 || RELATIONS.has(f.name)
  : f.t === 'not' ? hasTerms(f.a) : isQuant(f) ? true : isBinary(f) ? hasTerms(f.a) || hasTerms(f.b) : false;

// ---------- printing ----------

const SYMBOLS = {
  unicode: { not: '¬', and: ' ∧ ', or: ' ∨ ', imp: ' ⇒ ', bot: '⊥', top: '⊤', all: '∀', ex: '∃' },
  ascii: { not: '~', and: ' /\\ ', or: ' \\/ ', imp: ' -> ', bot: '_|_', top: '⊤', all: '∀', ex: '∃' },
};
const PREC = { imp: 1, or: 2, and: 3, not: 4, all: 4, ex: 4, atom: 5, bot: 5, top: 5 };
const TPREC = { '+': 1, '*': 2 };

export function showTerm(t, ctx = 0) {
  if (t.t === 'v' || !t.args.length) return t.name;
  if (t.num) return String(t.num);
  if ((t.name === '+' || t.name === '*') && t.args.length === 2) {
    const p = TPREC[t.name];
    const s = `${showTerm(t.args[0], p)} ${t.name} ${showTerm(t.args[1], p + 0.5)}`;
    return ctx > p ? `(${s})` : s;
  }
  return `${t.name}(${t.args.map(a => showTerm(a)).join(', ')})`;
}

/**
 * Printing with minimal parentheses: ⇒ is right-associative, ∧ and ∨ left-associative,
 * a quantifier binds tighter than the binary connectives (as in the LogicProof grammar).
 */
export function show(f, notation = 'unicode') {
  const s = SYMBOLS[notation] || SYMBOLS.unicode;
  const go = (f, ctx) => {
    switch (f.t) {
      case 'atom':
        if (RELATIONS.has(f.name) && f.args.length === 2) return `${showTerm(f.args[0])} ${f.name} ${showTerm(f.args[1])}`;
        return f.args.length ? `${f.name}(${f.args.map(a => showTerm(a)).join(', ')})` : f.name;
      case 'bot': return s.bot;
      case 'top': return s.top;
      case 'not':
        if (isEquality(f.a)) return `${showTerm(f.a.args[0])} ≠ ${showTerm(f.a.args[1])}`;
        return s.not + wrapUnary(f.a, go);
      case 'all': case 'ex':
        return `${s[f.t]}${f.v} ${wrapUnary(f.a, go)}`;
      default: {
        const p = PREC[f.t];
        const leftNeeds = PREC[f.a.t] < p || (f.t === 'imp' && f.a.t === 'imp');
        const rightNeeds = PREC[f.b.t] < p || f.b.t === f.t;
        const l = leftNeeds ? `(${go(f.a)})` : go(f.a);
        const r = rightNeeds ? `(${go(f.b)})` : go(f.b);
        return l + s[f.t] + r;
      }
    }
  };
  return go(f);
}

function wrapUnary(a, go) {
  const inner = go(a);
  const needs = isBinary(a) || (a.t === 'atom' && RELATIONS.has(a.name)) || (a.t === 'not' && isEquality(a.a));
  return needs ? `(${inner})` : inner;
}

// ---------- truth tables (propositional only) ----------

export function atoms(f, acc = new Set()) {
  if (f.t === 'atom') acc.add(f.name);
  if (f.a) atoms(f.a, acc);
  if (f.b) atoms(f.b, acc);
  return acc;
}

export function evaluate(f, v) {
  switch (f.t) {
    case 'atom': return !!v[f.name];
    case 'bot': return false;
    case 'top': return true;
    case 'not': return !evaluate(f.a, v);
    case 'and': return evaluate(f.a, v) && evaluate(f.b, v);
    case 'or': return evaluate(f.a, v) || evaluate(f.b, v);
    case 'imp': return !evaluate(f.a, v) || evaluate(f.b, v);
  }
}

/**
 * Classical counterexample to Γ ⊢ φ: a valuation where all of Γ is true and φ is false,
 * or null if there is none. Only for purely propositional sequents; returns null otherwise.
 */
export function counterexample(context, goal) {
  const all = [...context, goal];
  if (all.some(hasTerms)) return null;
  const names = [...all.reduce((s, f) => atoms(f, s), new Set())].sort();
  if (names.length > 16) return null;
  for (let m = 0; m < 1 << names.length; m++) {
    const v = {};
    names.forEach((n, i) => { v[n] = !!(m & (1 << i)); });
    if (context.every(g => evaluate(g, v)) && !evaluate(goal, v)) return v;
  }
  return null;
}

/** True when the formula is propositional (no terms, relations or quantifiers). */
export const isPropositional = f => !hasTerms(f);
