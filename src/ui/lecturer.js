// Lecturer mode: log in, edit worlds and levels, share worlds as a JSON file.
// Titles and descriptions are written in every language of the interface (English and
// Slovak); students see the one they chose, or the other one when it is missing.
import { convertInputInPlace, toLogicSymbols } from '../core/symbols.js';
import {
  download, getContent, saveContent, resetContent, isContentCustomized, worldGroup, missingBuiltIns, addMissingBuiltIns, missingBuiltInTranslations, addBuiltInTranslations, findWorld, findLevel, newId, normalizeSettings,
  exportContent, importContent, readJsonFile,
} from '../platform/store.js';
import { login, logout, isLecturer } from '../platform/auth.js';
import { CATEGORIES } from '../platform/content.js';
import { listSystems, systemName } from '../platform/registry.js';
import { t, loc, setLoc, hasLoc, lang, LANGS, BASE_LANG, OTHER_LANGS } from '../platform/i18n.js';
import { el, modal, confirmDialog, toast, stars } from './dom.js';
import { settingsForm, goalProblem, syntaxHelp, cleanupProof, notFound } from './pages.js';

export function loginDialog() {
  return modal(t('Lecturer login'), close => {
    const pass = el('input', { type: 'password', class: 'text-input', autocomplete: 'current-password', 'aria-label': t('Password') });
    const err = el('div', { class: 'note err' });
    const submit = async () => {
      if (await login(pass.value)) close(true);
      else { err.textContent = t('Wrong password'); pass.select(); }
    };
    pass.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
    return [
      el('p', { class: 'note' }, t('Sign in to add and edit worlds and levels.')),
      el('label', { class: 'field' }, el('span', {}, t('Password')), pass),
      err,
      el('div', { class: 'modal-actions' },
        el('button', { class: 'btn', onclick: () => close(false) }, t('Cancel')),
        el('button', { class: 'btn primary', onclick: submit }, t('Log in'))),
    ];
  });
}

export function logoutLecturer() {
  logout();
  toast(t('Lecturer mode off'));
}

export function guard(app) {
  if (isLecturer()) return true;
  cleanupProof();
  app.replaceChildren(el('div', { class: 'page' }, el('h1', {}, t('Lecturer mode')), el('p', { class: 'sub' }, t('Log in as a lecturer to edit worlds and levels.'))));
  return false;
}

export const field = (label, control, hint) => el('label', { class: 'field' }, el('span', {}, label), control, hint ? el('span', { class: 'note small' }, hint) : null);

const langName = code => LANGS.find(([c]) => c === code)?.[1] || code;
const langShort = code => LANGS.find(([c]) => c === code)?.[2] || code;

/**
 * One field in every language: an input (or a textarea) for each, the chosen language first.
 * Returns { node, values() → { en, sk }, focus(), empty() }.
 */
export function langFields(label, obj, name, { rows = 0, placeholders = {}, hint } = {}) {
  const order = [lang(), ...LANGS.map(([c]) => c).filter(c => c !== lang())];
  const inputs = Object.fromEntries(order.map(code => {
    const value = hasLoc(obj, name, code) ? (code === BASE_LANG ? obj[name] : obj.i18n[code][name]) : '';
    const attrs = { class: 'text-input', lang: code, placeholder: placeholders[code] || '', 'aria-label': `${label} (${langName(code)})` };
    return [code, rows ? el('textarea', { ...attrs, rows: String(rows) }, value) : el('input', { ...attrs, value })];
  }));
  const badge = code => el('span', { class: 'lang-badge', title: langName(code) }, langShort(code));
  const node = el('div', { class: 'field' },
    el('span', {}, label),
    el('div', { class: 'lang-fields' }, ...order.map(code => el('label', { class: 'lang-field' }, badge(code), inputs[code]))),
    hint ? el('span', { class: 'note small' }, hint) : null);
  return {
    node,
    values: () => Object.fromEntries(order.map(code => [code, inputs[code].value.trim()])),
    focus: () => (order.map(c => inputs[c]).find(i => !i.value.trim()) || inputs[order[0]]).focus(),
    empty: () => order.every(c => !inputs[c].value.trim()),
  };
}

const applyFields = (obj, name, values) => { Object.entries(values).forEach(([code, v]) => setLoc(obj, name, code, v)); return obj; };

