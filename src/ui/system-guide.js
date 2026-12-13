// The guide on the page of a proof system: how to write one, with examples that work.
// tests/system-guide.test.js compiles every example and proves something in each starter.
import { el } from './dom.js';

/** Small complete systems to start from, one for each kind of proof. */
export const STARTERS = {
  tree: {
    id: 'my-system',
    name: 'My system',
    kind: 'tree',
    description: 'A new proof system.',
    hypothesis: ['Premise'],
    rules: [
      { name: '∧I', ascii: ['/\\I'], group: 'Conjunction', premises: ['A', 'B'], conclusion: 'A ∧ B' },
      { name: '⇒I', ascii: ['->I'], group: 'Implication', premises: [{ formula: 'B', assume: 'A' }], conclusion: 'A ⇒ B' },
      { name: '⇒E', ascii: ['->E'], group: 'Implication', premises: ['A ⇒ B', 'A'], conclusion: 'B' },
    ],
  },
  sequent: {
    id: 'my-sequents',
    name: 'My sequent system',
    kind: 'sequent',
    description: 'A new sequent system.',
    rules: [
      { name: 'id', group: 'Axioms', premises: [], conclusion: 'Γ, A ⊢ Δ, A' },
      { name: '⇒l', ascii: ['->l'], group: 'Implication', premises: ['Γ ⊢ Δ, A', 'Γ, B ⊢ Δ'], conclusion: 'Γ, A ⇒ B ⊢ Δ' },
      { name: '⇒r', ascii: ['->r'], group: 'Implication', premises: ['Γ, A ⊢ Δ, B'], conclusion: 'Γ ⊢ Δ, A ⇒ B' },
    ],
  },
  fitch: {
    id: 'my-fitch',
    name: 'My Fitch system',
    kind: 'fitch',
    description: 'A new system with lines and boxes.',
    rules: [
      { name: 'R', group: 'Structure', refs: ['A'], conclusion: 'A' },
      { name: '⇒I', ascii: ['->I'], group: 'Implication', refs: ['[A … B]'], conclusion: 'A ⇒ B' },
      { name: '⇒E', ascii: ['->E'], group: 'Implication', refs: ['A ⇒ B', 'A'], conclusion: 'B' },
    ],
  },
};

/** Rules with an explanation, by the kind of system they belong to. */
export const EXAMPLES = {
  tree: [
    [{ name: '∧E1', premises: ['A ∧ B'], conclusion: 'A' }, 'From A ∧ B you get A.'],
    [{ name: 'LEM', premises: [], conclusion: 'A ∨ ¬A', classical: true }, 'No premises: the rule closes a branch. Hidden in intuitionistic tasks.'],
    [{ name: '∨E', premises: ['A ∨ B', { formula: 'C', assume: 'A' }, { formula: 'C', assume: 'B' }], conclusion: 'C' }, 'The second premise may use the assumption A, the third one B. Students write a label for each: ∨E [a] [b].'],
    [{ name: '∀E', premises: ['∀x A'], conclusion: 'A[t/x]', logic: 'PL' }, 'A[t/x] is A with the term t in place of x.'],
    [{ name: '∀I', premises: ['A[a/x]'], conclusion: '∀x A', conditions: ['fresh(a)'], logic: 'PL' }, 'a must be a new variable.'],
  ],
  sequent: [
    [{ name: '∧r', premises: ['Γ ⊢ Δ, A', 'Γ ⊢ Δ, B'], conclusion: 'Γ ⊢ Δ, A ∧ B' }, 'Γ and Δ stand for the other formulas of the sequent. The order of formulas does not matter.'],
    [{ name: '∀r', premises: ['Γ ⊢ Δ, A[a/x]'], conclusion: 'Γ ⊢ Δ, ∀x A', conditions: ['fresh(a)'], logic: 'PL' }, 'a must not occur in the conclusion.'],
  ],
  fitch: [
    [{ name: '∧I', refs: ['A', 'B'], conclusion: 'A ∧ B' }, 'Cites two lines: ∧I 1, 2.'],
    [{ name: '¬I', refs: ['[A … ⊥]'], conclusion: '¬A' }, 'Cites a box that starts with the assumption A and ends with ⊥: ¬I 2-4.'],
    [{ name: '∀I', refs: ['[a] … A[a/x]'], conclusion: '∀x A', conditions: ['fresh(a)'], logic: 'PL' }, 'A box that starts with the fresh variable [a].'],
    [{ name: '∃E', refs: ['∃x A', '[a] A[a/x] … C'], conclusion: 'C', conditions: ['fresh(a)'], logic: 'PL' }, 'A line and a box with both a fresh variable and an assumption.'],
  ],
};

const KINDS = {
  tree: ['Proof tree', 'one formula on each line, assumptions with labels (natural deduction)'],
  sequent: ['Tree of sequents', 'every line is Γ ⊢ Δ'],
  fitch: ['Fitch lines', 'numbered lines and boxes'],
};

const code = text => el('code', {}, text);
const table = (...rows) => el('table', {}, ...rows.map(([a, ...b]) => el('tr', {}, el('td', {}, code(a)), el('td', {}, ...b))));
const section = (title, open, ...children) => el('details', { class: 'schema-help', open }, el('summary', {}, title), ...children);

/** One rule on one line, as a lecturer would write it. */
export const ruleText = rule => {
  const value = v => (Array.isArray(v) ? `[${v.map(value).join(', ')}]`
    : v && typeof v === 'object' ? `{ ${Object.entries(v).map(([k, x]) => `"${k}": ${value(x)}`).join(', ')} }` : JSON.stringify(v));
  return value(rule);
};

