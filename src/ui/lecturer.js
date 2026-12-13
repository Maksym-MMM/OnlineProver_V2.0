// Lecturer mode: log in, edit worlds and levels, share worlds as a JSON file.
import { convertInputInPlace, toLogicSymbols } from '../core/symbols.js';
import {
  download, getContent, saveContent, resetContent, isContentCustomized, worldGroup, missingBuiltIns, addMissingBuiltIns, findWorld, findLevel, newId, normalizeSettings,
  exportContent, importContent, readJsonFile,
} from '../platform/store.js';
import { login, logout, isLecturer } from '../platform/auth.js';
import { CATEGORIES } from '../platform/content.js';
import { listSystems, systemName } from '../platform/registry.js';
import { el, modal, confirmDialog, toast, stars } from './dom.js';
import { settingsForm, goalProblem, syntaxHelp, cleanupProof, notFound } from './pages.js';

export function loginDialog() {
  return modal('Lecturer login', close => {
    const pass = el('input', { type: 'password', class: 'text-input', autocomplete: 'current-password', 'aria-label': 'Password' });
    const err = el('div', { class: 'note err' });
    const submit = async () => {
      if (await login(pass.value)) close(true);
      else { err.textContent = 'Wrong password'; pass.select(); }
    };
    pass.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
    return [
      el('p', { class: 'note' }, 'Sign in to add and edit worlds and levels.'),
      el('label', { class: 'field' }, el('span', {}, 'Password'), pass),
      err,
      el('div', { class: 'modal-actions' },
        el('button', { class: 'btn', onclick: () => close(false) }, 'Cancel'),
        el('button', { class: 'btn primary', onclick: submit }, 'Log in')),
    ];
  });
}

export function logoutLecturer() {
  logout();
  toast('Lecturer mode off');
}

export function guard(app) {
  if (isLecturer()) return true;
  cleanupProof();
  app.replaceChildren(el('div', { class: 'page' }, el('h1', {}, 'Lecturer mode'), el('p', { class: 'sub' }, 'Log in as a lecturer to edit worlds and levels.')));
  return false;
}

export const field = (label, control, hint) => el('label', { class: 'field' }, el('span', {}, label), control, hint ? el('span', { class: 'note small' }, hint) : null);

// ---------- lecturer dashboard ----------

export function renderLecturer(app) {
  if (!guard(app)) return;
  cleanupProof();
  const content = getContent();
  const fileInput = el('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;
    try {
      const n = importContent(await readJsonFile(file));
      toast(`Imported ${n} world${n === 1 ? '' : 's'}`);
      renderLecturer(app);
    } catch (e) {
      toast(e.message);
    }
    fileInput.value = '';
  });
  app.replaceChildren(el('div', { class: 'page' },
    el('p', { class: 'kicker' }, 'Lecturer mode'),
    el('div', { class: 'page-head' }, el('h1', {}, 'Worlds and levels'),
      el('div', { class: 'btn-row' }, el('a', { class: 'btn', href: '#/lecturer/systems' }, 'Proof systems'), el('a', { class: 'btn primary', href: '#/lecturer/world/new' }, '+ New world'))),
    el('p', { class: 'sub' }, 'Changes are saved in this browser. To publish them for everyone, download worlds.json and put it next to the site (see below).'),
    el('div', { class: 'btn-row' },
      el('button', { class: 'btn', onclick: exportContent }, 'Export worlds'),
      el('button', { class: 'btn', title: 'The file the site loads: public/worlds.json', onclick: () => download('worlds.json', getContent()) }, 'Download worlds.json'),
      el('button', { class: 'btn', onclick: () => fileInput.click() }, 'Import worlds'), fileInput,
      el('button', {
        class: 'btn danger', disabled: !isContentCustomized(), onclick: async () => {
          if (await confirmDialog('Reset worlds?', 'This replaces all worlds and levels with the built-in ones. Export first if you want to keep your changes.', 'Reset', true)) {
            resetContent();
            toast('Worlds reset');
            renderLecturer(app);
          }
        },
      }, 'Reset to built-in worlds'),
      missingBuiltIns(content).length ? el('button', {
        class: 'btn', title: missingBuiltIns(content).map(w => w.title).join(', '), onclick: () => {
          const n = addMissingBuiltIns();
          toast(`Added ${n} built-in world${n === 1 ? '' : 's'}`);
          renderLecturer(app);
        },
      }, `Add new built-in worlds (${missingBuiltIns(content).length})`) : null),
    el('div', { class: 'list' }, ...content.worlds.map((w, i) => el('div', { class: 'list-row' },
      el('span', { class: 'tile-icon' }, w.icon || '⊢'),
      el('div', { class: 'list-main' }, el('strong', {}, w.title), el('span', { class: 'note small' }, `${w.levels.length} levels`)),
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn small', disabled: i === 0, title: 'Move up', onclick: () => moveWorld(i, -1, app) }, '↑'),
        el('button', { class: 'btn small', disabled: i === content.worlds.length - 1, title: 'Move down', onclick: () => moveWorld(i, 1, app) }, '↓'),
        el('a', { class: 'btn small', href: `#/world/${encodeURIComponent(w.id)}` }, 'Open'),
        el('a', { class: 'btn small', href: `#/lecturer/world/${encodeURIComponent(w.id)}` }, 'Edit'))))),
    publishHelp(),
  ));
}

