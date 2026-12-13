// Every rule of every LogicProof system, compared with ours. tests/logicproof/rules.json holds
// single steps read from the deployed LogicProof; docs/logicproof-comparison.md explains the
// places where the two differ on purpose.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { compileSystem, rulesNamed } from '../src/core/systems.js';
import { checkTree, readFormula } from '../src/core/check-tree.js';
import { checkFitch } from '../src/core/check-fitch.js';
import { parseGoal } from '../src/core/goal.js';
import { show } from '../src/core/formula.js';
import { useData, activeAxioms } from '../src/platform/registry.js';

const json = path => JSON.parse(fs.readFileSync(new URL(path, import.meta.url), 'utf8'));
useData({ systems: [], theories: json('../public/theories.json') });
const sys = id => compileSystem(json(`../public/systems/${id}.json`)).system;
const OURS = { gentzen: sys('ndg'), fitch: sys('fitch'), sequent: sys('lk') };
const nd = sys('nd');
const lp = json('./logicproof/rules.json');
const ALL = { logic: 'PL', paradigm: 'classical', theories: { robinson: true, order: true } };
const messages = r => [...r.byId.values()].flatMap(x => x.messages);
let next = 1;
const N = (text, rule = '', premises = []) => ({ id: next++, text, rule, premises });

const step = (system, [rule, conclusion, premises], settings = ALL) => {
  const root = N(conclusion, rule, premises.map(p => N(p)));
  return checkTree(root, system, { goal: null, settings, axioms: [] }).byId.get(root.id);
};

describe('one step of every rule', () => {
  it.each(lp.gentzen)('Gentzen %s: %s', (...s) => expect(step(OURS.gentzen, s).messages).toEqual([]));
  it.each(lp.sequent)('sequent %s: %s', (...s) => expect(step(OURS.sequent, s).messages).toEqual([]));
  it.each(lp.shownOnTheCards)('sequent %s as on the card: %s', (...s) => expect(step(OURS.sequent, s).messages).toEqual([]));
  it.each(lp.intuitionistic)('LJ %s: %s', (...s) => expect(step(OURS.sequent, s, { ...ALL, paradigm: 'intuitionistic' }).messages).toEqual([]));
  it.each(lp.sequentRefused)('sequent %s refuses %s', (...s) => expect(step(OURS.sequent, s).status).toBe('error'));
});

describe('the same rules under the same names', () => {
  for (const [name, system] of Object.entries(OURS)) {
    const allowed = settings => lp.ruleNames[name].filter(r => rulesNamed(system, r, settings).allowed.length);
    it(`${name}: all rules`, () => expect(allowed(ALL)).toEqual(lp.ruleNames[name]));
    it(`${name}: intuitionistic`, () => {
      expect(allowed({ ...ALL, paradigm: 'intuitionistic' })).toEqual(lp.ruleNames[name].filter(r => !lp.classicalOnly[name].includes(r)));
    });
    it(`${name}: propositional`, () => {
      expect(allowed({ logic: 'VL', paradigm: 'classical' })).toEqual(lp.ruleNames[name].filter(r => !lp.hiddenInPropositional[name].includes(r)));
    });
  }
});

describe('Fitch', () => {
  const run = ({ goal, lp: rows, theories }) => {
    const settings = { ...ALL, theories: theories || {} };
    const { ant, suc } = parseGoal(goal, OURS.fitch, settings);
    const lines = rows.map(([depth, text, just]) => ({ id: next++, depth, text, just }));
    return checkFitch(lines, OURS.fitch, { goal: suc[0], premises: ant, settings, axioms: activeAxioms(settings) });
  };
  // Written exactly as LogicProof prints them, e.g. "∧E, 1", "= I", "Axiom 4", a line "c" for ∀I.
  it.each([...lp.fitch, ...lp.fitchOnTheCards].map(p => [p.goal, p]))('%s', (_g, p) => {
    const r = run(p);
    expect(messages(r)).toEqual([]);
    expect(r.solved).toBe(true);
  });
  it('a line "c" names the variable only while nothing uses it as an assumption', () => {
    expect(run({ goal: '∀x c', lp: [[1, 'c', 'Assumption'], [1, 'c', 'R 1'], [0, '∀x c', '∀I 1-2']] }).solved).toBe(false);
    expect(run({ goal: '¬c ⊢ ∀x P(x)', lp: [[0, '¬c', 'Premise'], [1, 'c', 'Assumption'], [1, '⊥', '¬E 2, 1'], [1, 'P(c)', '⊥E 3'], [0, '∀x P(x)', '∀I 2-4']] }).solved).toBe(false);
    expect(run({ goal: 'P(c) ⊢ ∀x P(x)', lp: [[0, 'P(c)', 'Premise'], [1, 'c', 'Assumption'], [1, 'P(c)', 'R 1'], [0, '∀x P(x)', '∀I 2-3']] }).solved).toBe(false);
  });
});

