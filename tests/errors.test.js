// What the checkers say about typical mistakes: the place and the kind of the mistake, never
// the formula that should stand there (see docs/checker-messages.md).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { compileSystem } from '../src/core/systems.js';
import { checkTree, readFormula, readSequent } from '../src/core/check-tree.js';
import { checkFitch } from '../src/core/check-fitch.js';

const read = p => JSON.parse(fs.readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8'));
const sys = id => compileSystem(read(`systems/${id}.json`)).system;
const nd = sys('nd'), lk = sys('lk'), fitch = sys('fitch');
let id = 1;
const N = (text, rule = '', premises = []) => ({ id: id++, text, rule, premises });
const S = { logic: 'PL', paradigm: 'classical', theories: {} };
const task = (g, prem = [], s = S) => ({ goal: readFormula(g).f, premises: prem.map(p => readFormula(p).f), settings: s, axioms: [] });
const msgs = r => [...r.byId.values()].flatMap(x => x.messages).join(' || ');
const tree = (root, t, system = nd) => msgs(checkTree(root, system, t));

const wrong = rule => `This step is not a correct use of ${rule}`;

describe('natural deduction messages', () => {
  it('a wrong step: the same message whatever is wrong in it', () => {
    expect(tree(N('A -> A', '/\\I', [N('A', 'x'), N('A', 'x')]), task('A -> A'))).toContain(wrong('∧I'));
    expect(tree(N('A -> B /\\ C', '->I [a]', [N('B')]), task('A -> B /\\ C'))).toContain(wrong('⇒I'));
    expect(tree(N('B', '->E', [N('A -> C'), N('A')]), task('B'))).toContain(wrong('⇒E'));
    expect(tree(N('A', '/\\E1', [N('B /\\ A')]), task('A'))).toContain(wrong('∧E1'));
    expect(tree(N('Q(a)', 'forallE', [N('forall x P(x)', 'Premise')]), task('Q(a)', ['forall x P(x)']))).toBe(wrong('∀E'));
  });
  it('number of premises and labels', () => {
    expect(tree(N('A /\\ B', '/\\I'), task('A /\\ B'))).toBe('∧I takes a different number of premises');
    expect(tree(N('A /\\ B', '/\\I [a]', [N('A', 'Premise'), N('B', 'Premise')]), task('A /\\ B', ['A', 'B']))).toMatch(/takes no label/);
  });
  it('fresh variable', () => {
    expect(tree(N('forall x P(x)', 'forallI', [N('P(c)', 'Premise')]), task('forall x P(x)', ['P(c)']))).toMatch(/^∀I: The variable condition of the rule is not met/);
  });
  it('labels', () => {
    expect(tree(N('A -> B', '->I [a]', [N('B', 'a')]), task('A -> B'))).toBe('The label a stands for a different formula');
    expect(tree(N('A -> A', '->I', [N('A', 'a')]), task('A -> A'))).toBe('"a" is not an assumption that can be used here');
    expect(tree(N('A -> (B -> A)', '->I [a]', [N('B -> A', '->I', [N('A', 'a')])]), task('A -> (B -> A)'))).toBe('');
  });
  it('no cascade after an unknown rule', () => {
    expect(tree(N('A -> A', '->X [a]', [N('A', 'a')]), task('A -> A'))).toBe('Unknown rule "⇒X": see the rule table for the names');
  });
  it('syntax and empty places', () => {
    expect(tree(N('A -> B', '->I [a]', [N('(B')]), task('A -> B'))).toMatch(/Syntax error at position 3: the formula ends too early/);
    expect(tree(N('A /\\ B', '/\\I', [N(''), N('B')]), task('A /\\ B'))).toBe('Write a formula here || Not proved yet');
  });
});

describe('sequent messages', () => {
  const sq = (g, s = S) => ({ goal: readSequent(g).seq, settings: s });
  it('wrong steps and missing ⊢', () => {
    expect(tree(N('A |- B', 'id'), sq('A |- B'), lk)).toBe(wrong('id'));
    expect(tree(N('A, B |- A /\\ B', '/\\r', [N('A |- A', 'id'), N('B |- B', 'id')]), sq('A, B |- A /\\ B'), lk)).toBe(wrong('∧r'));
    expect(tree(N('A, B', 'id'), sq('A |- A'), lk)).toMatch(/^A sequent needs ⊢/);
  });
  it('LJ', () => {
    expect(tree(N('|- A \\/ ~A', 'cr', [N('|- A \\/ ~A, A \\/ ~A')]), sq('|- A \\/ ~A', { paradigm: 'intuitionistic' }), lk)).toMatch(/at most 1 formula on the right/);
  });
});

describe('Fitch messages', () => {
  const L = (depth, text, just) => ({ id: id++, depth, text, just });
  const f = (lines, g, prem = []) => msgs(checkFitch(lines, fitch, task(g, prem)));
  it('wrong lines', () => {
    expect(f([L(0, 'A -> B', 'Premise'), L(0, 'A', 'Premise'), L(0, 'B', '->E 2, 2')], 'B', ['A -> B', 'A'])).toBe(wrong('⇒E'));
    expect(f([L(0, 'A /\\ B', 'Premise'), L(0, 'C', '/\\E1 1')], 'C', ['A /\\ B'])).toBe(wrong('∧E1'));
    expect(f([L(0, 'A -> B', 'Premise'), L(0, 'B', '->E 1')], 'B', ['A -> B'])).toBe('⇒E uses a different number of lines or boxes');
  });
  it('boxes', () => {
    expect(f([L(1, 'A', 'Assumption'), L(1, 'A', 'R 1'), L(0, 'A -> A', '->I 1-1')], 'A -> A')).toBe('Lines 1-1 are not a whole closed box');
    expect(f([L(0, 'A', 'Premise'), L(1, 'B', 'Assumption'), L(1, 'A /\\ B', '/\\I 1, 2'), L(0, 'B -> A /\\ B', '->I 2-3'), L(0, 'B', 'R 2')], 'B', ['A'])).toMatch(/Line 2 is inside a closed box/);
    expect(f([L(0, 'P(c)', 'Premise'), L(1, 'Q', 'Assumption'), L(1, 'P(c)', 'R 1'), L(0, 'forall x P(x)', 'forallI 2-3')], 'forall x P(x)', ['P(c)'])).toBe(wrong('∀I'));
    expect(f([L(1, 'A', 'Assumption')], 'A -> A')).toBe('Not finished: a box is still open');
  });
  it('justification format', () => {
    expect(f([L(0, 'A', 'Premise'), L(0, 'A', 'R line1')], 'A', ['A'])).toMatch(/Write the rule and then the line numbers/);
    expect(f([L(0, 'A -> B', 'Premise'), L(0, 'A', 'Premise'), L(0, 'B', '->E 1 2')], 'B', ['A -> B', 'A'])).toBe('');
  });
});
