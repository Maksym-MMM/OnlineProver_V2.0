// Small DOM helpers shared by all views.
import { show, showTerm } from '../core/formula.js';
import { systemName } from '../platform/registry.js';
import { t } from '../platform/i18n.js';

export const $ = sel => document.querySelector(sel);

export function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'value') e.value = v;
    else if (k === 'checked') e.checked = !!v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) e.append(c);
  return e;
}

export const sym = f => show(f, 'unicode');
export const symTerm = t => showTerm(t);
export const valuation = v => Object.entries(v).map(([k, b]) => `${k} = ${b ? 1 : 0}`).join(', ');
export const stars = n => '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));

export const LOGIC_NAMES = { VL: 'Propositional', PL: 'Predicate' };
export const logicName = l => (LOGIC_NAMES[l] ? t(LOGIC_NAMES[l]) : l);

export function settingsChips(s) {
  return [
    el('span', { class: 'chip' }, systemName(s.system)),
    el('span', { class: 'chip' }, logicName(s.logic)),
    el('span', { class: 'chip' }, s.paradigm === 'intuitionistic' ? t('Intuitionistic') : t('Classical')),
    s.logic === 'PL' && s.theories?.robinson ? el('span', { class: 'chip' }, t('Robinson arithmetic')) : null,
    s.logic === 'PL' && s.theories?.order ? el('span', { class: 'chip' }, t('Order axioms')) : null,
  ];
}

/** A modal dialog; resolves with the value passed to close(), or null when dismissed. */
export function modal(title, build) {
  return new Promise(resolve => {
    const dlg = el('dialog', { class: 'modal' });
    const close = value => { dlg.close(); dlg.remove(); resolve(value ?? null); };
    dlg.append(el('h2', {}, title), ...[].concat(build(close)));
    dlg.addEventListener('cancel', e => { e.preventDefault(); close(null); });
    document.body.append(dlg);
    dlg.showModal();
    dlg.querySelector('input, textarea, select, button.primary')?.focus();
  });
}

export function confirmDialog(title, text, okLabel = t('Confirm'), danger = false) {
  return modal(title, close => [
    el('p', { class: 'note' }, text),
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn', onclick: () => close(false) }, t('Cancel')),
      el('button', { class: `btn primary${danger ? ' danger' : ''}`, onclick: () => close(true) }, okLabel)),
  ]);
}

let toastTimer = null;
export function toast(text) {
  document.querySelector('.toast')?.remove();
  const t = el('div', { class: 'toast', role: 'status' }, text);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 2800);
}