/** Languages in which a world or level has no title yet. */
export const missingLangs = obj => LANGS.map(([c]) => c).filter(c => !hasLoc(obj, 'title', c));

function translationNote(w) {
  const parts = OTHER_LANGS.concat(BASE_LANG).flatMap(code => {
    const levels = w.levels.filter(l => !hasLoc(l, 'title', code)).length;
    const world = !hasLoc(w, 'title', code);
    if (!levels && !world) return [];
    return [t('{lang}: {n} without translation', { lang: langShort(code), n: levels + (world ? 1 : 0) })];
  });
  return parts.length ? el('span', { class: 'note small warn', title: t('Titles that students in this language see only in the other one') }, parts.join(' · ')) : null;
}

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
      toast(t('Imported {n} worlds', { n }));
      renderLecturer(app);
    } catch (e) {
      toast(e.message);
    }
    fileInput.value = '';
  });
  app.replaceChildren(el('div', { class: 'page' },
    el('p', { class: 'kicker' }, t('Lecturer mode')),
    el('div', { class: 'page-head' }, el('h1', {}, t('Worlds and levels')),
      el('div', { class: 'btn-row' }, el('a', { class: 'btn', href: '#/lecturer/systems' }, t('Proof systems')), el('a', { class: 'btn primary', href: '#/lecturer/world/new' }, t('+ New world')))),
    el('p', { class: 'sub' }, t('Changes are saved in this browser. To publish them for everyone, download worlds.json and put it next to the site (see below).')),
    el('p', { class: 'note small' }, t('Write titles and descriptions in English and in Slovak. Students see the language they chose; where a text is missing, they see the other one.')),
    el('div', { class: 'btn-row' },
      el('button', { class: 'btn', onclick: exportContent }, t('Export worlds')),
      el('button', { class: 'btn', title: t('The file the site loads: public/worlds.json'), onclick: () => download('worlds.json', getContent()) }, t('Download worlds.json')),
      el('button', { class: 'btn', onclick: () => fileInput.click() }, t('Import worlds')), fileInput,
      el('button', {
        class: 'btn danger', disabled: !isContentCustomized(), onclick: async () => {
          if (await confirmDialog(t('Reset worlds?'), t('This replaces all worlds and levels with the built-in ones. Export first if you want to keep your changes.'), t('Reset'), true)) {
            resetContent();
            toast(t('Worlds reset'));
            renderLecturer(app);
          }
        },
      }, t('Reset to built-in worlds')),
      missingBuiltIns(content).length ? el('button', {
        class: 'btn', title: missingBuiltIns(content).map(w => loc(w, 'title')).join(', '), onclick: () => {
          const n = addMissingBuiltIns();
          toast(t('Added {n} built-in worlds', { n }));
          renderLecturer(app);
        },
      }, t('Add new built-in worlds ({n})', { n: missingBuiltIns(content).length })) : null,
      isContentCustomized() && missingBuiltInTranslations(content) ? el('button', {
        class: 'btn', title: t('Your saved worlds were edited before these texts existed. Only missing texts are added; nothing you wrote changes.'), onclick: () => {
          const n = addBuiltInTranslations();
          toast(t('Added {n} texts', { n }));
          renderLecturer(app);
        },
      }, t('Add the Slovak texts of the built-in worlds ({n})', { n: missingBuiltInTranslations(content) })) : null),
    el('div', { class: 'list' }, ...content.worlds.map((w, i) => el('div', { class: 'list-row' },
      el('span', { class: 'tile-icon' }, w.icon || '⊢'),
      el('div', { class: 'list-main' }, el('strong', {}, loc(w, 'title')), el('span', { class: 'note small' }, t('{n} levels', { n: w.levels.length })), translationNote(w)),
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn small', disabled: i === 0, title: t('Move up'), onclick: () => moveWorld(i, -1, app) }, '↑'),
        el('button', { class: 'btn small', disabled: i === content.worlds.length - 1, title: t('Move down'), onclick: () => moveWorld(i, 1, app) }, '↓'),
        el('a', { class: 'btn small', href: `#/world/${encodeURIComponent(w.id)}` }, t('Open')),
        el('a', { class: 'btn small', href: `#/lecturer/world/${encodeURIComponent(w.id)}` }, t('Edit')))))),
    publishHelp(),
  ));
}

