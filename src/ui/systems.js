// Lecturer pages for proof systems: every system is a JSON file of rule schemas. A
// lecturer can change a system or make a new one here, see its rule table at once, try
// it in the playground and download the file to publish it. The Slovak texts of a system
// (its name, description, groups and notes) are kept in its "i18n" part.
import { el, toast, confirmDialog } from './dom.js';
import { compileSystem, translationTemplate } from '../core/systems.js';
import {
  allSystemIds, getSystemSource, systemErrors, saveSystem, resetSystem, isSystemCustomized, isSystemBuiltIn, getSystem,
} from '../platform/registry.js';
import { download, readJsonFile } from '../platform/store.js';
import { t, loc, lang, LANGS, OTHER_LANGS } from '../platform/i18n.js';
import { guard, publishHelp } from './lecturer.js';
import { cleanupProof, notFound } from './pages.js';
import { ruleTable } from './write/table.js';
import { systemGuide, STARTERS } from './system-guide.js';

const ALL_ON = { logic: 'PL', paradigm: 'classical', theories: { robinson: true, order: true } };
const KIND_NAMES = { tree: 'Proof tree', sequent: 'Tree of sequents', fitch: 'Fitch lines' };
const langName = code => LANGS.find(([c]) => c === code)?.[1] || code;

/** Languages whose name, groups or notes the system does not translate yet. */
function untranslated(src) {
  if (!src || !Array.isArray(src.rules)) return [];
  return OTHER_LANGS.filter(code => {
    const tr = src.i18n?.[code];
    const tpl = translationTemplate(src, code);
    return !tr?.name || Object.keys(tpl.groups).some(g => !tr.groups?.[g] && t(g, {}, code) === g)
      || Object.keys(tpl.notes).some(n => !tr.notes?.[n] && t(tpl.notes[n], {}, code) === tpl.notes[n]);
  });
}

export function renderSystems(app) {
  if (!guard(app)) return;
  cleanupProof();
  const fileInput = el('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;
    try {
      const json = await readJsonFile(file);
      const errors = saveSystem(json);
      if (errors.length) toast(t('Not imported: {error}', { error: errors[0] }));
      else { toast(t('System "{id}" imported', { id: json.id })); renderSystems(app); }
    } catch (e) {
      toast(e.message);
    }
    fileInput.value = '';
  });
  const ids = allSystemIds();
  app.replaceChildren(el('div', { class: 'page' },
    el('a', { class: 'back', href: '#/lecturer' }, t('← Worlds and levels')),
    el('p', { class: 'kicker' }, t('Lecturer mode')),
    el('div', { class: 'page-head' }, el('h1', {}, t('Proof systems')),
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn', onclick: () => fileInput.click() }, t('Import system')), fileInput,
        el('a', { class: 'btn primary', href: '#/lecturer/system/new' }, t('+ New system')))),
    el('p', { class: 'sub' }, t('A proof system is a list of rules written as schemas. Students see them as the rule table, and the checker compares every step with them.')),
    el('div', { class: 'list' }, ...ids.map(id => {
      const sys = getSystem(id);
      const src = getSystemSource(id);
      const errs = systemErrors(id);
      const missing = untranslated(src);
      return el('div', { class: 'list-row' },
        el('span', { class: 'tile-icon' }, { tree: '⊢', sequent: '⊣', fitch: '|' }[src?.kind] || '?'),
        el('div', { class: 'list-main' },
          el('strong', {}, loc(src, 'name') || id),
          el('span', { class: 'note small' }, [
            id, KIND_NAMES[src?.kind] ? t(KIND_NAMES[src.kind]) : src?.kind, sys ? t('{n} rules', { n: sys.rules.filter(r => r.table).length }) : null,
            isSystemCustomized(id) ? (isSystemBuiltIn(id) ? t('changed in this browser') : t('new in this browser')) : t('from the site'),
          ].filter(Boolean).join(' · ')),
          missing.length ? el('span', { class: 'note small warn' }, t('Translation not complete: {langs}', { langs: missing.map(langName).join(', ') })) : null,
          errs.length ? el('span', { class: 'note err small' }, errs[0]) : null),
        el('div', { class: 'btn-row' },
          el('a', { class: 'btn small', href: `#/lecturer/system/${encodeURIComponent(id)}` }, t('Edit')),
          el('button', { class: 'btn small', onclick: () => download(`${id}.json`, src) }, t('Download')),
          sys ? el('a', { class: 'btn small', href: `#/playground?system=${encodeURIComponent(id)}` }, t('Try')) : null));
    })),
    el('div', { class: 'btn-row' },
      el('button', { class: 'btn', title: t('The list of systems the site loads: public/systems/index.json'), onclick: () => download('index.json', ids) }, t('Download systems/index.json'))),
    publishHelp(),
  ));
}

