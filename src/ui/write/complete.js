// A small list under a rule field: the names that fit what is typed. ↑ ↓ choose, Enter or
// Tab takes the name, Esc closes the list. It offers every name the task allows, in the
// order of the rule table, so it says nothing about which one is right.
import { el } from '../dom.js';
import { ruleKey, ruleAllowed } from '../../core/systems.js';
import { groupName } from '../../platform/i18n.js';

let popup = null;
export function closeCompletion() {
  popup?.node.remove();
  popup = null;
}

/** Rules of the system as items of the list. */
export const ruleItems = (system, settings) => system.rules.filter(r => r.table && ruleAllowed(r, settings))
  .map(r => ({ name: r.name, info: groupName(system, r.group), keys: r.keys, words: [r.group.toLowerCase(), groupName(system, r.group).toLowerCase()], rule: r }));

export const nameItem = (name, info = '') => ({ name, info, keys: [ruleKey(name)], words: [] });

function fitting(items, text) {
  const key = ruleKey(text), word = text.trim().toLowerCase();
  if (!key) return items;
  const starts = items.filter(i => i.keys.some(k => k.startsWith(key)) || (word.length > 1 && i.words.some(w => w.startsWith(word))));
  return starts.length ? starts : items.filter(i => i.keys.some(k => k.includes(key)));
}

/** items() → list; onPick(item); active(text) → false when the list should stay closed. */
export function completion(input, { items, onPick, active = () => true }) {
  let list = [], at = -1;
  const mine = () => popup?.owner === input;
  const close = () => { if (mine()) closeCompletion(); };
  const pick = i => { const item = list[i]; close(); onPick(item); };

  function draw() {
    closeCompletion();
    if (!input.isConnected || !active(input.value)) return;
    list = fitting(items(), input.value);
    // Nothing to offer, or the name is already complete.
    if (!list.length || list.some(i => i.name === input.value.trim())) return;
    at = input.value.trim() ? 0 : -1;
    const node = el('div', { class: 'complete', role: 'listbox' }, ...list.map((item, i) => el('div', {
      class: 'complete-item', role: 'option',
      onmousedown: e => { e.preventDefault(); pick(i); },
    }, el('span', { class: 'complete-name' }, item.name), el('span', { class: 'complete-info' }, item.info))));
    popup = { node, owner: input };
    document.body.append(node);
    const r = input.getBoundingClientRect(), h = node.offsetHeight;
    node.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - node.offsetWidth - 8))}px`;
    node.style.top = `${r.bottom + 4 + h > window.innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4}px`;
    mark();
  }
  function mark() {
    [...popup.node.children].forEach((c, i) => c.setAttribute('aria-selected', String(i === at)));
    popup.node.children[at]?.scrollIntoView({ block: 'nearest' });
  }

  input.addEventListener('focus', draw);
  input.addEventListener('input', draw);
  input.addEventListener('blur', close);
  input.addEventListener('keydown', e => {
    if (!mine() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      at = e.key === 'ArrowDown' ? (at + 1) % list.length : (at <= 0 ? list.length : at) - 1;
      mark();
    } else if ((e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) && at >= 0) pick(at);
    else if (e.key === 'Escape') close();
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  });
}
