import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { parseFormula as rawParse } from '../src/parser/parse.js';
import { toLogicSymbols } from '../src/core/symbols.js';
const parseFormula = t => rawParse(toLogicSymbols(t));
import { counterexample, isPropositional, show, equal } from '../src/core/formula.js';
import { compileSystem } from '../src/core/systems.js';
import { parseGoal, asFormula } from '../src/core/goal.js';
import { checkTree } from '../src/core/check-tree.js';
import { useData, activeAxioms, getSystem } from '../src/platform/registry.js';

const read = p => JSON.parse(fs.readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8'));
const ids = read('systems/index.json');
const systems = ids.map(id => read(`systems/${id}.json`));
const worlds = read('worlds.json');
useData({ systems, theories: read('theories.json'), worlds });
const levels = worlds.worlds.flatMap(w => w.levels.map(l => ({ world: w.id, ...l })));

/** A level can be published: its system exists, its goal can be read there and is not refutable. */
function checkLevel(l) {
  const system = getSystem(l.settings.system);
  expect(system).toBeTruthy();
  const { ant, suc } = parseGoal(l.goal, system, l.settings);
  if (l.settings.logic === 'VL') expect([...ant, ...suc].every(isPropositional)).toBe(true);
  expect(counterexample(ant, asFormula(suc))).toBeNull();
}

describe('data files', () => {
  it.each(ids)('system %s compiles', id => {
    expect(compileSystem(read(`systems/${id}.json`)).errors).toEqual([]);
  });

  it('level ids are unique', () => {
    const all = levels.map(l => l.id);
    expect(new Set(all).size).toBe(all.length);
  });

  it.each(levels.map(l => [l.id, l]))('%s: goal parses, fits its mode and its system exists', (_id, l) => {
    checkLevel(l);
  });

  it('a sequent may have any number of formulas on the right, if it is valid', () => {
    const level = (goal, system = 'lk', paradigm = 'classical') => () => checkLevel({ goal, settings: { system, logic: 'VL', paradigm } });
    expect(level('¬(A ∧ B) ⊢ ¬A, ¬B')).not.toThrow();
    expect(level('A, ¬A ⊢ ')).not.toThrow();
    expect(level('A ⊢ B, C')).toThrow();
    expect(level('A ⊢ ')).toThrow();
    expect(level('A ⊢ A, B', 'lk', 'intuitionistic')).toThrow();
    expect(level('A ⊢ A, B', 'nd')).toThrow();
  });
});

describe('parser', () => {
  it('reads OnlineProver ASCII notation', () => {
    expect(show(parseFormula('((A -> B) /\\ (A -> C)) -> (A -> B /\\ C)'))).toBe('(A ⇒ B) ∧ (A ⇒ C) ⇒ (A ⇒ B ∧ C)');
    expect(show(parseFormula('~(A \\/ B)'))).toBe('¬(A ∨ B)');
  });
  it('round-trips through show', () => {
    for (const s of ['(A ⇒ B) ⇒ C', 'A ⇒ B ⇒ C', 'A ∧ (B ∧ C)', '¬¬A', '∀x ∃y R(x, y)']) {
      const f = parseFormula(s);
      expect(equal(parseFormula(show(f)), f)).toBe(true);
    }
  });
});

describe('course exercises written as students would', () => {
  let n = 1;
  const N = (text, rule = '', premises = []) => ({ id: n++, text, rule, premises });
  const settings = { logic: 'PL', paradigm: 'classical', theories: { robinson: true } };
  const task = goal => ({ goal: parseFormula(goal), premises: [], settings, axioms: activeAxioms(settings) });

  it('Q ⊢ 1 + 2 = 3 in natural deduction', () => {
    const root = N('s(0) + s(s(0)) = s(s(s(0)))', '=E', [
      N('s(0) + 0 = s(0)', 'Q4'),
      N('s(0) + s(s(0)) = s(s(s(0) + 0))', '=E', [
        N('s(0) + s(0) = s(s(0) + 0)', 'Q5'),
        N('s(0) + s(s(0)) = s(s(0) + s(0))', 'Q5')])]);
    const r = checkTree(root, getSystem('nd'), task('s(0) + s(s(0)) = s(s(s(0)))'));
    expect([...r.byId.values()].flatMap(x => x.messages)).toEqual([]);
    expect(r.solved).toBe(true);
  });

  it('Q ⊢ 1 ≠ 2 in natural deduction', () => {
    const root = N('s(0) ≠ s(s(0))', '¬I [h]', [N('⊥', '¬E', [N('¬(0 = s(0))', 'Q2'), N('0 = s(0)', '⇒E', [N('s(0) = s(s(0)) ⇒ 0 = s(0)', 'Q1'), N('s(0) = s(s(0))', 'h')])])]);
    const r = checkTree(root, getSystem('nd'), task('s(0) ≠ s(s(0))'));
    expect([...r.byId.values()].flatMap(x => x.messages)).toEqual([]);
    expect(r.solved).toBe(true);
  });
});

describe('new levels for every system', async () => {
  const { readSequent, readFormula } = await import('../src/core/check-tree.js');
  const { checkFitch } = await import('../src/core/check-fitch.js');
  let n = 1000;
  const N = (text, rule = '', premises = []) => ({ id: n++, text, rule, premises });
  it('ng-2 in ndg: A, A ⇒ B ⊢ B', () => {
    const root = N('A, A -> B |- B', '->E', [N('A, A -> B |- A', 'Ax'), N('A, A -> B |- A -> B', 'Ax')]);
    expect(checkTree(root, getSystem('ndg'), { goal: readSequent('A, A -> B |- B').seq, settings: { logic: 'VL' } }).solved).toBe(true);
  });
  it('sx-2 in lk: A, A ⇒ B ⊢ B', () => {
    const root = N('A, A -> B |- B', '->l', [N('A |- B, A', 'id'), N('A, B |- B', 'id')]);
    expect(checkTree(root, getSystem('lk'), { goal: readSequent('A, A -> B |- B').seq, settings: { logic: 'VL' } }).solved).toBe(true);
  });
  it('fn-1 in Fitch, intuitionistic: A ⊢ ¬¬A', () => {
    const L = (depth, text, just) => ({ id: n++, depth, text, just });
    const lines = [L(0, 'A', 'Premise'), L(1, '~A', 'Assumption'), L(1, '_|_', '~E 1, 2'), L(0, '~~A', '~I 2-3')];
    const r = checkFitch(lines, getSystem('fitch'), { goal: readFormula('~~A').f, premises: [readFormula('A').f], settings: { logic: 'VL', paradigm: 'intuitionistic' }, axioms: [] });
    expect([...r.byId.values()].flatMap(x => x.messages)).toEqual([]);
    expect(r.solved).toBe(true);
  });
});
