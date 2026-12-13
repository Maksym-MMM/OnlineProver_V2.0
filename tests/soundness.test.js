// The logic itself: wrong proofs that must be refused, right ones that must be accepted,
// and every propositional rule compared with truth tables.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { compileSystem, ruleAllowed } from '../src/core/systems.js';
import { checkTree, readFormula, readSequent } from '../src/core/check-tree.js';
import { checkFitch } from '../src/core/check-fitch.js';
import { evaluate } from '../src/core/formula.js';

const sys = id => compileSystem(JSON.parse(fs.readFileSync(new URL(`../public/systems/${id}.json`, import.meta.url), 'utf8'))).system;
const nd = sys('nd'), ndg = sys('ndg'), lk = sys('lk'), fitch = sys('fitch');
let id = 1;
const N = (text, rule = '', premises = []) => ({ id: id++, text, rule, premises });
const L = (depth, text, just) => ({ id: id++, depth, text, just });
const S = { logic: 'PL', paradigm: 'classical', theories: {} };
const task = (g, prem = []) => ({ goal: readFormula(g).f, premises: prem.map(p => readFormula(p).f), settings: S, axioms: [] });
const solvedNd = (root, prem = []) => checkTree(root, nd, task(root.text, prem)).solved;
const solvedSeq = (root, system) => checkTree(root, system, { goal: readSequent(root.text).seq, settings: S }).solved;
const solvedFitch = (lines, goal, prem = []) => checkFitch(lines, fitch, task(goal, prem)).solved;

describe('P(c) ⇒ ∀x P(x) has no proof', () => {
  const goal = 'P(c) -> forall x P(x)';
  it.each(['a', '1', 'A', 'x1', 'LEM', 'Premise'])('label [%s]', l => {
    expect(solvedNd(N(goal, `->I [${l}]`, [N('forall x P(x)', '∀I', [N('P(c)', l)])]))).toBe(false);
  });
  it('a label above the first premise of ∨E belongs to a rule below', () => {
    expect(solvedNd(N(goal, '->I [a]', [N('forall x P(x)', '∀I', [
      N('P(c)', '∨E [a] [b]', [N('P(c) \\/ P(c)', '∨I1', [N('P(c)', 'a')]), N('P(c)', 'a'), N('P(c)', 'b')])])]))).toBe(false);
  });
  it('∃E reuses the label for a formula that does not fit', () => {
    expect(solvedNd(N(goal, '->I [a]', [N('forall x P(x)', '∀I', [
      N('P(c)', '∃E [a]', [N('exists x Q(x)', 'Premise'), N('P(c)', 'a')])])]), ['exists x Q(x)'])).toBe(false);
  });
  it('Fitch', () => {
    expect(solvedFitch([L(1, 'P(c)', 'Assumption'), L(2, '[c]', 'Assumption'), L(2, 'P(c)', 'R 1'), L(1, 'forall x P(x)', '∀I 2-3'), L(0, goal, '->I 1-4')], goal)).toBe(false);
  });
});

describe('other wrong quantifier steps', () => {
  it('the variable of ∃E leaves its scope', () => {
    expect(solvedNd(N('P(c)', '∃E [u]', [N('exists x P(x)', 'Premise'), N('P(c)', 'u')]), ['exists x P(x)'])).toBe(false);
    expect(solvedNd(N('exists x R(x,x)', '∃E [u]', [N('exists x R(x,a)', 'Premise'), N('exists x R(x,x)', '∃I', [N('R(a,a)', 'u')])]), ['exists x R(x,a)'])).toBe(false);
    expect(solvedFitch([L(0, 'exists x P(x)', 'Premise'), L(1, '[c] P(c)', 'Assumption'), L(0, 'P(c)', '∃E 1, 2-2')], 'P(c)', ['exists x P(x)'])).toBe(false);
    expect(solvedSeq(N('exists x P(x), Q(c) |- P(c)', '∃l', [N('P(c), Q(c) |- P(c)', 'id')]), lk)).toBe(false);
  });
  it('capture: ∀x ∃y R(x, y) does not give ∃y R(y, y)', () => {
    expect(solvedNd(N('exists y R(y,y)', '∀E', [N('forall x exists y R(x,y)', 'Premise')]), ['forall x exists y R(x,y)'])).toBe(false);
  });
  it('=E does not touch bound variables', () => {
    expect(solvedNd(N('forall x P(b)', '=E', [N('x = b', 'Premise'), N('forall x P(x)', 'Premise')]), ['x = b', 'forall x P(x)'])).toBe(false);
    expect(solvedNd(N('exists b R(b,b)', '=E', [N('a = b', 'Premise'), N('exists b R(b,a)', 'Premise')]), ['a = b', 'exists b R(b,a)'])).toBe(false);
  });
});

