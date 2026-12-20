// The rule table: every rule of the system as premises over conclusion, as in the
// OnlineProver info panel. It only shows the rules; clicking one writes its name in the
// selected place, the formulas are still written by the student.
import { el } from '../dom.js';
import { ruleAllowed } from '../../core/systems.js';
import { t, groupName, ruleNote } from '../../platform/i18n.js';

const premiseText = (sys, p) => {
  if (sys.kind === 'tree') return p.assume ? [`[${p.assumeText}]`, '⋮', p.text] : [p.text];
  if (sys.kind === 'fitch') return [p.text];
  return [p.text];
};

export function ruleTable(sys, settings, { onPick, compact = false } = {}) {
  const rules = sys.rules.filter(r => r.table && ruleAllowed(r, settings));
  const groups = sys.groups.filter(g => rules.some(r => r.group === g));
  return el('div', { class: 'rule-table' + (compact ? ' compact' : '') },
    ...groups.map(g => el('section', { class: 'rule-group' },
      el('h3', { class: 'rule-group-title' }, groupName(sys, g)),
      el('div', { class: 'rule-cards' }, ...rules.filter(r => r.group === g).map(r => ruleCardFor(sys, r, onPick))))));
}

function ruleCardFor(sys, r, onPick) {
  const items = sys.kind === 'fitch' ? r.refs : r.premises;
  const top = items.map(p => el('span', { class: 'prem' }, ...premiseText(sys, p).map(t => el('span', {}, t))));
  const conds = (r.source.conditions || []).map(c => c.replace(/^fresh\((\w+)\)$/, (_, a) => t('{a} fresh', { a }))
    .replace(/^replaces\((\w+), (\w+), (\w+), (\w+)\)$/, (_, b, x, y, c2) => t('{c} = {b} with some {x} → {y}', { b, x, y, c: c2 })));
  return el('button', {
    class: 'card' + (items.length > 2 ? ' wide' : ''), type: 'button',
    title: [ruleNote(sys, r), ...conds].filter(Boolean).join(' · ') || null,
    onclick: onPick ? () => onPick(r) : null,
    'aria-label': t('Rule {name}', { name: r.name }),
  },
  el('span', { class: 'frac' },
    el('span', { class: 'frac-top' }, ...(top.length ? top : [el('span', { class: 'prem' }, ' ')])),
    el('span', { class: 'frac-bot' }, sys.kind === 'sequent' ? r.conclusion.text : r.conclusion.text)),
  el('span', { class: 'card-name' }, `(${r.name}${r.labels ? ' ' + ['[a]', '[b]'].slice(0, r.labels).join(' ') : ''})`),
  conds.length ? el('span', { class: 'card-cond' }, conds.join(', ')) : null);
}
