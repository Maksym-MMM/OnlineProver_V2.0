// The guide on the page of a proof system: how to write one, with examples that work.
// tests/system-guide.test.js compiles every example and proves something in each starter.
import { el } from './dom.js';
import { t } from '../platform/i18n.js';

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

export const KINDS = {
  tree: ['Proof tree', 'one formula on each line, assumptions with labels (natural deduction)'],
  sequent: ['Tree of sequents', 'every line is Γ ⊢ Δ'],
  fitch: ['Fitch lines', 'numbered lines and boxes'],
};

const code = text => el('code', {}, text);
const table = (...rows) => el('table', {}, ...rows.map(([a, ...b]) => el('tr', {}, el('td', {}, code(a)), el('td', {}, ...b.map(x => (typeof x === 'string' ? t(x) : x))))));
const section = (title, open, ...children) => el('details', { class: 'schema-help', open }, el('summary', {}, title), ...children);
const p = (...children) => el('p', {}, ...children);
const li = (...children) => el('li', {}, ...children);

/** One rule on one line, as a lecturer would write it. */
export const ruleText = rule => {
  const value = v => (Array.isArray(v) ? `[${v.map(value).join(', ')}]`
    : v && typeof v === 'object' ? `{ ${Object.entries(v).map(([k, x]) => `"${k}": ${value(x)}`).join(', ')} }` : JSON.stringify(v));
  return value(rule);
};

/** The Slovak part of a system, as an example for part 8. */
export const TRANSLATION_EXAMPLE = {
  sk: {
    name: 'Môj systém',
    description: 'Nový dôkazový systém.',
    groups: { Conjunction: 'Konjunkcia', Implication: 'Implikácia' },
    notes: { '⇒I': 'Označte predpoklad: ⇒I [a]' },
  },
};

/** onStart(json): replaces the text of the editor; leave it out for a system that exists. */
export function systemGuide({ onStart = null } = {}) {
  return el('section', { class: 'system-guide' },
    el('h2', { class: 'side-title' }, t('How to write a proof system')),
    section(t('1. Start'), true,
      p(t('A proof system is a list of rules. A rule says what stands above the line and what may be written below it. You write its shape once; the checker then compares every step of a student with it.')),
      el('ol', {},
        onStart ? li(t('Choose the kind of proof. The button puts a small working system into the editor:'),
          el('div', { class: 'btn-row' }, ...Object.entries(KINDS).map(([k, [name, what]]) => el('button', { class: 'btn small', type: 'button', title: t(what), onclick: () => onStart(STARTERS[k]) }, t(name)))))
          : li(t('Change the rules in the editor.')),
        li(t('Change the id and the name, then add rules to the list "rules". Put a comma between two rules, none after the last one.')),
        li(t('Watch the line under the buttons: it says OK or names the rule with a mistake. The rule table shows what students will see.')),
        li(t('Save, then Try in playground and prove something with the new rules.'))),
      p(el('strong', {}, t('The checker does not know whether a rule is true.')), ' ', t('It only checks that it is written correctly. With a wrong rule, students can prove wrong things.'))),
    section(t('2. The system'), false, table(
      ['"id"', 'short name without spaces, also the name of the file: my-system.json'],
      ['"name"', 'the name students see'],
      ['"kind"', ...Object.entries(KINDS).flatMap(([k, [, what]], i) => [i ? '; ' : '', code(k), ` ${t(what)}`])],
      ['"description"', 'one or two sentences about the system'],
      ['"hypothesis"', 'tree: the word that closes a branch with a premise of the task, usually "Premise"'],
      ['"rules"', 'the list of rules'],
      ['"i18n"', 'the texts of the system in Slovak, see part 8'],
      ['"theories": false', 'no arithmetic and order axioms for this system'],
      ['"contextAsSet": true', 'sequent: formulas repeated on the left count once'],
      ['"maxSuccedent": 1', 'sequent: tasks have exactly one formula right of ⊢'],
      ['"maxSuccedentIntuitionistic": 1', 'sequent: at most one formula right of ⊢ in intuitionistic tasks'])),
    section(t('3. A rule'), false, table(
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
    section(t('4. Formulas in rules'), false, table(
      ['A B C D E G H', 'any formula. The same letter means the same formula in the whole rule'],
      ['⇒ ∧ ∨ ¬ ⊥ ⊤ ∀ ∃ =', 'the symbols themselves. You may type -> /\\ \\/ ~ _|_ forall exists. In JSON a backslash is written twice: "A /\\\\ B"'],
      ['Γ Δ Σ Π Λ', 'sequent: any list of formulas, also an empty one'],
      ['∀x A', 'a quantifier; x, y, z are its variable'],
      ['A[t/x]', 'A with the term t in place of x; t, u, r are any terms'],
      ['{ "formula": "B", "assume": "A" }', 'tree: the premise B, proved with the help of the assumption A. The student writes a label, ⇒I [a]'],
      ['"[A … B]"', 'fitch: a box from the assumption A to the last line B'],
      ['"[a] … A[a/x]"', 'fitch: a box that starts with a fresh variable']),
      p(t('New logical symbols, such as □ and ◇, cannot be added here.'))),
    section(t('5. Conditions'), false, table(
      ['"fresh(a)"', 'a is a new variable: it does not occur in the conclusion or in open assumptions (∀I, ∃E)'],
      ['"notfree(a, B)"', 'the variable a does not occur free in B'],
      ['"replaces(B, t, u, C)"', 'C is B with some t replaced by u (equality)'],
      ['"freshPredicate(P)"', 'sequent: the predicate P does not occur in the conclusion'])),
    section(t('6. Examples'), false, ...Object.entries(EXAMPLES).map(([k, list]) => el('div', {},
      el('h3', { class: 'rule-group-title' }, t(KINDS[k][0])),
      ...list.map(([rule, why]) => el('div', { class: 'guide-example' }, el('pre', {}, ruleText(rule)), p(t(why))))))),
    section(t('7. Show it to students'), false,
      p(t('Save keeps the system only in this browser. To publish it:')),
      el('ol', {},
        li(t('Download the file here, and systems/index.json on the Proof systems page.')),
        li(t('Put both into public/systems/ in the repository and commit.')),
        li(t('After a minute the system is in the list of the Playground, and levels can use it.')))),
    section(t('8. Slovak texts'), false,
      p(t('Students choose English or Slovak in the top bar. The texts of the system are written in English; their Slovak versions go into "i18n". The names of the rules (⇒E, ∧I) are the same in both languages.')),
      table(
        ['"i18n": { "sk": { … } }', 'the Slovak texts of the system'],
        ['"name", "description"', 'the name and the description in Slovak'],
        ['"groups"', 'the headings of the rule table: { "Conjunction": "Konjunkcia" }'],
        ['"notes"', 'the notes of the rules, by the name of the rule: { "⇒I": "…" }']),
      p(t('You do not have to write this part by hand: the fields "Texts in Slovenčina" under the editor write it. Where a heading is left empty, students see its usual Slovak name or the English text.')),
      el('pre', {}, JSON.stringify({ i18n: TRANSLATION_EXAMPLE }, null, 2))));
}
