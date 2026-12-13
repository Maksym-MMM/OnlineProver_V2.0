// Proofs built in LogicProof (tests/logicproof/*.json) are written out as the student
// would write them and checked with the data-driven systems in public/systems.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { compileSystem } from '../src/core/systems.js';
import { checkTree, readSequent } from '../src/core/check-tree.js';
import { useData, activeAxioms } from '../src/platform/registry.js';

const json = path => JSON.parse(fs.readFileSync(new URL(path, import.meta.url), 'utf8'));
useData({ systems: [], theories: json('../public/theories.json') });
const sys = id => {
  const { system, errors } = compileSystem(json(`../public/systems/${id}.json`));
  if (errors.length) throw new Error(errors.join('\n'));
  return system;
};
let next = 1;
const messages = r => [...r.byId.values()].flatMap(x => x.messages);

describe('LogicProof Gentzen proofs in the "ndg" system', () => {
  const ndg = sys('ndg');
  const data = json('./logicproof/gentzen.json');
  const toNode = t => {
    const f = t.f.replace(/^\[(.*)\]$/, '$1');
    const rule = /^Ax(\d+)$/.test(t.rule) ? `Q${t.rule.slice(2)}` : t.rule;
    return { id: next++, text: `${t.ctx.join(', ')} ⊢ ${f}`, rule, premises: /^Ax\d+$/.test(t.rule) ? [] : t.premises.map(toNode) };
  };
  for (const proof of data.proofs) {
    it(proof.name, () => {
      const root = toNode(proof.lp);
      if (proof.name.startsWith('R1')) root.premises[1].text = 'x+0=x ⊢ s(x)+0=s(x)';
      const settings = { logic: proof.settings.logic, paradigm: 'classical', theories: proof.settings.theories || {} };
      const task = { goal: readSequent(`⊢ ${proof.goal}`).seq, settings, axioms: activeAxioms(settings) };
      const r = checkTree(root, ndg, task);
      expect(messages(r)).toEqual([]);
      expect(r.solved).toBe(true);
    });
  }

  it('=I does not accept a predicate from Γ (LogicProof proves P(a), P(b) ⊢ a = b)', () => {
    const root = { id: next++, text: 'P(a), P(b) ⊢ a = b', rule: '=I', premises: [
      { id: next++, text: 'P(a), P(b) ⊢ P(a)', rule: 'Ax', premises: [] },
      { id: next++, text: 'P(a), P(b) ⊢ P(b)', rule: 'Ax', premises: [] }] };
    const r = checkTree(root, ndg, { goal: readSequent('P(a), P(b) ⊢ a = b').seq, settings: { logic: 'PL' } });
    expect(r.solved).toBe(false);
  });

  it('∧E1 needs the goal on the left (LogicProof accepts C from B ∧ A)', () => {
    const root = { id: next++, text: 'B ∧ A ⊢ C', rule: '∧E1', premises: [{ id: next++, text: 'B ∧ A ⊢ B ∧ A', rule: 'Ax', premises: [] }] };
    expect(checkTree(root, ndg, { goal: readSequent('B ∧ A ⊢ C').seq, settings: {} }).solved).toBe(false);
  });
});

