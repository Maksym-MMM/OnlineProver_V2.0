// The examples in the guide for lecturers have to work as they are written.
import { describe, it, expect } from 'vitest';
import { STARTERS, EXAMPLES, ruleText } from '../src/ui/system-guide.js';
import { compileSystem } from '../src/core/systems.js';
import { checkTree, readFormula, readSequent } from '../src/core/check-tree.js';
import { checkFitch } from '../src/core/check-fitch.js';

let id = 1;
const N = (text, rule = '', premises = []) => ({ id: id++, text, rule, premises });
const L = (depth, text, just) => ({ id: id++, depth, text, just });
const settings = { logic: 'PL', paradigm: 'classical' };

describe('guide for proof systems', () => {
  it.each(Object.entries(STARTERS))('starter %s compiles', (_k, json) => expect(compileSystem(json).errors).toEqual([]));
  it.each(Object.entries(EXAMPLES).flatMap(([k, list]) => list.map(([rule]) => [k, rule.name, rule])))('%s example %s', (k, _n, rule) => {
    const shown = JSON.parse(ruleText(rule));
    expect(shown).toEqual(rule);
    expect(compileSystem({ ...STARTERS[k], rules: [shown] }).errors).toEqual([]);
  });
  it('something can be proved in every starter', () => {
    const sys = k => compileSystem(STARTERS[k]).system;
    expect(checkTree(N('A -> A', '->I [a]', [N('A', 'a')]), sys('tree'), { goal: readFormula('A -> A').f, settings }).solved).toBe(true);
    expect(checkTree(N('|- A -> A', '->r', [N('A |- A', 'id')]), sys('sequent'), { goal: readSequent('|- A -> A').seq, settings }).solved).toBe(true);
    expect(checkFitch([L(1, 'A', 'Assumption'), L(0, 'A -> A', '->I 1-1')], sys('fitch'), { goal: readFormula('A -> A').f, settings }).solved).toBe(true);
  });
  it('symbols may be typed in ASCII', () => {
    const rules = [{ name: 'X', premises: ['A /\\ B', 'A -> ~C', '_|_'], conclusion: 'forall x A' }];
    expect(compileSystem({ ...STARTERS.tree, rules }).errors).toEqual([]);
  });
  it('notfree', () => {
    const { errors } = compileSystem({ ...STARTERS.tree, rules: [{ name: 'X', premises: ['A[a/x]'], conclusion: 'B', conditions: ['notfree(a, B)'] }] });
    expect(errors).toEqual([]);
  });
});