export function renderSystemEditor(app, id) {
  if (!guard(app)) return;
  cleanupProof();
  const isNew = id === 'new';
  const source = isNew ? STARTERS.tree : getSystemSource(id);
  if (!source) return notFound(app);

  const area = el('textarea', { class: 'code', spellcheck: 'false', rows: '28', 'aria-label': t('System as JSON') }, JSON.stringify(source, null, 2));
  const report = el('div', { class: 'feedback' });
  const preview = el('div', { class: 'preview' });
  let current = null;

  // The texts of the system in the other languages, as fields; they write into "i18n" of the JSON.
  const texts = el('div', { class: 'system-texts' });
  const drawTexts = json => {
    texts.replaceChildren(...OTHER_LANGS.map(code => translationFields(json, code, edit => {
      let j;
      try { j = JSON.parse(area.value); } catch { toast(t('Fix the JSON first')); return; }
      edit(j);
      area.value = JSON.stringify(j, null, 2);
      validate({ keepTexts: true });
    })));
  };

  const validate = ({ keepTexts = false } = {}) => {
    let json;
    try {
      json = JSON.parse(area.value);
    } catch (e) {
      current = null;
      report.replaceChildren(el('span', { class: 'note err' }, t('JSON error: {error}', { error: e.message })));
      return;
    }
    const { system, errors } = compileSystem(json);
    current = system ? json : null;
    if (!keepTexts) drawTexts(json);
    if (errors.length) {
      report.replaceChildren(el('ul', { class: 'errors' }, ...errors.map(e => el('li', { class: 'note err' }, e))));
      preview.replaceChildren();
      return;
    }
    const missing = untranslated(json);
    report.replaceChildren(...[
      el('span', { class: 'note' }, t('OK: {rules} rules in {groups} groups.', { rules: system.rules.length, groups: system.groups.length })),
      missing.length ? el('span', { class: 'note warn' }, ' ', t('Translation not complete: {langs}', { langs: missing.map(langName).join(', ') })) : null,
    ].filter(Boolean));
    preview.replaceChildren(
      el('h2', { class: 'side-title' }, t('Rule table as students see it ({lang})', { lang: langName(lang()) })),
      ruleTable(system, ALL_ON, { compact: true }));
  };
  let timer = null;
  area.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(validate, 250); });

  const guide = systemGuide({
    onStart: isNew ? async json => {
      const untouched = Object.values(STARTERS).some(x => JSON.stringify(x, null, 2) === area.value);
      if (!untouched && !await confirmDialog(t('Replace the text?'), t('The example replaces what you have written in the editor.'), t('Replace'), true)) return;
      area.value = JSON.stringify(json, null, 2);
      validate();
    } : null,
  });

  const save = () => {
    validate();
    if (!current) { toast(t('Fix the errors first')); return; }
    if (isNew && getSystemSource(current.id) && !confirm(t('A system "{id}" exists. Replace it?', { id: current.id }))) return;
    const errors = saveSystem(current);
    if (errors.length) { toast(errors[0]); return; }
    toast(t('Saved in this browser'));
    location.hash = `#/lecturer/system/${encodeURIComponent(current.id)}`;
  };

  app.replaceChildren(el('div', { class: 'page wide' },
    el('a', { class: 'back', href: '#/lecturer/systems' }, t('← Proof systems')),
    el('h1', {}, isNew ? t('New proof system') : t('Edit {name}', { name: loc(source, 'name') || id })),
    el('div', { class: 'btn-row' },
      el('button', { class: 'btn primary', onclick: save }, t('Save')),
      el('button', { class: 'btn', onclick: () => { validate(); if (current) download(`${current.id}.json`, current); } }, t('Download file')),
      !isNew && getSystem(id) ? el('a', { class: 'btn', href: `#/playground?system=${encodeURIComponent(id)}` }, t('Try in playground')) : null,
      !isNew && isSystemCustomized(id) ? el('button', {
        class: 'btn danger', onclick: async () => {
          if (await confirmDialog(t('Undo your changes?'), isSystemBuiltIn(id) ? t('The system goes back to the version of the site.') : t('This system exists only in this browser; it will be removed.'), t('Undo changes'), true)) {
            resetSystem(id);
            location.hash = '#/lecturer/systems';
          }
        },
      }, isSystemBuiltIn(id) ? t('Back to the site version') : t('Remove')) : null),
    report,
    el('div', { class: 'system-edit' },
      el('div', {}, area, texts, preview),
      guide)));
  validate();
}