describe('LogicProof sequent chains in the "lk" system', () => {
  const lk = sys('lk');
  const data = json('./logicproof/sequent.json');
  const NAMES = { negL: '¬l', negR: '¬r', andL1: '∧l1', andL2: '∧l2', andR: '∧r', orL: '∨l', orR1: '∨r1', orR2: '∨r2', impL: '⇒l', impR: '⇒r', wL: 'wl', wR: 'wr', cL: 'cl', cR: 'cr', allL: '∀l', allR: '∀r', exL: '∃l', exR: '∃r', cut: 'cut' };
  const ARITY = { cut: 2, andR: 2, orL: 2, impL: 2 };
  for (const chain of data.chains) {
    it(chain.name, () => {
      const steps = [...chain.steps];
      const build = () => {
        const node = { id: next++, text: '', rule: '', premises: [] };
        if (steps.length) {
          const [id] = steps.shift();
          node.rule = NAMES[id];
          node.premises = Array.from({ length: ARITY[id] || 1 }, () => null);
          node.premises = node.premises.map(() => build());
        }
        return node;
      };
      const root = build();
      const post = n => [...n.premises.flatMap(post), n];
      post(root).forEach((n, i) => { n.text = chain.lp[i].replace(/ \| /g, ', ').replace(/, ⊢, /, ' ⊢ ').replace(/^⊢, /, '⊢ ').replace(/, ⊢$/, ' ⊢'); });
      const r = checkTree(root, lk, { goal: readSequent(root.text).seq, settings: { logic: chain.logic, paradigm: 'classical' } });
      expect([...r.byId.values()].filter(x => x.status === 'error').flatMap(x => x.messages)).toEqual([]);
    });
  }

  it('intuitionistic: ¬¬A ⊢ A cannot go through ⊢ A, ¬A (LogicProof allows it)', () => {
    const top = { id: next++, text: 'A ⊢ A', rule: 'id', premises: [] };
    const mid = { id: next++, text: '⊢ A, ¬A', rule: '¬r', premises: [top] };
    const root = { id: next++, text: '¬¬A ⊢ A', rule: '¬l', premises: [mid] };
    const r = checkTree(root, lk, { goal: readSequent('¬¬A ⊢ A').seq, settings: { paradigm: 'intuitionistic' } });
    expect(r.solved).toBe(false);
    expect(r.byId.get(mid.id).messages.join(' ')).toMatch(/at most 1 formula/);
  });

  it('⊤l and ⊥r work (they do nothing in LogicProof)', () => {
    const root = { id: next++, text: '⊤, A ⊢ A, ⊥', rule: '⊤l', premises: [{ id: next++, text: 'A ⊢ A, ⊥', rule: '⊥r', premises: [{ id: next++, text: 'A ⊢ A', rule: 'id', premises: [] }] }] };
    expect(checkTree(root, lk, { goal: readSequent('⊤, A ⊢ A, ⊥').seq, settings: {} }).solved).toBe(true);
  });
});

import { checkFitch } from '../src/core/check-fitch.js';
import { parseFormula } from '../src/parser/parse.js';

describe('LogicProof Fitch proofs in the "fitch" system', () => {
  const fitch = sys('fitch');
  const data = json('./logicproof/fitch.json');
  const task = goal => {
    const g = readSequent(goal.includes('⊢') ? goal : `⊢ ${goal}`).seq;
    return { goal: g.suc[0], premises: g.ant, settings: { logic: 'PL', paradigm: 'classical' }, axioms: [] };
  };
  const toLines = rows => rows.map(([d, f, just]) => ({
    id: next++, depth: d, text: /^[a-z]$/.test(f) ? `[${f}]` : f,
    just: just.replace(/^= ?E/, '=E').replace(/^= ?I/, '=I').replace(/^(∧E|⊥E),/, '$1').replace(/^∨I,/, '∨I'),
  }));
  for (const proof of data.proofs) {
    it(proof.name, () => {
      const r = checkFitch(toLines(proof.lp), fitch, task(proof.goal));
      expect([...r.byId.values()].flatMap(x => x.messages)).toEqual([]);
      expect(r.solved).toBe(true);
    });
  }
  for (const bug of data.lpBugs.filter(b => b.lp)) {
    it(`rejects ${bug.goal} (${bug.rule})`, () => {
      const lines = toLines(bug.lp);
      if (bug.rule === '∃E') lines[1].text = '[c] Q';
      expect(checkFitch(lines, fitch, task(bug.goal)).solved).toBe(false);
    });
  }
  it('¬E, ¬¬E and C work with double negations (they fail in LogicProof)', () => {
    const lines = [
      { id: next++, depth: 0, text: '¬¬A', just: 'Premise' },
      { id: next++, depth: 1, text: '¬A', just: 'Assumption' },
      { id: next++, depth: 1, text: '⊥', just: '¬E 2, 1' },
      { id: next++, depth: 0, text: 'A', just: 'C 2-3' },
    ];
    const r = checkFitch(lines, fitch, task('¬¬A ⊢ A'));
    expect([...r.byId.values()].flatMap(x => x.messages)).toEqual([]);
    expect(r.solved).toBe(true);
    expect(parseFormula('A')).toBeTruthy();
  });
});
