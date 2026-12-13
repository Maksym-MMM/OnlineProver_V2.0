import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { compileSystem } from '../src/core/systems.js';
import { checkTree } from '../src/core/check-tree.js';
import { parseFormula } from '../src/parser/parse.js';

const load = id => JSON.parse(fs.readFileSync(new URL(`../public/systems/${id}.json`, import.meta.url), 'utf8'));
let next = 1;
const N = (text, rule = '', premises = []) => ({ id: next++, text, rule, premises });

describe('natural deduction system', () => {
  const { system, errors } = compileSystem(load('nd'));
  it('compiles', () => expect(errors).toEqual([]));
  const task = (goal, settings = {}) => ({ goal: parseFormula(goal), premises: [], settings: { logic: 'PL', paradigm: 'classical', ...settings }, axioms: [] });

  it('accepts the onlineprover example 1', () => {
    const root = N('((A -> B) /\\ (A -> C)) -> (A -> B /\\ C)', '->I [a]', [
      N('A -> B /\\ C', '->I [b]', [
        N('B /\\ C', '/\\I', [
          N('B', '->E', [N('A -> B', '/\\E1', [N('(A -> B) /\\ (A -> C)', 'a')]), N('A', 'b')]),
          N('C', '->E', [N('A -> C', '/\\E2', [N('(A -> B) /\\ (A -> C)', 'a')]), N('A', 'b')]),
        ]),
      ]),
    ]);
    const r = checkTree(root, system, task('((A -> B) /\\ (A -> C)) -> (A -> B /\\ C)'));
    expect([...r.byId.values()].flatMap(x => x.messages)).toEqual([]);
    expect(r.solved).toBe(true);
  });

  it('reports a wrong premise without telling what it should be', () => {
    const root = N('A -> B /\\ C', '->I [a]', [N('B')]);
    const r = checkTree(root, system, task('A -> B /\\ C'));
    expect(r.byId.get(root.id).messages[0]).toBe('This step is not a correct use of ⇒I');
  });

  it('reports syntax errors and open goals', () => {
    const bad = N('A -> ');
    const root = N('A -> A', '->I [a]', [bad]);
    const r = checkTree(root, system, task('A -> A'));
    expect(r.byId.get(bad.id).messages[0]).toMatch(/Syntax error/);
    const open = N('A');
    const r2 = checkTree(N('A -> A', '->I [a]', [open]), system, task('A -> A'));
    expect(r2.byId.get(open.id).status).toBe('open');
    expect(r2.solved).toBe(false);
  });

  it('checks labels', () => {
    const leaf = N('B', 'a');
    const r = checkTree(N('A -> B', '->I [a]', [leaf]), system, task('A -> B'));
    expect(r.byId.get(leaf.id).messages[0]).toBe('The label a stands for a different formula');
    const leaf2 = N('A', 'c');
    const r2 = checkTree(N('A -> A', '->I [a]', [leaf2]), system, task('A -> A'));
    expect(r2.byId.get(leaf2.id).messages[0]).toMatch(/not an assumption that can be used here/);
  });

  it('blocks classical rules in intuitionistic tasks', () => {
    const root = N('A \\/ ~A', 'LEM');
    expect(checkTree(root, system, task('A \\/ ~A')).solved).toBe(true);
    const r = checkTree(N('A \\/ ~A', 'LEM'), system, task('A \\/ ~A', { paradigm: 'intuitionistic' }));
    expect([...r.byId.values()][0].messages[0]).toMatch(/not allowed/);
  });

  it('checks the eigenvariable of ∀I and ∃E', () => {
    const ok = N('forall x P(x) -> forall y P(y)', '->I [h]', [N('forall y P(y)', '∀I', [N('P(c)', '∀E', [N('forall x P(x)', 'h')])])]);
    expect(checkTree(ok, system, task('forall x P(x) -> forall y P(y)')).solved).toBe(true);
    const bad = N('P(c) -> forall x P(x)', '->I [h]', [N('forall x P(x)', '∀I', [N('P(c)', 'h')])]);
    const r = checkTree(bad, system, task('P(c) -> forall x P(x)'));
    expect(r.solved).toBe(false);
    expect([...r.byId.values()].flatMap(x => x.messages).join(' ')).toMatch(/fresh/);
    const ex = N('exists x P(x) -> Q', '->I [h]', [N('Q', '∃E [u]', [N('exists x P(x)', 'h'), N('Q', 'u')])]);
    expect(checkTree(ex, system, task('exists x P(x) -> Q')).solved).toBe(false);
    const ex2 = N('exists x P(x) -> exists y P(y)', '->I [h]', [N('exists y P(y)', '∃E [u]', [N('exists x P(x)', 'h'), N('exists y P(y)', '∃I', [N('P(c)', 'u')])])]);
    expect(checkTree(ex2, system, task('exists x P(x) -> exists y P(y)')).solved).toBe(true);
  });

  it('rejects A ∨ B ⊢ A with a borrowed assumption', () => {
    const root = N('A \\/ B -> A', '->I [h]', [N('A', '\\/E [a] [b]', [N('A \\/ B', 'h'), N('A', 'a'), N('A', 'a')])]);
    expect(checkTree(root, system, task('A \\/ B -> A')).solved).toBe(false);
  });
});