export function publishHelp() {
  return el('section', { class: 'tile static publish' },
    el('h3', {}, t('Publish for everyone')),
    el('p', { class: 'tile-text' }, t('The site is static (GitHub Pages): it reads its tasks and proof systems from files next to index.html. To publish your changes:')),
    el('ol', { class: 'tile-text' },
      el('li', {}, t('Download worlds.json here, and the changed systems on the Proof systems page.')),
      el('li', {}, t('Put them into the public/ folder of the repository (public/worlds.json, public/systems/<id>.json; a new system also goes into public/systems/index.json).')),
      el('li', {}, t('Commit and push: the GitHub Pages workflow builds and publishes the site. On a site that is already built you can replace the same files in its folder directly.'))),
    el('p', { class: 'note small' }, t('Students see the new tasks after reloading the page. Their progress stays, because it is stored per level id.')));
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

  const title = langFields(t('Title'), world, 'title', { placeholders: { en: 'e.g. Propositional Logic', sk: 'napr. Výroková logika' } });
  const icon = el('input', { class: 'text-input short', value: world.icon || '', maxlength: '3', placeholder: '∧' });
  const desc = langFields(t('Description'), world, 'description', {
    rows: 3, placeholders: { en: 'What students practise in this world', sk: 'Čo si študenti v tomto svete precvičia' },
  });
  const group = worldGroup(world);
  const system = el('select', { class: 'text-input' }, ...listSystems().map(sys => el('option', { value: sys.id }, systemName(sys.id))));
  system.value = group.system;
  const category = el('select', { class: 'text-input' }, ...CATEGORIES.map(([v, n]) => el('option', { value: v }, t(n))));
  category.value = group.category;
  const err = el('div', { class: 'note err' });

  const save = () => {
    if (title.empty()) { err.textContent = t('Enter a title'); title.focus(); return; }
    const c = getContent();
    const data = { ...world, icon: icon.value.trim() || '⊢', system: system.value, category: category.value };
    applyFields(data, 'title', title.values());
    applyFields(data, 'description', desc.values());
    if (isNew) c.worlds.push(data);
    else c.worlds[c.worlds.findIndex(w => w.id === world.id)] = { ...findWorld(c, world.id), ...data, i18n: data.i18n, levels: findWorld(c, world.id).levels };
    if (!data.i18n) delete c.worlds.find(w => w.id === world.id).i18n;
    saveContent(c);
    toast(t('World saved'));
    location.hash = `#/world/${encodeURIComponent(world.id)}`;
  };

  const levels = isNew ? null : el('div', { class: 'list' }, ...world.levels.map((l, i) => el('div', { class: 'list-row' },
    el('span', { class: 'note' }, `${i + 1}.`),
    el('div', { class: 'list-main' },
      el('strong', {}, loc(l, 'title')),
      el('span', { class: 'note small' }, `${toLogicSymbols(l.goal)} · ${systemName(l.settings.system)} · ${stars(l.difficulty || 1)}`),
      missingLangs(l).length ? el('span', { class: 'note small warn' }, t('No title in: {langs}', { langs: missingLangs(l).map(langName).join(', ') })) : null),
    el('div', { class: 'btn-row' },
      el('button', { class: 'btn small', disabled: i === 0, title: t('Move up'), onclick: () => moveLevel(world.id, i, -1, app) }, '↑'),
      el('button', { class: 'btn small', disabled: i === world.levels.length - 1, title: t('Move down'), onclick: () => moveLevel(world.id, i, 1, app) }, '↓'),
      el('a', { class: 'btn small', href: `#/lecturer/level/${encodeURIComponent(world.id)}/${encodeURIComponent(l.id)}` }, t('Edit'))))));

  app.replaceChildren(el('div', { class: 'page narrow' },
    el('a', { class: 'back', href: isNew ? '#/lecturer' : `#/world/${encodeURIComponent(world.id)}` }, t('← Back')),
    el('h1', {}, isNew ? t('New world') : t('Edit world')),
    title.node,
    field(t('Icon'), icon, t('One or two symbols shown on the world card')),
    desc.node,
    field(t('Proof system'), system, t('The section of the worlds page')),
    field(t('Category'), category, t('As in the LogicProof examples')),
    err,
    el('div', { class: 'btn-row' },
      el('button', { class: 'btn primary', onclick: save }, t('Save world')),
      isNew ? null : el('button', {
        class: 'btn danger', onclick: async () => {
          if (await confirmDialog(t('Delete world?'), t('"{title}" and its {n} levels will be removed.', { title: loc(world, 'title'), n: world.levels.length }), t('Delete'), true)) {
            const c = getContent();
            c.worlds = c.worlds.filter(w => w.id !== world.id);
            saveContent(c);
            toast(t('World deleted'));
            location.hash = '#/lecturer';
          }
        },
      }, t('Delete world'))),
    isNew ? null : el('div', { class: 'page-head section' }, el('h2', {}, t('Levels')), el('a', { class: 'btn primary', href: `#/lecturer/level/${encodeURIComponent(world.id)}/new` }, t('+ New level'))),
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

  const title = langFields(t('Title'), level, 'title', { placeholders: { en: 'e.g. Commutativity of conjunction', sk: 'napr. Komutatívnosť konjunkcie' } });
  const desc = langFields(t('Description'), level, 'description', {
    rows: 2, placeholders: { en: 'A hint or the idea of the exercise', sk: 'Rada alebo myšlienka úlohy' },
    hint: t('Students open it as the hint of the task.'),
  });
  const difficulty = el('select', { class: 'text-input short' }, ...[1, 2, 3, 4, 5].map(n => el('option', { value: String(n) }, stars(n))));
  difficulty.value = String(level.difficulty || 1);
  const goal = el('input', { class: 'formula-input', value: toLogicSymbols(level.goal), spellcheck: 'false', autocomplete: 'off', placeholder: 'A ∧ B ⊢ B ∧ A' });
  const feedback = el('div', { class: 'feedback' });
  const form = settingsForm(level.settings);

  const check = () => {
    const p = goalProblem(goal.value, form.value());
    feedback.replaceChildren(p ? el('span', { class: p.warn ? 'note' : 'note err' }, p.text) : goal.value.trim() ? el('span', { class: 'note' }, t('✓ The goal is valid for these settings')) : '');
    return !p || p.warn;
  };
  goal.addEventListener('input', () => { convertInputInPlace(goal); check(); });
  form.onChange = check;

  const save = (thenOpen = false) => {
    if (title.empty()) { toast(t('Enter a title')); title.focus(); return; }
    if (!goal.value.trim() || !check()) { toast(t('Fix the goal first')); goal.focus(); return; }
    const c = getContent();
    const w = findWorld(c, world.id);
    const data = { ...level, difficulty: Number(difficulty.value), goal: goal.value.trim(), settings: form.value() };
    applyFields(data, 'title', title.values());
    applyFields(data, 'description', desc.values());
    const i = w.levels.findIndex(l => l.id === level.id);
    if (i === -1) w.levels.push(data); else w.levels[i] = data;
    saveContent(c);
    toast(t('Level saved'));
    location.hash = thenOpen ? `#/level/${encodeURIComponent(world.id)}/${encodeURIComponent(level.id)}` : `#/world/${encodeURIComponent(world.id)}`;
  };

  app.replaceChildren(el('div', { class: 'page narrow' },
    el('a', { class: 'back', href: `#/world/${encodeURIComponent(world.id)}` }, `← ${loc(world, 'title')}`),
    el('h1', {}, isNew ? t('New level') : t('Edit level')),
    title.node,
    desc.node,
    field(t('Difficulty'), difficulty),
    el('h2', { class: 'section' }, t('Proof mode')),
    form.node,
    field(t('Goal (formula or sequent Γ ⊢ φ)'), goal),
    feedback,
    el('div', { class: 'btn-row' },
      el('button', { class: 'btn primary', onclick: () => save(false) }, t('Save level')),
      el('button', { class: 'btn', onclick: () => save(true) }, t('Save and try it')),
      isNew ? null : el('button', {
        class: 'btn danger', onclick: async () => {
          if (await confirmDialog(t('Delete level?'), t('"{title}" will be removed from {world}.', { title: loc(level, 'title'), world: loc(world, 'title') }), t('Delete'), true)) {
            const c = getContent();
            const w = findWorld(c, world.id);
            w.levels = w.levels.filter(l => l.id !== level.id);
            saveContent(c);
            toast(t('Level deleted'));
            location.hash = `#/world/${encodeURIComponent(world.id)}`;
          }
        },
      }, t('Delete level'))),
    syntaxHelp(),
  ));
  check();
  title.focus();
}
