// Writing a Fitch proof by hand: numbered lines with a formula and a justification.
// "Open box" starts a new line one level deeper (an assumption), "Close box" continues
// one level out. Picking a rule in the table writes its name into the justification.
import { el, toast } from '../dom.js';
import { t } from '../../platform/i18n.js';
import { systemName } from '../../platform/registry.js';
import { convertInputInPlace } from '../../core/symbols.js';
import { checkFitch } from '../../core/check-fitch.js';
import { rulesNamed } from '../../core/systems.js';
import { ruleTable } from './table.js';
import { writerShell, insertSymbol, taskLetters, wrapOnParen } from './shell.js';
import { completion, closeCompletion, ruleItems, nameItem } from './complete.js';
import { refsAfterInsert, refsAfterRemove, boxAt, addRef, isAssumption } from '../../core/fitch-refs.js';

let nextId = 1;
const line = (depth = 0, text = '', just = '') => ({ id: nextId++, depth, text, just });

export function mountFitchWriter(container, { system, task, title, back, description, chips, onSolved, saved }) {
  const initial = () => [...task.premisesText.map(p => line(0, p, 'Premise')), line(0)];
  const state = {
    lines: saved?.length ? saved.map(l => line(l.depth, l.text, l.just)) : initial(),
    focus: null,
    result: null,
    edited: new Set(),
    history: [],
    future: [],
    reported: false,
  };

  const shell = writerShell({
    title, back, description, chips, goalText: task.goalText, premises: task.premisesText, letters: taskLetters(task.checkTask), check: () => check(),
    tools: [
      el('button', { class: 'btn ghost', title: t('Undo'), onclick: undo }, t('Undo')),
      el('button', { class: 'btn ghost', title: t('Redo'), onclick: redo }, t('Redo')),
      el('button', { class: 'btn ghost', title: t('Start again'), onclick: restart }, t('Clear')),
    ],
  });
  container.replaceChildren(shell.root);
  shell.drawer.replaceChildren(
    el('h2', { class: 'drawer-title' }, systemName(system.id)),
    el('ul', { class: 'drawer-help' },
      el('li', {}, t('Each line: a formula and its justification, e.g.'), ' ', el('code', {}, '⇒E 1, 3'), ` ${t('or')} `, el('code', {}, '⇒I 3-5'), '.'),
      el('li', {}, el('b', {}, '⊏'), ` ${t('opens a box with an assumption,')} `, el('b', {}, '⊐'), ` ${t('continues outside it. Enter adds a line.')}`),
      el('li', {}, el('code', {}, '[c]'), ` ${t('opens a box with a fresh variable c (∀I),')} `, el('code', {}, '[c] P(c)'), ` ${t('one for ∃E.')}`)),
    el('details', { class: 'drawer-keys' }, el('summary', {}, t('Keyboard and mouse')), el('table', {},
      ...[
        ['Enter', 'from the formula to the justification, then to a new line'],
        ['Alt+→', 'indent the line; an empty line opens a box'],
        ['Alt+←', 'one level out'],
        ['Alt+↑ ↓', 'line above or below'],
        ['Backspace', 'in an empty line: remove it'],
        [t('Click 3'), 'a line number: add it to the justification you are writing'],
        [t('Click │'), 'the bar of a box: add the whole box, such as 3-5'],
        ['Ctrl+Enter', 'check'],
      ].map(([k, what]) => el('tr', {}, el('td', {}, el('kbd', {}, k)), el('td', {}, t(what)))))),
    el('p', { class: 'drawer-note' }, t('Line numbers in justifications follow when lines are added or removed.')),
    el('p', { class: 'drawer-note' }, t('Clicking a rule writes its name into the justification of the selected line.')),
    ruleTable(system, task.settings, { onPick: pickRule }),
  );

  const plain = () => state.lines.map(({ depth, text, just }) => ({ depth, text, just }));
  function snapshot() {
    state.history.push(JSON.stringify(plain()));
    state.future = [];
  }
  function restore(json) {
    state.lines = JSON.parse(json).map(l => line(l.depth, l.text, l.just));
    state.result = null;
    render();
  }
  function undo() { if (state.history.length) { state.future.push(JSON.stringify(plain())); restore(state.history.pop()); } }
  function redo() { if (state.future.length) { state.history.push(JSON.stringify(plain())); restore(state.future.pop()); } }
  function restart() { snapshot(); state.lines = initial(); state.result = null; render(); }

  const indexOf = id => state.lines.findIndex(l => l.id === id);

  function insertAfter(id, depth, just = '') {
    snapshot();
    const i = id == null ? state.lines.length - 1 : indexOf(id);
    const l = line(Math.max(0, depth), '', just);
    state.lines.splice(i + 1, 0, l);
    refsAfterInsert(state.lines, i + 1).forEach((j, k) => { state.lines[k].just = j; });
    render();
    focus(l.id, 'text');
  }

  function remove(id) {
    if (state.lines.length <= 1) return;
    snapshot();
    const i = indexOf(id);
    state.lines.splice(i, 1);
    refsAfterRemove(state.lines.map(l => l.just), i + 1).forEach((j, k) => { state.lines[k].just = j; });
    render();
    focus(state.lines[Math.max(0, i - 1)].id, 'text', true);
  }

  function indent(l, by) {
    const depth = Math.max(0, l.depth + by);
    if (depth === l.depth) return;
    snapshot();
    l.depth = depth;
    if (by > 0 && !l.text && !l.just) l.just = 'Assumption';
    else if (by < 0 && !l.text && isAssumption(l.just)) l.just = '';
    edited(l);
    render();
    focus(l.id, 'text', true);
  }

  /** A click on a line number or a box: adds it to the justification that is being written. */
  function cite(ref, last) {
    const l = state.lines.find(x => x.id === state.focus);
    if (!l || !state.lastInput?.classList.contains('f-just')) { toast(t('Click the justification first, then the lines it uses')); return; }
    if (last > indexOf(l.id)) { toast(t('A justification can only use lines above it')); return; }
    snapshot();
    l.just = addRef(l.just, ref);
    edited(l);
    render();
    focus(l.id, 'just', true);
  }

  const names = [nameItem('Assumption', t('Opens a box')), ...(task.premisesText.length ? [nameItem('Premise')] : []),
    ...ruleItems(system, task.settings), ...task.checkTask.axioms.map(a => nameItem(a.label, t('Axiom')))];

  function pickRule(rule) {
    const l = state.lines.find(x => x.id === state.focus) || state.lines[state.lines.length - 1];
    if (!l) return;
    snapshot();
    l.just = `${rule.name} `;
    render();
    focus(l.id, 'just', true);
    if (!l.text) toast(t('Now write the formula of the line and the numbers of the lines the rule uses'));
  }

  function focus(id, field, atEnd = false) {
    const input = shell.sheet.querySelector(`[data-id="${id}"] .f-${field}`);
    if (!input) return;
    input.focus();
    if (atEnd) input.setSelectionRange(input.value.length, input.value.length);
  }

  function edited(l) {
    state.edited.add(l.id);
    const row = shell.sheet.querySelector(`[data-id="${l.id}"]`);
    row?.classList.remove('ok', 'error', 'open');
    row?.querySelector('.marker')?.remove();
  }

  function input(l, field, cls, placeholder) {
    const inp = el('input', { class: cls, value: l[field], spellcheck: 'false', autocomplete: 'off', placeholder, 'aria-label': field === 'text' ? t('Formula') : t('Justification') });
    inp.addEventListener('focus', () => { state.focus = l.id; state.lastInput = inp; });
    inp.addEventListener('beforeinput', () => { if (!inp.dataset.snap) { snapshot(); inp.dataset.snap = '1'; } });
    inp.addEventListener('blur', () => { delete inp.dataset.snap; });
    inp.addEventListener('input', () => { convertInputInPlace(inp); l[field] = inp.value; edited(l); });
    if (field === 'just') {
      completion(inp, {
        items: () => names, active: text => !/\s/.test(text.trimStart()),
        onPick: item => { snapshot(); l.just = item.rule?.refs.length ? `${item.name} ` : item.name; edited(l); render(); focus(l.id, 'just', true); },
      });
    } else wrapOnParen(inp);
    inp.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey) return;
      const i = indexOf(l.id);
      if (e.altKey) {
        const to = { ArrowUp: state.lines[i - 1], ArrowDown: state.lines[i + 1] }[e.key];
        if (!e.key.startsWith('Arrow')) return;
        e.preventDefault();
        if (to) focus(to.id, field, true);
        else if (e.key === 'ArrowRight') indent(l, 1);
        else if (e.key === 'ArrowLeft') indent(l, -1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (field === 'text' && !l.just.trim()) focus(l.id, 'just');
        // A bare rule name still needs its lines: the first Enter only makes room for them.
        else if (field === 'just' && !/\s/.test(l.just) && rulesNamed(system, l.just, task.settings).allowed.some(r => r.refs.length)) { l.just += ' '; inp.value = l.just; }
        else insertAfter(l.id, l.depth);
      } else if (e.key === 'Backspace' && field === 'text' && !l.text && (!l.just.trim() || isAssumption(l.just)) && i > 0) {
        e.preventDefault();
        remove(l.id);
      }
    });
    return inp;
  }

  function render() {
    closeCompletion();
    const rows = [];
    state.lines.forEach((l, i) => {
      const r = state.result?.byId.get(l.id);
      const status = state.edited.has(l.id) || !r ? '' : r.status;
      const marker = status && status !== 'ok' && state.markers?.has(l.id)
        ? el('span', { class: `marker ${status}`, title: r.messages.join('\n') }, String(state.markers.get(l.id))) : null;
      rows.push(el('div', { class: `f-row ${status}`, 'data-id': String(l.id) },
        el('button', {
          class: 'f-num', type: 'button', tabindex: '-1', title: t('Add this line to the justification you are writing'),
          onmousedown: e => e.preventDefault(), onclick: () => cite(String(i + 1), i + 1),
        }, String(i + 1)),
        el('span', { class: 'f-body' },
          ...Array.from({ length: l.depth }, (_, d) => el('span', {
            class: 'f-bar', title: t('Add this box to the justification you are writing'),
            onmousedown: e => e.preventDefault(),
            onclick: () => { const b = boxAt(state.lines, i, d + 1); if (b) cite(`${b.from}-${b.to}`, b.to); },
          })),
          input(l, 'text', 'f-text', isAssumption(l.just) ? t('assumption, [c] or [c] P(c)') : t('formula')),
          marker),
        input(l, 'just', 'f-just', l.depth && i > 0 && state.lines[i - 1].depth < l.depth ? 'Assumption' : t('rule and lines')),
        el('span', { class: 'f-actions' },
          el('button', { class: 'mini', type: 'button', title: t('New line below'), onclick: () => insertAfter(l.id, l.depth) }, '↵'),
          el('button', { class: 'mini', type: 'button', title: t('Open a box: a new assumption below'), onclick: () => insertAfter(l.id, l.depth + 1, 'Assumption') }, '⊏'),
          l.depth ? el('button', { class: 'mini', type: 'button', title: t('Close the box: the next line is one level out'), onclick: () => insertAfter(l.id, l.depth - 1) }, '⊐') : null,
          l.depth ? el('button', { class: 'mini', type: 'button', title: t('Close this box and start the next box beside it (e.g. the second case of ∨E)'), onclick: () => insertAfter(l.id, l.depth, 'Assumption') }, '⊐⊏') : null,
          el('button', { class: 'mini', type: 'button', title: t('Indent less / more (Alt+← / Alt+→)'), onclick: () => indent(l, l.depth ? -1 : 1) }, '⇆'),
          el('button', { class: 'mini del', type: 'button', title: t('Delete the line'), onclick: () => remove(l.id) }, '×'))));
    });
    shell.sheet.replaceChildren(el('div', { class: 'fitch-sheet' },
      el('div', { class: 'f-head' }, el('span', {}, ''), el('span', {}, t('Formula')), el('span', {}, t('Justification')), el('span', {})),
      ...rows));
  }

  function check() {
    state.result = checkFitch(state.lines, system, task.checkTask);
    state.edited.clear();
    const items = state.lines.map((l, i) => ({ l, i, r: state.result.byId.get(l.id) }))
      .filter(x => x.r && x.r.status !== 'ok' && x.r.messages.length)
      .map(x => ({ id: x.l.id, status: x.r.status, where: `${t('Line {n}', { n: x.i + 1 })}${x.l.text ? `: ${x.l.text}` : ''}`, messages: x.r.messages }));
    state.markers = new Map(items.map((it, k) => [it.id, k + 1]));
    render();
    shell.showFindings(state.result, items);
    if (state.result.solved && !state.reported) {
      state.reported = true;
      onSolved?.({ system: system.id, solution: plain() });
    }
  }

  shell.onFinding = id => focus(id, 'text');
  shell.onSymbol = s => insertSymbol(state.lastInput, s);
  const onKey = e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); check(); } };
  document.addEventListener('keydown', onKey);
  render();
  shell.showFindings(null, []);
  focus(state.lines[state.lines.length - 1].id, 'text');
  return () => { closeCompletion(); document.removeEventListener('keydown', onKey); };
}
