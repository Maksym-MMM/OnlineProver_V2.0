import { describe, it, expect } from 'vitest';
import { refsAfterInsert, refsAfterRemove, boxAt, addRef } from '../src/core/fitch-refs.js';

const l = (depth, just) => ({ depth, just });

describe('line numbers in justifications', () => {
  it('follow an added line; names with digits stay', () => {
    const lines = [l(0, 'Premise'), l(0, ''), l(0, '∧E1 1'), l(0, '∧I 1, 2'), l(0, 'Q4')];
    expect(refsAfterInsert(lines, 1)).toEqual(['Premise', '', '∧E1 1', '∧I 1, 3', 'Q4']);
  });
  it('"Axiom 4" is a name', () => {
    expect(refsAfterInsert([l(0, 'Axiom 4'), l(0, ''), l(0, '∀E 1')], 1)).toEqual(['Axiom 4', '', '∀E 1']);
    expect(refsAfterRemove(['Axiom 4', '∀E 3'], 2)).toEqual(['Axiom 4', '∀E 2']);
  });
  it('a line added at the end of a box belongs to the box', () => {
    expect(refsAfterInsert([l(1, 'Assumption'), l(1, 'R 1'), l(1, ''), l(0, '⇒I 1-2')], 2)[3]).toBe('⇒I 1-3');
    expect(refsAfterInsert([l(1, 'Assumption'), l(1, 'R 1'), l(1, 'Assumption'), l(0, '⇒I 1-2')], 2)[3]).toBe('⇒I 1-2');
    expect(refsAfterInsert([l(1, 'Assumption'), l(1, 'R 1'), l(0, ''), l(0, '⇒I 1-2')], 2)[3]).toBe('⇒I 1-2');
  });
  it('follow a removed line', () => {
    expect(refsAfterRemove(['Premise', '∧I 1, 3', '⇒I 2-4', 'R 2'], 2)).toEqual(['Premise', '∧I 1, 2', '⇒I ?', 'R ?']);
    expect(refsAfterRemove(['Assumption', 'R 1', '⇒I 1-3'], 3)[2]).toBe('⇒I 1-2');
  });
  it('boxes', () => {
    const lines = [l(0, 'Premise'), l(1, 'Assumption'), l(2, 'Assumption'), l(1, 'R 2'), l(1, 'Assumption'), l(0, '')];
    expect(boxAt(lines, 3, 1)).toEqual({ from: 2, to: 4 });
    expect(boxAt(lines, 2, 2)).toEqual({ from: 3, to: 3 });
    expect(boxAt(lines, 4, 1)).toEqual({ from: 5, to: 5 });
  });
  it('adding a number', () => {
    expect(addRef('⇒E', '1')).toBe('⇒E 1');
    expect(addRef('∧E1 ', '2')).toBe('∧E1 2');
    expect(addRef('∨E 1', '2-3')).toBe('∨E 1, 2-3');
  });
});