describe('axioms of the theories', () => {
  const axioms = activeAxioms(ALL);
  const proves = (f, rule, system) => checkTree(N(system.kind === 'tree' ? f : `⊢ ${f}`, rule), system, { goal: null, settings: ALL, axioms }).solved;
  it.each(lp.axioms)('%s is Ax%i', (f, n) => {
    const ours = n <= 7 ? `Q${n}` : `O${n - 7}`;
    for (const system of [OURS.gentzen, nd]) {
      expect(proves(f, `Ax${n}`, system)).toBe(true);
      expect(proves(f, ours, system)).toBe(true);
    }
    const others = axioms.filter(a => !a.names.includes(`Ax${n}`));
    expect(others.filter(a => proves(f, a.label, nd)).map(a => a.label)).toEqual([]);
  });
  it('Ax closes an axiom, not its instance', () => {
    for (const f of lp.axiomByAx) expect(proves(f, 'Ax', OURS.gentzen)).toBe(true);
    expect(proves('a+0=a', 'Ax', OURS.gentzen)).toBe(false);
  });
  it('close to an axiom, but not one', () => {
    for (const [f, n] of [['0+a=a', 4], ['a+0=b', 4], ['1=0⇒0=0', 1], ['a≠0⇒∃y(b=s(y))', 3], ['a+2=s(a+2)', 5], ['a<b∧c<b⇒a<c', 9], ['a<b∨a=b', 10], ['a<b⇒a+c<b+a', 11], ['0=s(a)', 2]]) {
      expect(proves(f, `Ax${n}`, nd), f).toBe(false);
    }
  });
  it('numbers are terms: 2 is s(s(0))', () => {
    expect(proves('2 = s(1)', '=I', nd)).toBe(true);
    expect(proves('2 = s(s(0))', '=I', nd)).toBe(true);
    expect(proves('s0 = 1', '=I', nd)).toBe(true);
    expect(proves('2 = 3', '=I', nd)).toBe(false);
    expect(show(readFormula('P(2)').f)).toBe('P(2)');
  });
});

describe('goals', () => {
  for (const [name, list] of Object.entries(lp.examples)) {
    it.each(list)(`${name} opens %s`, g => expect(() => parseGoal(g, OURS[name], ALL)).not.toThrow());
  }
  for (const [name, list] of Object.entries(lp.refusedGoals)) {
    it.each(list)(`${name} refuses %s`, g => expect(() => parseGoal(g, OURS[name], ALL)).toThrow());
  }
  it('any number of formulas on the right of a sequent can be proved', () => {
    const prove = root => checkTree(root, OURS.sequent, { goal: parseGoal(root.text, OURS.sequent, ALL), settings: ALL }).solved;
    expect(prove(N('A, ~A |- ', '~l', [N('A |- A', 'id')]))).toBe(true);
    expect(prove(N('~(A /\\ B) |- ~A, ~B', '~r', [N('~(A /\\ B), B |- ~A', '~r', [N('~(A /\\ B), B, A |- ', '~l', [
      N('A, B |- A /\\ B', '/\\r', [N('A, B |- A', 'id'), N('A, B |- B', 'id')])])])]))).toBe(true);
  });
  it('LJ has at most one', () => {
    expect(() => parseGoal('A |- B, C', OURS.sequent, { ...ALL, paradigm: 'intuitionistic' })).toThrow(/at most 1/);
  });
});

describe('a new constant is as good as a new variable', () => {
  it('∀I and ∀r', () => {
    expect(step(OURS.sequent, ['∀r', 'C ⊢ ∀x P(x)', ['C ⊢ P(A)']]).messages).toEqual([]);
    expect(step(OURS.sequent, ['∀r', 'P(A) ⊢ ∀x P(x)', ['P(A) ⊢ P(A)']]).status).toBe('error');
    expect(step(OURS.sequent, ['∀r', 'C ⊢ ∀x P(x)', ['C ⊢ P(0)']]).status).toBe('error');
    expect(step(OURS.sequent, ['∀r', 'C ⊢ ∀x P(x)', ['C ⊢ P(s(a))']]).status).toBe('error');
  });
});

// LogicProof's Gentzen proofs, rewritten as trees with labelled assumptions: the context Γ of a
// line becomes the labels below it. So the rules of "nd" are checked on the same proofs.
describe('LogicProof Gentzen proofs in the "nd" system', () => {
  const data = json('./logicproof/gentzen.json');
  const clean = t => t.replace(/^\[(.*)\]$/, '$1');
  const usesLeibnizI = t => t.rule === '=I' || t.premises.some(usesLeibnizI);
  const convert = (t, labels) => {
    const f = clean(t.f);
    if (t.rule === 'Ax') return N(f, labels.get(f) ?? 'Ax?');
    if (/^Ax\d+$/.test(t.rule)) return N(f, t.rule);
    const rule = rulesNamed(nd, t.rule === '⊥E1' ? '⊥E' : t.rule, ALL).allowed[0];
    const names = [];
    const premises = t.premises.map((p, i) => {
      const below = new Map(labels);
      if (rule.premises[i].assume) {
        const label = `h${next++}`;
        names.push(`[${label}]`);
        p.ctx.map(clean).filter(h => !t.ctx.map(clean).includes(h)).forEach(h => below.set(h, label));
      }
      return convert(p, below);
    });
    return N(f, [rule.name, ...names].join(' '), premises);
  };
  for (const proof of data.proofs.filter(p => !usesLeibnizI(p.lp))) {
    it(proof.name, () => {
      const settings = { logic: proof.settings.logic, paradigm: 'classical', theories: proof.settings.theories || {} };
      const root = convert(proof.lp, new Map());
      const r = checkTree(root, nd, { goal: readFormula(proof.goal).f, premises: [], settings, axioms: activeAxioms(settings) });
      expect(messages(r)).toEqual([]);
      expect(r.solved).toBe(true);
    });
  }
});
