// Lecturer pages for proof systems: every system is a JSON file of rule schemas. A
// lecturer can change a system or make a new one here, see its rule table at once, try
// it in the playground and download the file to publish it.
import { el, toast, confirmDialog } from './dom.js';
import { compileSystem } from '../core/systems.js';
import {
  allSystemIds, getSystemSource, systemErrors, saveSystem, resetSystem, isSystemCustomized, isSystemBuiltIn, getSystem,
} from '../platform/registry.js';
import { download, readJsonFile } from '../platform/store.js';
import { guard, publishHelp } from './lecturer.js';
import { cleanupProof, notFound } from './pages.js';
import { ruleTable } from './write/table.js';
import { systemGuide, STARTERS } from './system-guide.js';

const ALL_ON = { logic: 'PL', paradigm: 'classical', theories: { robinson: true, order: true } };
const KIND_NAMES = { tree: 'Proof tree', sequent: 'Tree of sequents', fitch: 'Fitch lines' };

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
      if (errors.length) toast(`Not imported: ${errors[0]}`);
      else { toast(`System "${json.id}" imported`); renderSystems(app); }
    } catch (e) {
      toast(e.message);
    }
    fileInput.value = '';
  });
  const ids = allSystemIds();
  app.replaceChildren(el('div', { class: 'page' },
    el('a', { class: 'back', href: '#/lecturer' }, '← Worlds and levels'),
    el('p', { class: 'kicker' }, 'Lecturer mode'),
    el('div', { class: 'page-head' }, el('h1', {}, 'Proof systems'),
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn', onclick: () => fileInput.click() }, 'Import system'), fileInput,
        el('a', { class: 'btn primary', href: '#/lecturer/system/new' }, '+ New system'))),
    el('p', { class: 'sub' }, 'A proof system is a list of rules written as schemas. Students see them as the rule table, and the checker compares every step with them.'),
    el('div', { class: 'list' }, ...ids.map(id => {
      const sys = getSystem(id);
      const src = getSystemSource(id);
      const errs = systemErrors(id);
      return el('div', { class: 'list-row' },
        el('span', { class: 'tile-icon' }, { tree: '⊢', sequent: '⊣', fitch: '|' }[src?.kind] || '?'),
        el('div', { class: 'list-main' },
          el('strong', {}, src?.name || id),
          el('span', { class: 'note small' }, [
            id, KIND_NAMES[src?.kind] || src?.kind, sys ? `${sys.rules.filter(r => r.table).length} rules` : null,
            isSystemCustomized(id) ? (isSystemBuiltIn(id) ? 'changed in this browser' : 'new in this browser') : 'from the site',
          ].filter(Boolean).join(' · ')),
          errs.length ? el('span', { class: 'note err small' }, errs[0]) : null),
        el('div', { class: 'btn-row' },
          el('a', { class: 'btn small', href: `#/lecturer/system/${encodeURIComponent(id)}` }, 'Edit'),
          el('button', { class: 'btn small', onclick: () => download(`${id}.json`, src) }, 'Download'),
          sys ? el('a', { class: 'btn small', href: `#/playground?system=${encodeURIComponent(id)}` }, 'Try') : null));
    })),
    el('div', { class: 'btn-row' },
      el('button', { class: 'btn', title: 'The list of systems the site loads: public/systems/index.json', onclick: () => download('index.json', ids) }, 'Download systems/index.json')),
    publishHelp(),
  ));
}

export function renderSystemEditor(app, id) {
  if (!guard(app)) return;
  cleanupProof();
  const isNew = id === 'new';
  const source = isNew ? STARTERS.tree : getSystemSource(id);
  if (!source) return notFound(app);

  const area = el('textarea', { class: 'code', spellcheck: 'false', rows: '28', 'aria-label': 'System as JSON' }, JSON.stringify(source, null, 2));
  const report = el('div', { class: 'feedback' });
  const preview = el('div', { class: 'preview' });
  let current = null;

  const validate = () => {
    let json;
    try {
      json = JSON.parse(area.value);
    } catch (e) {
      current = null;
      report.replaceChildren(el('span', { class: 'note err' }, `JSON error: ${e.message}`));
      return;
    }
    const { system, errors } = compileSystem(json);
    current = system ? json : null;
    if (errors.length) {
      report.replaceChildren(el('ul', { class: 'errors' }, ...errors.map(e => el('li', { class: 'note err' }, e))));
      preview.replaceChildren();
      return;
    }
    report.replaceChildren(el('span', { class: 'note' }, `OK: ${system.rules.length} rules in ${system.groups.length} groups.`));
    preview.replaceChildren(el('h2', { class: 'side-title' }, 'Rule table as students see it'), ruleTable(system, ALL_ON, { compact: true }));
  };
  let timer = null;
  area.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(validate, 250); });

  const guide = systemGuide({
    onStart: isNew ? async json => {
      const untouched = Object.values(STARTERS).some(x => JSON.stringify(x, null, 2) === area.value);
      if (!untouched && !await confirmDialog('Replace the text?', 'The example replaces what you have written in the editor.', 'Replace', true)) return;
      area.value = JSON.stringify(json, null, 2);
      validate();
    } : null,
  });

  const save = () => {
    validate();
    if (!current) { toast('Fix the errors first'); return; }
    if (isNew && getSystemSource(current.id) && !confirm(`A system "${current.id}" exists. Replace it?`)) return;
    const errors = saveSystem(current);
    if (errors.length) { toast(errors[0]); return; }
    toast('Saved in this browser');
    location.hash = `#/lecturer/system/${encodeURIComponent(current.id)}`;
  };

  app.replaceChildren(el('div', { class: 'page wide' },
    el('a', { class: 'back', href: '#/lecturer/systems' }, '← Proof systems'),
    el('h1', {}, isNew ? 'New proof system' : `Edit ${source.name || id}`),
    el('div', { class: 'btn-row' },
      el('button', { class: 'btn primary', onclick: save }, 'Save'),
      el('button', { class: 'btn', onclick: () => { validate(); if (current) download(`${current.id}.json`, current); } }, 'Download file'),
      !isNew && getSystem(id) ? el('a', { class: 'btn', href: `#/playground?system=${encodeURIComponent(id)}` }, 'Try in playground') : null,
      !isNew && isSystemCustomized(id) ? el('button', {
        class: 'btn danger', onclick: async () => {
          if (await confirmDialog('Undo your changes?', isSystemBuiltIn(id) ? 'The system goes back to the version of the site.' : 'This system exists only in this browser; it will be removed.', 'Undo changes', true)) {
            resetSystem(id);
            location.hash = '#/lecturer/systems';
          }
        },
      }, isSystemBuiltIn(id) ? 'Back to the site version' : 'Remove') : null),
    report,
    el('div', { class: 'system-edit' },
      el('div', {}, area, preview),
      guide)));
  validate();
}