describe('right proofs that were refused before', () => {
  it('∃E on a quantifier that binds nothing', () => {
    expect(solvedNd(N('Q', '∃E [u]', [N('exists x Q', 'Premise'), N('Q', 'u')]), ['exists x Q'])).toBe(true);
  });
  it('∃E: assumptions of the first premise may mention the variable', () => {
    const prem = ['P(c) -> exists x Q(x)', 'P(c)'];
    expect(solvedNd(N('exists x Q(x)', '∃E [u]', [
      N('exists x Q(x)', '->E', [N(prem[0], 'Premise'), N(prem[1], 'Premise')]),
      N('exists x Q(x)', '∃I', [N('Q(c)', 'u')])]), prem)).toBe(true);
  });
  it('∃E: the same label used again further up', () => {
    const c = '(P(d) -> P(d)) /\\ exists x P(x)';
    expect(solvedNd(N(c, '∃E [u]', [N('exists x P(x)', 'Premise'),
      N(c, '∧I', [N('P(d) -> P(d)', '->I [u]', [N('P(d)', 'u')]), N('exists x P(x)', '∃I', [N('P(c)', 'u')])])]), ['exists x P(x)'])).toBe(true);
  });
  it('=E with a renamed bound variable', () => {
    expect(solvedNd(N('exists z R(z,b)', '=E', [N('a = b', 'Premise'), N('exists y R(y,a)', 'Premise')]), ['a = b', 'exists y R(y,a)'])).toBe(true);
  });
  it('Fitch: two boxes beside each other may both start with [c]', () => {
    const prem = ['forall x P(x)', 'forall x Q(x)'], goal = 'forall x P(x) /\\ forall x Q(x)';
    expect(solvedFitch([L(0, prem[0], 'Premise'), L(0, prem[1], 'Premise'),
      L(1, '[c]', 'Assumption'), L(1, 'P(c)', '∀E 1'), L(0, prem[0], '∀I 3-4'),
      L(1, '[c]', 'Assumption'), L(1, 'Q(c)', '∀E 2'), L(0, prem[1], '∀I 6-7'), L(0, goal, '∧I 5, 8')], goal, prem)).toBe(true);
  });
  it('Fitch has ⊤I', () => expect(solvedFitch([L(0, '⊤', '⊤I')], '⊤')).toBe(true));
  it('Γ is a set in natural deduction with contexts, but not in the sequent calculus', () => {
    expect(solvedSeq(N('A |- A -> A', '->I', [N('A |- A', 'Ax')]), ndg)).toBe(true);
    expect(solvedSeq(N('|- A -> A', '->I', [N('A, A |- A', 'Ax')]), ndg)).toBe(true);
    expect(solvedSeq(N('|- A -> B', '->I', [N('A, B |- B', 'Ax')]), ndg)).toBe(false);
    expect(solvedSeq(N('A |- A -> A', '⇒r', [N('A |- A', 'id')]), lk)).toBe(false);
  });
});

// ---------- rules against truth tables ----------

const POOL = ['A', 'B', '⊥', '⊤', '¬A', '¬B', '¬¬A', 'A ∧ B', 'A ∨ B', 'A ⇒ B', 'A ∨ ¬A', 'B ⇒ A'];
// Small fixed generator, so that a failure can be repeated.
let seed = 12345;
const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
const pick = list => list[rnd(list.length)];
const some = max => Array.from({ length: rnd(max + 1) }, () => pick(POOL));
const PROP = { logic: 'VL', paradigm: 'classical' };

/** Fills a schema such as "Γ, A ⊢ Δ" from a random choice of A, B, C, Γ, Δ. */
function instance(text, env) {
  const part = side => side.split(',').map(x => x.trim()).filter(Boolean).flatMap(x => {
    if (Array.isArray(env[x])) return env[x];
    return [x.replace(/[ABC]/g, ch => `(${env[ch]})`)];
  });
  const [l, r] = text.split('⊢');
  return { ant: part(l), suc: part(r ?? '') };
}
const truth = (t, m) => evaluate(readFormula(t).f, { A: !!(m & 1), B: !!(m & 2) });
const holds = (s, m) => !s.ant.every(t => truth(t, m)) || s.suc.some(t => truth(t, m));
const text = s => `${s.ant.join(', ')} ⊢ ${s.suc.join(', ')}`;

