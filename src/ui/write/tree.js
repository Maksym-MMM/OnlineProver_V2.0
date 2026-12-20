// Writing a proof tree by hand, as on paper or in OnlineProver: the student writes every
// formula (or sequent) and the rule on each line, adds the premises above it, and presses
// Check. Picking a rule in the table only writes its name and leaves empty places for its
// premises; nothing is filled in automatically.
import { el, toast } from '../dom.js';
import { t } from '../../platform/i18n.js';
import { systemName } from '../../platform/registry.js';
import { convertInputInPlace } from '../../core/symbols.js';
import { checkTree } from '../../core/check-tree.js';
import { parseRuleText, rulesNamed } from '../../core/systems.js';
import { ruleTable } from './table.js';
import { writerShell, insertSymbol, taskLetters, wrapOnParen } from './shell.js';
import { completion, closeCompletion, ruleItems, nameItem } from './complete.js';

let nextId = 1;
const TAG = /^([a-z]\w*|Premise|Hyp|[A-Z]\d+)$/;
const node = (text = '', rule = '', premises = []) => ({ id: nextId++, text, rule, premises, bar: premises.length > 0 || !!rule, tag: false });
const plain = n => ({ text: n.text, rule: n.rule, bar: n.bar, tag: n.tag, premises: n.premises.map(plain) });
const revive = (o, kind) => {
  const n = node(o.text, o.rule, (o.premises || []).map(p => revive(p, kind)));
  if (o.tag != null) { n.tag = !!o.tag; n.bar = !!o.bar; return n; }
  if (kind === 'tree' && !n.premises.length && TAG.test(String(o.rule || '').trim())) { n.tag = true; n.bar = false; }
  else if (o.bar != null) n.bar = !!o.bar || n.premises.length > 0;
  return n;
};

function closers(system) {
  const names = [...new Set(system.rules.filter(r => r.table && !r.premises.length).map(r => r.name))];
  return names.flatMap((n, i) => [i ? (i === names.length - 1 ? ` ${t('and')} ` : ', ') : '', el('code', {}, n)]);
}