export function publishHelp() {
  return el('section', { class: 'tile static publish' },
    el('h3', {}, 'Publish for everyone'),
    el('p', { class: 'tile-text' }, 'The site is static (GitHub Pages): it reads its tasks and proof systems from files next to index.html. To publish your changes:'),
    el('ol', { class: 'tile-text' },
      el('li', {}, 'Download worlds.json here, and the changed systems on the Proof systems page.'),
      el('li', {}, 'Put them into the public/ folder of the repository (public/worlds.json, public/systems/<id>.json; a new system also goes into public/systems/index.json).'),
      el('li', {}, 'Commit and push: the GitHub Pages workflow builds and publishes the site. On a site that is already built you can replace the same files in its folder directly.')),
    el('p', { class: 'note small' }, 'Students see the new tasks after reloading the page. Their progress stays, because it is stored per level id.'));
}

function moveWorld(i, d, app) {
  const content = getContent();
  const [w] = content.worlds.splice(i, 1);
  content.worlds.splice(i + d, 0, w);
  saveContent(content);
  renderLecturer(app);
}

// ---------- world editor ----------

export function renderWorldEditor(app, worldId) {
  if (!guard(app)) return;
  cleanupProof();
  const content = getContent();
  const isNew = worldId === 'new';
  const world = isNew ? { id: newId('world'), title: '', description: '', icon: '⊢', levels: [] } : findWorld(content, worldId);
  if (!world) return notFound(app);

  const title = el('input', { class: 'text-input', value: world.title, placeholder: 'e.g. Propositional Logic' });
  const icon = el('input', { class: 'text-input short', value: world.icon || '', maxlength: '3', placeholder: '∧' });
  const desc = el('textarea', { class: 'text-input', rows: '3', placeholder: 'What students practise in this world' }, world.description || '');
  const group = worldGroup(world);
  const system = el('select', { class: 'text-input' }, ...listSystems().map(sys => el('option', { value: sys.id }, sys.name)));
  system.value = group.system;
  const category = el('select', { class: 'text-input' }, ...CATEGORIES.map(([v, n]) => el('option', { value: v }, n)));
  category.value = group.category;
  const err = el('div', { class: 'note err' });

  const save = () => {
    if (!title.value.trim()) { err.textContent = 'Enter a title'; title.focus(); return; }
    const c = getContent();
    const data = { ...world, title: title.value.trim(), icon: icon.value.trim() || '⊢', description: desc.value.trim(), system: system.value, category: category.value };
    if (isNew) c.worlds.push(data);
    else c.worlds[c.worlds.findIndex(w => w.id === world.id)] = { ...findWorld(c, world.id), ...data, levels: findWorld(c, world.id).levels };
    saveContent(c);
    toast('World saved');
    location.hash = `#/world/${encodeURIComponent(world.id)}`;
  };

  const levels = isNew ? null : el('div', { class: 'list' }, ...world.levels.map((l, i) => el('div', { class: 'list-row' },
    el('span', { class: 'note' }, `${i + 1}.`),
    el('div', { class: 'list-main' }, el('strong', {}, l.title), el('span', { class: 'note small' }, `${toLogicSymbols(l.goal)} · ${systemName(l.settings.system)} · ${stars(l.difficulty || 1)}`)),
    el('div', { class: 'btn-row' },
      el('button', { class: 'btn small', disabled: i === 0, title: 'Move up', onclick: () => moveLevel(world.id, i, -1, app) }, '↑'),
      el('button', { class: 'btn small', disabled: i === world.levels.length - 1, title: 'Move down', onclick: () => moveLevel(world.id, i, 1, app) }, '↓'),
      el('a', { class: 'btn small', href: `#/lecturer/level/${encodeURIComponent(world.id)}/${encodeURIComponent(l.id)}` }, 'Edit')))));

  app.replaceChildren(el('div', { class: 'page narrow' },
    el('a', { class: 'back', href: isNew ? '#/lecturer' : `#/world/${encodeURIComponent(world.id)}` }, '← Back'),
    el('h1', {}, isNew ? 'New world' : 'Edit world'),
    field('Title', title),
    field('Icon', icon, 'One or two symbols shown on the world card'),
    field('Description', desc),
    field('Proof system', system, 'The section of the worlds page'),
    field('Category', category, 'As in the LogicProof examples'),
    err,
    el('div', { class: 'btn-row' },
      el('button', { class: 'btn primary', onclick: save }, 'Save world'),
      isNew ? null : el('button', {
        class: 'btn danger', onclick: async () => {
          if (await confirmDialog('Delete world?', `"${world.title}" and its ${world.levels.length} levels will be removed.`, 'Delete', true)) {
            const c = getContent();
            c.worlds = c.worlds.filter(w => w.id !== world.id);
            saveContent(c);
            toast('World deleted');
            location.hash = '#/lecturer';
          }
        },
      }, 'Delete world')),
    isNew ? null : el('div', { class: 'page-head section' }, el('h2', {}, 'Levels'), el('a', { class: 'btn primary', href: `#/lecturer/level/${encodeURIComponent(world.id)}/new` }, '+ New level')),
    levels,
  ));
  title.focus();
}