describe('every accepted propositional step is sound, every instance of a rule is accepted', () => {
  for (const [name, system] of [['ndg', ndg], ['lk', lk]]) {
    it(name, () => {
      let accepted = 0;
      for (const rule of system.rules.filter(r => ruleAllowed(r, PROP))) {
        for (let k = 0; k < 150; k++) {
          const env = { A: pick(POOL), B: pick(POOL), C: pick(POOL), 'Γ': some(2), 'Δ': some(2), 'Λ': some(1), 'Σ': some(1) };
          const good = { c: instance(rule.source.conclusion, env), p: rule.source.premises.map(p => instance(p, env)) };
          const step = (c, p) => {
            const node = N(text(c), rule.name, p.map(x => N(text(x))));
            return checkTree(node, system, { goal: null, settings: PROP }).byId.get(node.id).status === 'ok';
          };
          expect(step(good.c, good.p), `${rule.name}: ${good.p.map(text).join(' ; ')} / ${text(good.c)}`).toBe(true);
          // Change one formula somewhere: if the step is still accepted, it must be sound.
          const bad = JSON.parse(JSON.stringify(good));
          const seqs = [bad.c, ...bad.p].flatMap(s => [s.ant, s.suc]).filter(s => s.length);
          const side = pick(seqs);
          side[rnd(side.length)] = pick(POOL);
          if (!step(bad.c, bad.p)) continue;
          accepted++;
          for (let m = 0; m < 4; m++) {
            expect(!bad.p.every(s => holds(s, m)) || holds(bad.c, m), `${rule.name}: ${bad.p.map(text).join(' ; ')} / ${text(bad.c)}`).toBe(true);
          }
        }
      }
      expect(accepted).toBeGreaterThan(0);
    });
  }

  it('nd and fitch', () => {
    let accepted = 0;
    const under = (a, b, m) => !truth(a, m) || truth(b, m); // b proved from the assumption a
    for (let k = 0; k < 40000; k++) {
      const c = pick(POOL), x = pick(POOL), y = pick(POOL), z = pick(POOL), a = pick(POOL), b = pick(POOL);
      const ndRule = pick(nd.rules.filter(r => ruleAllowed(r, PROP)));
      const texts = [x, y, z].slice(0, ndRule.premises.length);
      const lab = ['p', 'q'].slice(0, ndRule.labels);
      let used = 0;
      // Above a premise that may use an assumption: that assumption joined with an open formula.
      const as = [a, b];
      const node = N(c, `${ndRule.name}${lab.map(l => ` [${l}]`).join('')}`, texts.map((t, i) => (ndRule.premises[i].assume
        ? N(t, '∧E1', [N(`(${t}) ∧ (${as[used]})`, '∧I', [N(t), N(as[used], lab[used++])])]) : N(t))));
      const r = checkTree(node, nd, { goal: null, settings: PROP });
      const leafError = [...r.byId.values()].some(v => v.status === 'error');
      if (leafError) continue;
      accepted++;
      for (let m = 0; m < 4; m++) {
        let u = 0;
        const premises = texts.every((t, i) => (ndRule.premises[i].assume ? under(as[u++], t, m) : truth(t, m)));
        expect(!premises || truth(c, m), `${ndRule.name}: ${texts.join(' ; ')} / ${c}`).toBe(true);
      }
    }
    for (let k = 0; k < 40000; k++) {
      const rule = pick(fitch.rules.filter(r => ruleAllowed(r, PROP)));
      const c = pick(POOL), lines = [], cites = [], claims = [];
      for (const ref of rule.refs) {
        const n = lines.length + 1;
        if (ref.line) { const t = pick(POOL); lines.push(L(0, t, 'Premise')); cites.push(`${n}`); claims.push(m => truth(t, m)); } else {
          const a = pick(POOL), t = pick(POOL);
          lines.push(L(1, a, 'Assumption'), L(1, t, '⊥E 99')); // the last line of the box is not checked here
          cites.push(`${n}-${n + 1}`);
          claims.push(m => under(a, t, m));
        }
      }
      const last = L(0, c, `${rule.name} ${cites.join(', ')}`);
      const r = checkFitch([...lines, last], fitch, { goal: null, premises: [], settings: PROP });
      if (r.byId.get(last.id).status === 'error') continue;
      accepted++;
      for (let m = 0; m < 4; m++) expect(!claims.every(f => f(m)) || truth(c, m), `${rule.name}: ${lines.map(l => l.text).join(' ; ')} / ${c}`).toBe(true);
    }
    expect(accepted).toBeGreaterThan(500);
  });
});