export function mountTreeWriter(container, { system, task, title, back, description, chips, onSolved, saved }) {
  const goalText = task.goalText;
  const state = {
    root: saved ? revive(saved, system.kind) : node(goalText),
    selected: null,
    result: null,
    edited: new Set(),
    history: [],
    future: [],
    reported: false,
  };
  state.selected = state.root.id;

  const shell = writerShell({
    title, back, description, chips, goalText, premises: task.premisesText, letters: taskLetters(task.checkTask), check: () => check(),
    tools: [
      el('button', { class: 'btn ghost', title: t('Undo (Ctrl+Z)'), onclick: undo }, t('Undo')),
      el('button', { class: 'btn ghost', title: t('Redo (Ctrl+Y)'), onclick: redo }, t('Redo')),
      el('button', { class: 'btn ghost', title: t('Start again'), onclick: restart }, t('Clear')),
    ],
  });
  container.replaceChildren(shell.root);

  const help = system.kind === 'tree'
    ? [
      el('li', {}, t('The goal is at the bottom.'), ' ', el('b', {}, t('+ rule')), ` ${t('draws a line above a formula; write the rule on it and the premises above it.')}`),
      el('li', {}, t('A rule that discharges an assumption gets a label:'), ' ', el('code', {}, '⇒I [a]'), `. ${t('Close the assumption with')} `, el('b', {}, '[ ]'), ` ${t('and the label:')} `, el('code', {}, '[A]ᵃ'), '.'),
      el('li', {}, t('Premises of the task are closed with'), ' ', el('code', {}, 'Premise'), `, ${t('axioms with their name, e.g.')} `, el('code', {}, 'Q4'), '.'),
    ]
    : [
      el('li', {}, t('Write each sequent yourself:'), ' ', el('code', {}, 'A, B |- C'), `. ${t('The order of formulas does not matter.')}`),
      el('li', {}, ...closers(system), ` ${t('close a branch: they have no premises.')}`),
    ];
  shell.drawer.replaceChildren(
    el('h2', { class: 'drawer-title' }, systemName(system.id)),
    el('ul', { class: 'drawer-help' }, ...help),
    el('details', { class: 'drawer-keys' }, el('summary', {}, t('Keyboard')), el('table', {},
      ...[
        ['Enter', 'in a formula: draw the line and choose a rule; in a rule: go to its premises'],
        system.kind === 'tree' ? ['Shift+Enter', 'close the branch with a label or Premise'] : null,
        ['Alt+↑ ↓ ← →', 'move in the tree'],
        ['Alt+C', 'copy the line below into this place'],
        ['Backspace', 'in an empty place: remove it'],
        ['Ctrl+Enter', 'check'],
      ].filter(Boolean).map(([k, what]) => el('tr', {}, el('td', {}, el('kbd', {}, k)), el('td', {}, t(what)))))),
    el('p', { class: 'drawer-note' }, t('Clicking a rule writes its name on the selected line and leaves empty places for its premises.')),
    ruleTable(system, task.settings, { onPick: pickRule }),
  );

  function snapshot() {
    state.history.push(JSON.stringify(plain(state.root)));
    if (state.history.length > 200) state.history.shift();
    state.future = [];
  }
  function undo() {
    if (!state.history.length) return;
    state.future.push(JSON.stringify(plain(state.root)));
    state.root = revive(JSON.parse(state.history.pop()), system.kind);
    state.selected = state.root.id;
    state.result = null;
    render();
  }
  function redo() {
    if (!state.future.length) return;
    state.history.push(JSON.stringify(plain(state.root)));
    state.root = revive(JSON.parse(state.future.pop()), system.kind);
    state.selected = state.root.id;
    state.result = null;
    render();
  }
  function restart() {
    snapshot();
    state.root = node(goalText);
    state.selected = state.root.id;
    state.result = null;
    render();
  }

  function find(n, id, parent = null) {
    if (n.id === id) return { n, parent };
    for (const p of n.premises) {
      const r = find(p, id, n);
      if (r) return r;
    }
    return null;
  }

  function usedLabels(n, acc = new Set()) {
    parseRuleText(n.rule).labels.forEach(l => acc.add(l));
    n.premises.forEach(p => usedLabels(p, acc));
    return acc;
  }

  function pickRule(rule) {
    const hit = state.selected && find(state.root, state.selected);
    if (!hit) { toast(t('Select a formula first')); return; }
    snapshot();
    const n = hit.n;
    const used = usedLabels(state.root);
    const labels = parseRuleText(n.rule).labels.slice(0, rule.labels || 0);
    for (const l of 'abcdefghijklmnopqrstuvw') {
      if (labels.length >= (rule.labels || 0)) break;
      if (!used.has(l)) labels.push(l);
    }
    n.rule = `${rule.name}${labels.map(l => ` [${l}]`).join('')}`;
    n.bar = true;
    n.tag = false;
    const blank = p => !p.text && !p.rule && !p.premises.length;
    while (n.premises.length > rule.premises.length && blank(n.premises[n.premises.length - 1])) n.premises.pop();
    rule.premises.forEach((p, i) => {
      if (!n.premises[i]) n.premises.push(node());
      if (!n.premises[i].text) n.premises[i].placeholder = p.text;
    });
    const first = n.premises.find(p => !p.text);
    if (first) state.selected = first.id;
    render();
    focusNode(first ? first.id : n.id);
  }

  const ruleNames = [...ruleItems(system, task.settings), ...(system.kind === 'sequent' ? task.checkTask.axioms.map(a => nameItem(a.label, t('Axiom'))) : [])];

  /** What can close a branch at this place: labels written below it, Premise, axioms. */
  function closingItems(id) {
    const labels = new Set();
    for (let hit = find(state.root, id); hit?.parent; hit = find(state.root, hit.parent.id)) parseRuleText(hit.parent.rule).labels.forEach(l => labels.add(l));
    return [...[...labels].map(l => nameItem(l, t('Label'))), ...(task.premisesText.length ? [nameItem('Premise')] : []), ...task.checkTask.axioms.map(a => nameItem(a.label, t('Axiom')))];
  }

  function drawLine(n) { if (!n.bar) { snapshot(); n.bar = true; render(); } focusNode(n.id, 'rule'); }
  function closeBranch(n) { if (!n.tag) { snapshot(); n.tag = true; render(); } focusNode(n.id, 'tag'); }
  function copyBelow(n, parent) { snapshot(); n.text = parent.text; edited(n); render(); focusNode(n.id); }
  function removeNode(n, parent) {
    snapshot();
    parent.premises.splice(parent.premises.indexOf(n), 1);
    state.selected = parent.id;
    render();
    focusNode(parent.id, parent.bar ? 'rule' : 'formula');
  }

  function moveFrom(n, parent, key) {
    const siblings = parent?.premises || [n], i = siblings.indexOf(n);
    const to = { ArrowUp: n.premises[0], ArrowDown: parent, ArrowLeft: siblings[i - 1], ArrowRight: siblings[i + 1] }[key];
    if (to) focusNode(to.id);
  }

  function formulaKeys(input, n, parent) {
    input.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey) return;
      if (e.altKey) {
        if (e.code === 'KeyC' && parent) { e.preventDefault(); copyBelow(n, parent); }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (n.tag) focusNode(n.id, 'tag');
        else if (e.shiftKey && system.kind === 'tree' && !n.bar) closeBranch(n);
        else drawLine(n);
      } else if (e.key === 'Backspace' && parent && !n.text && !n.bar && !n.tag && !n.premises.length) {
        e.preventDefault();
        removeNode(n, parent);
      }
    });
  }

  function ruleKeys(input, n) {
    completion(input, {
      items: () => ruleNames, active: text => !text.includes('['),
      onPick: item => {
        state.selected = n.id;
        if (item.rule) pickRule(item.rule);
        else { snapshot(); n.rule = item.name; edited(n); render(); focusNode(n.id); }
      },
    });
    input.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const rule = rulesNamed(system, parseRuleText(n.rule).name, task.settings).allowed.find(r => r.table);
      state.selected = n.id;
      if (rule && n.premises.length < rule.premises.length) pickRule(rule);
      else if (n.premises.length) focusNode(n.premises[0].id);
    });
  }

  function focusNode(id, what = 'formula') {
    const sel = { formula: '.t-formula .tf', rule: '.t-side input', tag: '.t-formula .ttag' }[what];
    shell.sheet.querySelector(`[data-id="${id}"] > ${sel}`)?.focus();
  }

  function edited(n) {
    state.edited.add(n.id);
    const box = shell.sheet.querySelector(`[data-id="${n.id}"]`);
    box?.classList.remove('ok', 'error', 'open');
    box?.querySelector(':scope > .t-formula .marker')?.remove();
  }

  function sizeInput(input) {
    const ctx = (sizeInput.canvas ||= document.createElement('canvas')).getContext('2d');
    const cs = getComputedStyle(input);
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    input.style.width = `${Math.ceil(ctx.measureText(input.value || input.placeholder || '').width) + 10}px`;
  }

  function textInput(n, field, cls, placeholder, label) {
    const input = el('input', { class: cls, value: n[field], spellcheck: 'false', autocomplete: 'off', placeholder, 'aria-label': label });
    input.addEventListener('focus', () => { state.selected = n.id; markSelected(); state.lastInput = input; });
    input.addEventListener('beforeinput', () => { if (!input.dataset.snap) { snapshot(); input.dataset.snap = '1'; } });
    input.addEventListener('input', () => { convertInputInPlace(input); n[field] = input.value; sizeInput(input); edited(n); });
    input.addEventListener('blur', () => { delete input.dataset.snap; });
    input.addEventListener('keydown', e => {
      if (!e.altKey || !e.key.startsWith('Arrow')) return;
      e.preventDefault();
      moveFrom(n, find(state.root, n.id)?.parent, e.key);
    });
    wrapOnParen(input);
    return input;
  }

  function renderNode(n, parent) {
    const r = state.result?.byId.get(n.id);
    const status = state.edited.has(n.id) || !r ? '' : r.status;
    const formula = textInput(n, 'text', 'tf', n.placeholder || (system.kind === 'sequent' ? 'Γ ⊢ Δ' : t('formula')), t('Formula'));
    formulaKeys(formula, n, parent);
    const kids = n.premises.map(p => renderNode(p, n));

    let above = [];
    if (n.bar) {
      const ruleInput = textInput(n, 'rule', 'tr', t('rule'), t('Rule'));
      ruleKeys(ruleInput, n);
      above = [
        el('span', { class: 't-rule-line' }),
        el('span', { class: 't-side' },
          ruleInput,
          el('span', { class: 't-tools' },
            el('button', { class: 'mini', type: 'button', title: t('Add a premise above the line'), onclick: () => { snapshot(); n.premises.push(node()); render(); focusNode(n.premises[n.premises.length - 1].id); } }, '+'),
            n.premises.length ? null : el('button', { class: 'mini', type: 'button', title: t('Remove the line'), onclick: () => { snapshot(); n.bar = false; n.rule = ''; render(); focusNode(n.id); } }, '×'))),
      ];
    } else if (!n.tag) {
      above = [el('span', { class: 'leaf-tools' },
        el('button', { class: 'add-rule', type: 'button', title: t('Draw a line above this formula and write a rule'), onclick: () => drawLine(n) }, t('+ rule')),
        system.kind === 'tree' ? el('button', { class: 'add-rule', type: 'button', title: t('Close this branch: an assumption label, Premise or an axiom name'), onclick: () => closeBranch(n) }, t('[ ] close')) : null,
        parent && !n.text ? el('button', { class: 'add-rule', type: 'button', title: t('Copy the line below into this place and change it (Alt+C)'), onclick: () => copyBelow(n, parent) }, t('copy ↓')) : null)];
    }

    const marker = status && status !== 'ok' && state.markers?.has(n.id)
      ? el('span', { class: `marker ${status}`, title: r.messages.join('\n') }, String(state.markers.get(n.id)))
      : null;
    const remove = parent ? el('button', {
      class: 'mini del', type: 'button', title: t('Remove this premise and everything above it'),
      onclick: () => { snapshot(); parent.premises.splice(parent.premises.indexOf(n), 1); state.selected = parent.id; render(); },
    }, '×') : null;

    let tagInput = null;
    if (n.tag) {
      tagInput = textInput(n, 'rule', 'ttag', 'a', t('Assumption label, Premise or axiom'));
      completion(tagInput, { items: () => closingItems(n.id), onPick: item => { snapshot(); n.rule = item.name; edited(n); render(); focusNode(n.id); } });
    }
    const line = n.tag
      ? el('div', { class: 't-formula closed' },
        el('span', { class: 'br' }, '['), formula, el('span', { class: 'br' }, ']'),
        el('sup', {}, tagInput),
        el('button', { class: 'mini', type: 'button', title: t('Open the branch again'), onclick: () => { snapshot(); n.tag = false; n.rule = ''; render(); focusNode(n.id); } }, '↺'),
        marker, remove)
      : el('div', { class: 't-formula' }, formula, marker, remove);

    return el('div', { class: `t-node ${status}`, 'data-id': String(n.id) },
      kids.length ? el('div', { class: 't-premises' }, ...kids) : null,
      ...above,
      line);
  }

  function markSelected() {
    shell.sheet.querySelectorAll('.t-node.selected').forEach(x => x.classList.remove('selected'));
    shell.sheet.querySelector(`[data-id="${state.selected}"]`)?.classList.add('selected');
  }

  function render() {
    closeCompletion();
    shell.sheet.replaceChildren(el('div', { class: 'tree' }, renderNode(state.root, null)));
    shell.sheet.querySelectorAll('input').forEach(sizeInput);
    markSelected();
  }

  function findingsFor(result) {
    const items = [];
    const walk = n => {
      const r = result.byId.get(n.id);
      if (r && r.status !== 'ok' && r.messages.length) items.push({ id: n.id, status: r.status, where: n.text.trim() || t('(empty place)'), messages: r.messages });
      n.premises.forEach(walk);
    };
    walk(state.root);
    return items;
  }

  function check() {
    state.result = checkTree(state.root, system, task.checkTask);
    state.edited.clear();
    const items = findingsFor(state.result);
    state.markers = new Map(items.map((it, i) => [it.id, i + 1]));
    render();
    shell.showFindings(state.result, items);
    if (state.result.solved && !state.reported) {
      state.reported = true;
      onSolved?.({ system: system.id, solution: plain(state.root) });
    }
  }

  shell.onFinding = id => {
    state.selected = id;
    markSelected();
    const box = shell.sheet.querySelector(`[data-id="${id}"]`);
    box?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    focusNode(id);
  };
  shell.onSymbol = s => insertSymbol(state.lastInput, s);
  const onKey = e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); check(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); undo(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); redo(); }
  };
  document.addEventListener('keydown', onKey);
  render();
  shell.showFindings(null, []);
  return () => { closeCompletion(); document.removeEventListener('keydown', onKey); };
}
