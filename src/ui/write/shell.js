// The page for writing a proof: the task on top, a sheet of paper in the middle, the
// rule table in a drawer on the right (as OnlineProver's info panel), the result of the
// check under the sheet and a bar of logic symbols at the bottom.
import { el } from '../dom.js';
import { atoms } from '../../core/formula.js';
import { t } from '../../platform/i18n.js';

const SYMBOLS = ['⇒', '∧', '∨', '¬', '⊥', '⊤', '∀', '∃', '=', '≠', '⊢', '(', ')', '[', ']'];
const DRAWER_KEY = 'op2.rulesOpen';

const readPref = () => { try { return localStorage.getItem(DRAWER_KEY) !== '0'; } catch { return true; } };
const writePref = v => { try { localStorage.setItem(DRAWER_KEY, v ? '1' : '0'); } catch { /* ignore */ } };

export function writerShell({ title, back, description, chips = [], goalText, premises = [], letters = [], tools = [], check }) {
  const api = { onSymbol: null, onFinding: null };
  const sheet = el('div', { class: 'sheet-body' });
  const findings = el('section', { class: 'findings', 'aria-live': 'polite' });
  const drawer = el('aside', { class: 'drawer', 'aria-label': t('Rule table') });
  const toggle = el('button', { class: 'btn', type: 'button', 'aria-expanded': 'true', onclick: () => setDrawer(!root.classList.contains('rules-open')) }, t('Rules'));

  const symbols = el('div', { class: 'symbar', role: 'toolbar', 'aria-label': t('Insert a symbol') },
    ...[...letters, ...SYMBOLS].map((s, i) => el('button', {
      class: `sym${i < letters.length ? ' letter' : ''}`, type: 'button', title: t('Insert {s}', { s }),
      onmousedown: e => e.preventDefault(),
      onclick: () => api.onSymbol?.(s),
    }, s)),
    el('span', { class: 'symbar-hint' }, `${t('or type')}  ->  /\\  \\/  ~  _|_  forall  exists  |-  ${t('or')}  \\to  \\land  \\neg`));

  const root = el('div', { class: 'desk' },
    el('header', { class: 'desk-top' },
      el('a', { class: 'btn ghost', href: back.href }, `← ${back.label}`),
      el('div', { class: 'desk-task' },
        el('div', { class: 'desk-title' }, title),
        el('div', { class: 'desk-goal' },
          premises.length ? el('span', { class: 'goal-prem' }, premises.join(', ')) : null,
          el('span', { class: 'goal-label' }, premises.length ? '⊢' : t('Prove')),
          el('span', { class: 'goal-formula' }, goalText)),
        el('div', { class: 'chips-row' }, ...chips)),
      el('div', { class: 'desk-tools' }, ...tools, toggle,
        el('button', { class: 'btn primary', type: 'button', title: t('Check the proof (Ctrl+Enter)'), onclick: () => check?.() }, t('Check')))),
    el('div', { class: 'desk-body' },
      el('main', { class: 'desk-main' },
        el('article', { class: 'sheet' },
          description ? el('details', { class: 'task-hint' }, el('summary', {}, t('Hint for this task')), el('p', {}, description)) : null,
          sheet),
        findings),
      drawer),
    symbols);

  function setDrawer(open) {
    root.classList.toggle('rules-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    writePref(open);
  }
  setDrawer(readPref() && window.innerWidth > 900);

  /** Shows the result of a check: [{ id, status, where, messages }]. */
  api.showFindings = (result, items) => {
    if (!result) {
      findings.replaceChildren(el('p', { class: 'findings-hint' }, t('Write the proof on the sheet, then press Check (Ctrl+Enter).')));
      return;
    }
    if (result.solved) {
      findings.replaceChildren(el('div', { class: 'verdict ok' }, el('strong', {}, t('Correct.')), ' ', t('The proof is complete.')));
      return;
    }
    const errors = items.filter(i => i.status === 'error').length;
    const open = items.filter(i => i.status === 'open').length;
    findings.replaceChildren(
      el('div', { class: 'verdict bad' },
        el('strong', {}, errors ? t('{n} mistakes', { n: errors }) : t('Not finished yet')),
        open ? ` · ${t('{n} places still to prove', { n: open })}` : ''),
      el('ol', { class: 'finding-list' }, ...items.map((it, i) => el('li', { class: `finding ${it.status}` },
        el('button', { class: 'finding-go', type: 'button', onclick: () => api.onFinding?.(it.id) },
          el('span', { class: 'finding-no' }, String(i + 1)),
          el('span', { class: 'finding-where' }, it.where)),
        el('div', { class: 'finding-text' },
          ...it.messages.map(m => el('div', {}, m)))))));
  };

  return Object.assign(api, { root, sheet, drawer, setDrawer });
}

/** The letters of the task for the symbol bar: "A", or "P(" for a predicate with arguments. */
export function taskLetters({ goal, premises = [] }) {
  const all = [...premises, ...(goal.suc ? [...goal.ant, ...goal.suc] : [goal])];
  const names = [...all.reduce((acc, f) => atoms(f, acc), new Set())].filter(n => /^[A-Za-z]/.test(n)).sort();
  const withArgs = (f, n) => (f.t === 'atom' ? f.name === n && f.args.length > 0 : [f.a, f.b].some(x => x && withArgs(x, n)));
  return names.map(n => (all.some(f => withArgs(f, n)) ? `${n}(` : n));
}

/** "(" with a selection puts parentheses around it. */
export function wrapOnParen(input) {
  input.addEventListener('keydown', e => {
    if (e.key !== '(' || input.selectionStart === input.selectionEnd) return;
    e.preventDefault();
    insertSymbol(input, '(');
  });
}

/** Inserts a symbol at the caret of an input and keeps the focus there. */
export function insertSymbol(input, s) {
  if (!input || !input.isConnected) return;
  const a = input.selectionStart ?? input.value.length, b = input.selectionEnd ?? a;
  input.focus();
  input.dispatchEvent(new Event('beforeinput')); // the editors remember the state for Undo here
  input.setRangeText(s === '(' && a !== b ? `(${input.value.slice(a, b)})` : s, a, b, 'end');
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