/** onStart(json): replaces the text of the editor; leave it out for a system that exists. */
export function systemGuide({ onStart = null } = {}) {
  return el('section', { class: 'system-guide' },
    el('h2', { class: 'side-title' }, 'How to write a proof system'),
    section('1. Start', true,
      el('p', {}, 'A proof system is a list of rules. A rule says what stands above the line and what may be written below it. You write its shape once; the checker then compares every step of a student with it.'),
      el('ol', {},
        onStart ? el('li', {}, 'Choose the kind of proof. The button puts a small working system into the editor:',
          el('div', { class: 'btn-row' }, ...Object.entries(KINDS).map(([k, [name, what]]) => el('button', { class: 'btn small', type: 'button', title: what, onclick: () => onStart(STARTERS[k]) }, name))))
          : el('li', {}, 'Change the rules in the editor.'),
        el('li', {}, 'Change the id and the name, then add rules to the list "rules". Put a comma between two rules, none after the last one.'),
        el('li', {}, 'Watch the line under the buttons: it says OK or names the rule with a mistake. The rule table shows what students will see.'),
        el('li', {}, 'Save, then Try in playground and prove something with the new rules.')),
      el('p', {}, el('strong', {}, 'The checker does not know whether a rule is true.'), ' It only checks that it is written correctly. With a wrong rule, students can prove wrong things.')),
    section('2. The system', false, table(
      ['"id"', 'short name without spaces, also the name of the file: my-system.json'],
      ['"name"', 'the name students see'],
      ['"kind"', ...Object.entries(KINDS).flatMap(([k, [, what]], i) => [i ? '; ' : '', code(k), ` ${what}`])],
      ['"description"', 'one or two sentences about the system'],
      ['"hypothesis"', 'tree: the word that closes a branch with a premise of the task, usually "Premise"'],
      ['"rules"', 'the list of rules'],
      ['"theories": false', 'no arithmetic and order axioms for this system'],
      ['"contextAsSet": true', 'sequent: formulas repeated on the left count once'],
      ['"maxSuccedent": 1', 'sequent: tasks have exactly one formula right of ⊢'],
      ['"maxSuccedentIntuitionistic": 1', 'sequent: at most one formula right of ⊢ in intuitionistic tasks'])),
    section('3. A rule', false, table(
      ['"name"', 'what the student writes on the line, e.g. ⇒E. Required.'],
      ['"premises"', 'tree, sequent: what stands above the line, from left to right. [] for a rule without premises'],
      ['"refs"', 'fitch: the lines and boxes the rule cites, used instead of "premises"'],
      ['"conclusion"', 'what stands below the line. Required.'],
      ['"group"', 'the heading in the rule table'],
      ['"note"', 'a short text shown over the rule'],
      ['"ascii"', 'other names students may type: ["->E", "MP"]'],
      ['"conditions"', 'extra conditions, see part 5'],
      ['"classical": true', 'only in classical tasks'],
      ['"only": "intuitionistic"', 'only in intuitionistic tasks'],
      ['"logic": "PL"', 'only in predicate logic'],
      ['"theory": "robinson"', 'only when this theory is switched on; also "order"'],
      ['"table": false', 'accepted, but not shown in the table. For example the same rule with its premises in the other order'])),
    section('4. Formulas in rules', false, table(
      ['A B C D E G H', 'any formula. The same letter means the same formula in the whole rule'],
      ['⇒ ∧ ∨ ¬ ⊥ ⊤ ∀ ∃ =', 'the symbols themselves. You may type -> /\\ \\/ ~ _|_ forall exists. In JSON a backslash is written twice: "A /\\\\ B"'],
      ['Γ Δ Σ Π Λ', 'sequent: any list of formulas, also an empty one'],
      ['∀x A', 'a quantifier; x, y, z are its variable'],
      ['A[t/x]', 'A with the term t in place of x; t, u, r are any terms'],
      ['{ "formula": "B", "assume": "A" }', 'tree: the premise B, proved with the help of the assumption A. The student writes a label, ⇒I [a]'],
      ['"[A … B]"', 'fitch: a box from the assumption A to the last line B'],
      ['"[a] … A[a/x]"', 'fitch: a box that starts with a fresh variable']),
      el('p', {}, 'New logical symbols, such as □ and ◇, cannot be added here.')),
    section('5. Conditions', false, table(
      ['"fresh(a)"', 'a is a new variable: it does not occur in the conclusion or in open assumptions (∀I, ∃E)'],
      ['"notfree(a, B)"', 'the variable a does not occur free in B'],
      ['"replaces(B, t, u, C)"', 'C is B with some t replaced by u (equality)'],
      ['"freshPredicate(P)"', 'sequent: the predicate P does not occur in the conclusion'])),
    section('6. Examples', false, ...Object.entries(EXAMPLES).map(([k, list]) => el('div', {},
      el('h3', { class: 'rule-group-title' }, KINDS[k][0]),
      ...list.map(([rule, why]) => el('div', { class: 'guide-example' }, el('pre', {}, ruleText(rule)), el('p', {}, why)))))),
    section('7. Show it to students', false,
      el('p', {}, 'Save keeps the system only in this browser. To publish it:'),
      el('ol', {},
        el('li', {}, 'Download the file here, and systems/index.json on the Proof systems page.'),
        el('li', {}, 'Put both into public/systems/ in the repository and commit.'),
        el('li', {}, 'After a minute the system is in the list of the Playground, and levels can use it.'))));
}