function moveLevel(worldId, i, d, app) {
  const c = getContent();
  const w = findWorld(c, worldId);
  const [l] = w.levels.splice(i, 1);
  w.levels.splice(i + d, 0, l);
  saveContent(c);
  renderWorldEditor(app, worldId);
}

// ---------- level editor ----------

export function renderLevelEditor(app, worldId, levelId) {
  if (!guard(app)) return;
  cleanupProof();
  const content = getContent();
  const world = findWorld(content, worldId);
  if (!world) return notFound(app);
  const isNew = levelId === 'new';
  const found = isNew ? null : findLevel(content, worldId, levelId);
  if (!isNew && !found) return notFound(app);
  const group = worldGroup(world);
  const level = found?.level || {
    id: newId('level'), title: '', description: '', difficulty: 1, goal: '',
    settings: normalizeSettings({ system: group.system, logic: group.category === 'propositional' ? 'VL' : 'PL', theories: { robinson: group.category === 'theories' } }),
  };

  const title = el('input', { class: 'text-input', value: level.title, placeholder: 'e.g. Commutativity of conjunction' });
  const desc = el('textarea', { class: 'text-input', rows: '2', placeholder: 'A hint or the idea of the exercise' }, level.description || '');
  const difficulty = el('select', { class: 'text-input short' }, ...[1, 2, 3, 4, 5].map(n => el('option', { value: String(n) }, stars(n))));
  difficulty.value = String(level.difficulty || 1);
  const goal = el('input', { class: 'formula-input', value: toLogicSymbols(level.goal), spellcheck: 'false', autocomplete: 'off', placeholder: 'A ∧ B ⊢ B ∧ A' });
  const feedback = el('div', { class: 'feedback' });
  const form = settingsForm(level.settings);

  const check = () => {
    const p = goalProblem(goal.value, form.value());
    feedback.replaceChildren(p ? el('span', { class: p.warn ? 'note' : 'note err' }, p.text) : goal.value.trim() ? el('span', { class: 'note' }, '✓ The goal is valid for these settings') : '');
    return !p || p.warn;
  };
  goal.addEventListener('input', () => { convertInputInPlace(goal); check(); });
  form.onChange = check;

  const save = (thenOpen = false) => {
    if (!title.value.trim()) { toast('Enter a title'); title.focus(); return; }
    if (!goal.value.trim() || !check()) { toast('Fix the goal first'); goal.focus(); return; }
    const c = getContent();
    const w = findWorld(c, world.id);
    const data = { ...level, title: title.value.trim(), description: desc.value.trim(), difficulty: Number(difficulty.value), goal: goal.value.trim(), settings: form.value() };
    const i = w.levels.findIndex(l => l.id === level.id);
    if (i === -1) w.levels.push(data); else w.levels[i] = data;
    saveContent(c);
    toast('Level saved');
    location.hash = thenOpen ? `#/level/${encodeURIComponent(world.id)}/${encodeURIComponent(level.id)}` : `#/world/${encodeURIComponent(world.id)}`;
  };

  app.replaceChildren(el('div', { class: 'page narrow' },
    el('a', { class: 'back', href: `#/world/${encodeURIComponent(world.id)}` }, `← ${world.title}`),
    el('h1', {}, isNew ? 'New level' : 'Edit level'),
    field('Title', title),
    field('Description', desc),
    field('Difficulty', difficulty),
    el('h2', { class: 'section' }, 'Proof mode'),
    form.node,
    field('Goal (formula or sequent Γ ⊢ φ)', goal),
    feedback,
    el('div', { class: 'btn-row' },
      el('button', { class: 'btn primary', onclick: () => save(false) }, 'Save level'),
      el('button', { class: 'btn', onclick: () => save(true) }, 'Save and try it'),
      isNew ? null : el('button', {
        class: 'btn danger', onclick: async () => {
          if (await confirmDialog('Delete level?', `"${level.title}" will be removed from ${world.title}.`, 'Delete', true)) {
            const c = getContent();
            const w = findWorld(c, world.id);
            w.levels = w.levels.filter(l => l.id !== level.id);
            saveContent(c);
            toast('Level deleted');
            location.hash = `#/world/${encodeURIComponent(world.id)}`;
          }
        },
      }, 'Delete level')),
    syntaxHelp(),
  ));
  check();
  title.focus();
}