/**
 * Fields for the texts of a system in one language: name, description, the headings of the
 * rule table and the notes of the rules. onEdit(fn) gets a function that changes the JSON.
 */
function translationFields(json, code, onEdit) {
  if (!json || typeof json !== 'object' || !Array.isArray(json.rules)) return el('div');
  const tr = json.i18n?.[code] || {};
  const tpl = translationTemplate(json, code);
  const known = x => { const s = t(x, {}, code); return s === x ? '' : s; };
  const set = (path, value) => onEdit(j => {
    const v = value.trim();
    j.i18n = j.i18n && typeof j.i18n === 'object' && !Array.isArray(j.i18n) ? j.i18n : {};
    const part = j.i18n[code] = j.i18n[code] || {};
    if (path.length === 1) { if (v) part[path[0]] = v; else delete part[path[0]]; } else {
      const [map, key] = path;
      part[map] = part[map] || {};
      if (v) part[map][key] = v; else delete part[map][key];
      if (!Object.keys(part[map]).length) delete part[map];
    }
    if (!Object.keys(part).length) delete j.i18n[code];
    if (!Object.keys(j.i18n).length) delete j.i18n;
  });
  const input = (path, value, placeholder, rows = 0) => {
    const attrs = { class: 'text-input', lang: code, placeholder: placeholder || '' };
    const node = rows ? el('textarea', { ...attrs, rows: String(rows) }, value || '') : el('input', { ...attrs, value: value || '' });
    node.addEventListener('input', () => set(path, node.value));
    return node;
  };
  const row = (label, english, control) => el('label', { class: 'text-row' },
    el('span', { class: 'text-label' }, el('strong', {}, label), english ? el('span', { class: 'note small' }, english) : null), control);
  const name = LANGS.find(([c]) => c === code)?.[1] || code;
  return el('details', { class: 'schema-help system-texts-lang', open: true },
    el('summary', {}, t('Texts in {lang}', { lang: name })),
    el('p', { class: 'note small' }, t('Students who chose {lang} see these texts; an empty field shows the text in grey, or the English one.', { lang: name })),
    row(t('Name'), json.name, input(['name'], tr.name, json.name)),
    row(t('Description'), '', input(['description'], tr.description, json.description, 3)),
    Object.keys(tpl.groups).length ? el('h3', { class: 'rule-group-title' }, t('Headings of the rule table')) : null,
    ...Object.keys(tpl.groups).map(g => row(g, '', input(['groups', g], tr.groups?.[g], known(g) || g))),
    Object.keys(tpl.notes).length ? el('h3', { class: 'rule-group-title' }, t('Notes of the rules')) : null,
    ...Object.entries(tpl.notes).map(([rule, note]) => row(rule, note, input(['notes', rule], tr.notes?.[rule], known(note) || note))));
}
