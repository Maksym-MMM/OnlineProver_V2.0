// Platform pages: worlds, levels of a world, a level, the playground and progress.
import { ParseError } from '../parser/parse.js';
import { parseGoal, asFormula } from '../core/goal.js';
import { counterexample, isPropositional } from '../core/formula.js';
import { convertInputInPlace, toLogicSymbols } from '../core/symbols.js';
import {
  getContent, findWorld, findLevel, isSolved, isUnlocked, markSolved, getProgress, getShowAll, setShowAll,
  exportProgress, importProgress, clearProgress, readJsonFile, normalizeSettings, worldGroup,
} from '../platform/store.js';
import { CATEGORIES } from '../platform/content.js';
import { listSystems, getSystem, systemName, theoryName } from '../platform/registry.js';
import { buildTask, mountWriter } from './write/index.js';
import { isLecturer } from '../platform/auth.js';
import { t, loc, lang } from '../platform/i18n.js';
import { el, stars, valuation, confirmDialog, toast, settingsChips } from './dom.js';

function page(...children) {
  return el('div', { class: 'page' }, ...children);
}

const solvedCount = world => world.levels.filter(l => isSolved(l.id)).length;

// ---------- worlds ----------

function worldTile(w) {
  const done = solvedCount(w);
  const pct = w.levels.length ? Math.round((100 * done) / w.levels.length) : 0;
  return el('a', { class: 'tile', href: `#/world/${encodeURIComponent(w.id)}` },
    el('div', { class: 'tile-head' }, el('span', { class: 'tile-icon' }, w.icon || '⊢'), el('h3', {}, loc(w, 'title'))),
    el('p', { class: 'tile-text' }, loc(w, 'description')),
    el('div', { class: 'tile-foot' },
      el('span', {}, t('{done} / {n} levels', { done, n: w.levels.length })), el('span', {}, `${pct}%`)),
    el('div', { class: 'bar' }, el('span', { style: `width:${pct}%` })));
}

export function renderWorlds(app) {
  const content = getContent();
  const lecturer = isLecturer();
  app.replaceChildren(page(
    el('p', { class: 'kicker' }, t('Worlds')),
    el('div', { class: 'page-head' },
      el('h1', {}, t('Choose a World')),
      lecturer ? el('a', { class: 'btn primary', href: '#/lecturer/world/new' }, t('+ New world')) : null),
    el('p', { class: 'sub' }, t('Solve natural deduction and sequent calculus exercises. Your progress is saved in this browser.')),
    ...listSystems().map(({ id: system }) => {
      const worlds = content.worlds.filter(w => worldGroup(w).system === system);
      if (!worlds.length) return null;
      return el('section', { class: 'system-section' },
        el('h2', { class: 'system-title' }, systemName(system)),
        ...CATEGORIES.map(([category, categoryName]) => {
          const inCat = worlds.filter(w => worldGroup(w).category === category);
          return inCat.length ? el('div', { class: 'category' },
            el('h3', { class: 'category-title' }, t(categoryName)),
            el('div', { class: 'grid' }, ...inCat.map(worldTile))) : null;
        }));
    }),
    el('section', { class: 'system-section' },
      el('h2', { class: 'system-title' }, t('Your own formula')),
      el('div', { class: 'grid' },
        el('a', { class: 'tile ghost-tile', href: '#/playground' },
          el('div', { class: 'tile-head' }, el('span', { class: 'tile-icon' }, '✎'), el('h3', {}, t('Playground'))),
          el('p', { class: 'tile-text' }, t('Prove your own formula in any mode: Gentzen, Fitch or sequent calculus. Nothing is saved.'))))),
  ));
}

// ---------- levels of a world ----------

export function renderWorld(app, worldId) {
  const content = getContent();
  const world = findWorld(content, worldId);
  if (!world) return notFound(app);
  const lecturer = isLecturer();
  const all = lecturer || getShowAll();
  app.replaceChildren(page(
    el('a', { class: 'back', href: '#/' }, t('← Back to worlds')),
    el('div', { class: 'page-head' },
      el('div', { class: 'title-with-icon' }, el('span', { class: 'tile-icon big' }, world.icon || '⊢'), el('h1', {}, loc(world, 'title'))),
      lecturer ? el('div', { class: 'btn-row' },
        el('a', { class: 'btn', href: `#/lecturer/world/${encodeURIComponent(world.id)}` }, t('Edit world')),
        el('a', { class: 'btn primary', href: `#/lecturer/level/${encodeURIComponent(world.id)}/new` }, t('+ New level'))) : null),
    el('p', { class: 'sub' }, loc(world, 'description')),
    el('div', { class: 'grid levels' },
      ...world.levels.map((l, i) => {
        const open = isUnlocked(world, i, all);
        const solved = isSolved(l.id);
        const href = `#/level/${encodeURIComponent(world.id)}/${encodeURIComponent(l.id)}`;
        const description = loc(l, 'description');
        return el(open ? 'a' : 'div', { class: 'tile level' + (open ? '' : ' locked') + (solved ? ' solved' : ''), href: open ? href : null },
          el('div', { class: 'tile-head' },
            el('h3', {}, `${i + 1}. ${loc(l, 'title')}`),
            el('span', { class: 'state' }, solved ? '✓' : open ? '▷' : '🔒')),
          el('div', { class: 'stars', title: t('Difficulty {n} of 5', { n: l.difficulty || 1 }) }, stars(l.difficulty || 1)),
          el('p', { class: 'tile-formula' }, toLogicSymbols(l.goal)),
          description && lecturer ? el('p', { class: 'tile-text' }, description) : null,
          el('div', { class: 'chips-row' }, el('span', { class: 'chip' }, systemName(l.settings.system))),
          lecturer ? el('a', { class: 'edit-link', href: `#/lecturer/level/${encodeURIComponent(world.id)}/${encodeURIComponent(l.id)}`, onclick: e => e.stopPropagation() }, t('Edit')) : null);
      })),
    world.levels.length ? null : el('p', { class: 'empty' }, t('This world has no levels yet.')),
  ));
}

// ---------- a level ----------

let unmount = null;
export function cleanupProof() {
  unmount?.();
  unmount = null;
}

export function renderLevel(app, worldId, levelId) {
  const content = getContent();
  const found = findLevel(content, worldId, levelId);
  if (!found) return notFound(app);
  const { world, level, index } = found;
  if (!isUnlocked(world, index, isLecturer() || getShowAll())) {
    toast(t('Solve the previous level first'));
    location.hash = `#/world/${encodeURIComponent(world.id)}`;
    return;
  }
  const next = world.levels[index + 1];
  const settings = normalizeSettings(level.settings);
  mountProof(app, { title: `${index + 1}. ${loc(level, 'title')}`, goal: level.goal, settings, description: loc(level, 'description') }, {
    back: { href: `#/world/${encodeURIComponent(world.id)}`, label: loc(world, 'title') },
    saved: getProgress()[level.id]?.system === settings.system ? getProgress()[level.id]?.solution : null,
    onSolved: info => {
      const first = !isSolved(level.id);
      markSolved(level.id, { worldId: world.id, goal: level.goal, ...info });
      celebrate(first, next ? `#/level/${encodeURIComponent(world.id)}/${encodeURIComponent(next.id)}` : `#/world/${encodeURIComponent(world.id)}`, !!next);
    },
  });
}

function mountProof(app, spec, hooks) {
  cleanupProof();
  const system = getSystem(spec.settings.system);
  let task;
  try {
    if (!system) throw new Error(t('The proof system "{id}" is not available', { id: spec.settings.system }));
    task = buildTask(spec.goal, spec.settings, system);
  } catch (e) {
    app.replaceChildren(page(el('h1', {}, t('This task cannot be opened')), el('p', { class: 'note err' }, e.message)));
    return;
  }
  const holder = el('div', { class: 'proof-holder' });
  app.replaceChildren(holder);
  unmount = mountWriter(holder, system, {
    task, title: spec.title, description: spec.description, chips: settingsChips(spec.settings),
    back: hooks.back, onSolved: hooks.onSolved, saved: hooks.saved,
  });
}

function celebrate(first, nextHref, hasNext) {
  const box = el('div', { class: 'celebrate', role: 'status' },
    el('strong', {}, first ? t('Level solved!') : t('Solved again.')),
    el('span', { class: 'note' }, t('Your solution is saved in this browser.')),
    el('a', { class: 'btn primary', href: nextHref }, hasNext ? t('Next level →') : t('Back to the world')));
  document.querySelector('.findings')?.append(box);
}

// ---------- playground ----------

export function renderPlayground(app, query) {
  const q = new URLSearchParams(query || '');
  if (q.get('f')) {
    const settings = normalizeSettings({
      system: q.get('system') || 'nd', logic: q.get('logic') || 'VL', paradigm: q.get('paradigm') || 'classical',
      theories: { robinson: q.get('robinson') === '1', order: q.get('order') === '1' },
    });
    return mountProof(app, { title: t('Playground'), goal: q.get('f'), settings }, { back: { href: `#/playground?${draftQuery(q)}`, label: t('Playground') } });
  }
  cleanupProof();
  const s = normalizeSettings({
    system: q.get('system') || 'nd', logic: q.get('logic') || 'VL', paradigm: q.get('paradigm') || 'classical',
    theories: { robinson: q.get('robinson') === '1', order: q.get('order') === '1' },
  });
  const form = settingsForm(s);
  const input = el('input', { class: 'formula-input', value: q.get('draft') || '', spellcheck: 'false', autocomplete: 'off', placeholder: '(A ⇒ B) ∧ (A ⇒ C) ⇒ (A ⇒ B ∧ C)', 'aria-label': t('Formula to prove') });
  const feedback = el('div', { class: 'feedback' });
  const prove = el('button', { class: 'btn primary', onclick: () => start() }, t('Prove'));
  const update = () => {
    const err = goalProblem(input.value, form.value());
    feedback.replaceChildren(err ? el('span', { class: err.warn ? 'note' : 'note err' }, err.text) : '');
    prove.disabled = !input.value.trim() || (err && !err.warn);
  };
  const start = () => {
    if (prove.disabled) return;
    const v = form.value();
    const p = new URLSearchParams({ f: input.value.trim(), system: v.system, logic: v.logic, paradigm: v.paradigm });
    if (v.theories.robinson) p.set('robinson', '1');
    if (v.theories.order) p.set('order', '1');
    location.hash = `#/playground?${p}`;
  };
  input.addEventListener('input', () => { convertInputInPlace(input); update(); });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') start(); });
  form.onChange = update;
  app.replaceChildren(page(
    el('a', { class: 'back', href: '#/' }, t('← Back to worlds')),
    el('h1', {}, t('Playground')),
    el('p', { class: 'sub' }, t('Choose the proof system and logic, then enter a formula or a sequent Γ ⊢ φ.')),
    form.node,
    el('div', { class: 'input-row' }, input, prove),
    feedback,
    syntaxHelp(),
  ));
  update();
  input.focus();
}

function draftQuery(q) {
  const p = new URLSearchParams(q);
  p.set('draft', p.get('f'));
  p.delete('f');
  return p.toString();
}

/** Checks a goal against the settings. Returns null, { text } (error) or { text, warn } (warning). */
export function goalProblem(text, settings) {
  if (!text.trim()) return null;
  try {
    const { ant, suc } = parseGoal(text, getSystem(settings.system), settings);
    const all = [...ant, ...suc];
    if (settings.logic === 'VL' && !all.every(isPropositional)) {
      return { text: t('Quantifiers, terms and equality need predicate logic') };
    }
    const cex = counterexample(ant, asFormula(suc));
    if (cex) return { text: t('Not provable — counterexample: {v}', { v: valuation(cex) }), warn: true };
    return null;
  } catch (e) {
    return { text: e instanceof ParseError ? e.message : t('Could not parse the formula') };
  }
}

const KIND_HINTS = { tree: 'Proof tree', sequent: 'Tree of sequents', fitch: 'Lines with boxes' };

/** Mode selection as in the LogicProof start screen. */
export function settingsForm(initial) {
  const v = normalizeSettings(initial);
  const form = { onChange: null, value: () => normalizeSettings(JSON.parse(JSON.stringify(v))) };
  const group = (title, name, options, get, set) => el('fieldset', { class: 'opt-group' },
    el('legend', {}, title),
    ...options.map(([value, label, hint]) => el('label', { class: 'opt' + (get() === value ? ' on' : '') },
      el('input', { type: 'radio', name, value, checked: get() === value, onchange: () => { set(value); refresh(); } }),
      el('span', { class: 'opt-label' }, label), hint ? el('span', { class: 'opt-hint' }, hint) : null)));
  const node = el('div', { class: 'settings' });
  const refresh = () => {
    const theoriesOn = v.logic === 'PL' && getSystem(v.system)?.theories !== false;
    if (!theoriesOn) v.theories = { robinson: false, order: false };
    node.replaceChildren(
      group(t('Proof system'), 'system', listSystems().map(sys => [sys.id, systemName(sys.id), KIND_HINTS[sys.kind] ? t(KIND_HINTS[sys.kind]) : sys.kind]), () => v.system, x => { v.system = x; }),
      group(t('Logic level'), 'logic', [['VL', t('Propositional logic'), '∧, ∨, ⇒, ¬'], ['PL', t('Predicate logic'), t('∀, ∃, terms, equality')]], () => v.logic, x => { v.logic = x; }),
      group(t('Logic paradigm'), 'paradigm', [['classical', t('Classical')], ['intuitionistic', t('Intuitionistic')]], () => v.paradigm, x => { v.paradigm = x; }),
      el('fieldset', { class: 'opt-group' + (theoriesOn ? '' : ' disabled') },
        el('legend', {}, t('Theories')),
        ...['robinson', 'order'].map(k => el('label', { class: 'opt' + (v.theories[k] ? ' on' : '') },
          el('input', { type: 'checkbox', checked: v.theories[k], disabled: !theoriesOn, onchange: e => { v.theories[k] = e.target.checked; refresh(); } }),
          el('span', { class: 'opt-label' }, theoryName(k)))),
        theoriesOn ? null : el('span', { class: 'opt-hint' }, v.logic === 'PL' ? t('Not in this proof system') : t('Predicate logic only'))),
    );
    form.onChange?.();
  };
  refresh();
  form.node = node;
  return form;
}

export function syntaxHelp() {
  const items = [['⇒', 'implication', ['->', '=>']], ['∧', 'conjunction', ['&', '/\\']], ['∨', 'disjunction', ['|', '\\/']],
    ['¬', 'negation', ['~', '!']], ['⊥', 'falsum', ['_|_']], ['⊢', 'turnstile', ['|-']],
    ['∀', 'for all', ['forall']], ['∃', 'exists', ['exists']], ['≠', 'not equal', ['!=']]];
  return el('section', { class: 'syntax', 'aria-label': t('Input syntax') },
    el('h2', { class: 'side-title' }, t('How to type symbols')),
    el('div', { class: 'syntax-grid' }, ...items.map(([s, name, keys]) => el('div', { class: 'syntax-item' },
      el('span', { class: 'syntax-sym' }, s), el('span', { class: 'syntax-name' }, t(name)),
      el('span', { class: 'syntax-keys' }, ...keys.map(k => el('kbd', {}, k)))))));
}

// ---------- progress ----------

export function renderProgress(app) {
  cleanupProof();
  const content = getContent();
  const progress = getProgress();
  const levels = content.worlds.flatMap(w => w.levels.map(l => ({ w, l })));
  const solved = levels.filter(x => progress[x.l.id]?.solved);
  const fileInput = el('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;
    try {
      const n = importProgress(await readJsonFile(file));
      toast(t('Imported {n} solved levels', { n }));
      renderProgress(app);
    } catch (e) {
      toast(e.message);
    }
    fileInput.value = '';
  });
  app.replaceChildren(page(
    el('h1', {}, t('Your Progress')),
    el('p', { class: 'sub' }, t('Review your progress and move your saved work between computers.')),
    el('div', { class: 'grid two' },
      el('div', { class: 'tile static' },
        el('h3', {}, t('Save a copy')),
        el('p', { class: 'tile-text' }, t('Download your solved levels with their proofs, for backup, submission or another computer.')),
        el('button', { class: 'btn primary', onclick: exportProgress }, t('Export progress'))),
      el('div', { class: 'tile static' },
        el('h3', {}, t('Continue from a backup')),
        el('p', { class: 'tile-text' }, t('Merge solved levels from an OnlineProver export. Imported levels replace local ones with the same id.')),
        el('button', { class: 'btn', onclick: () => fileInput.click() }, t('Import progress')), fileInput)),
    el('div', { class: 'tile static danger-zone' },
      el('div', {},
        el('h3', {}, t('Leaving a shared computer?')),
        el('p', { class: 'tile-text' }, t('Export your work first, then remove your saved progress from this browser.'))),
      el('button', {
        class: 'btn danger', onclick: async () => {
          if (await confirmDialog(t('Delete local data?'), t('This removes all solved levels and solutions from this browser. It cannot be undone.'), t('Delete'), true)) {
            clearProgress();
            toast(t('Local progress deleted'));
            renderProgress(app);
          }
        },
      }, t('Delete local data'))),
    el('h2', { class: 'section' }, t('Statistics')),
    el('div', { class: 'stats' },
      stat(t('Solved'), solved.length), stat(t('Levels'), levels.length),
      stat(t('Worlds finished'), content.worlds.filter(w => w.levels.length && solvedCount(w) === w.levels.length).length)),
    el('label', { class: 'check' },
      el('input', { type: 'checkbox', checked: getShowAll(), onchange: e => { setShowAll(e.target.checked); toast(e.target.checked ? t('All levels unlocked') : t('Levels unlock one by one')); } }),
      ' ', t('Show all levels (unlock without solving the previous one)')),
    el('h2', { class: 'section' }, t('Completed levels')),
    solved.length
      ? el('ul', { class: 'done-list' }, ...solved.map(({ w, l }) => el('li', {},
        el('a', { href: `#/level/${encodeURIComponent(w.id)}/${encodeURIComponent(l.id)}` }, `${loc(w, 'title')} · ${loc(l, 'title')}`),
        el('span', { class: 'note small' }, new Date(progress[l.id].solvedAt).toLocaleString(lang() === 'sk' ? 'sk-SK' : undefined)))))
      : el('p', { class: 'empty' }, t('No levels completed yet. Choose a world to get started.')),
  ));
}

const stat = (label, value) => el('div', { class: 'stat' }, el('span', { class: 'stat-value' }, String(value)), el('span', { class: 'stat-label' }, label));

export function notFound(app) {
  cleanupProof();
  app.replaceChildren(page(el('h1', {}, t('Not found')), el('p', { class: 'sub' }, t('This world or level does not exist.')), el('a', { class: 'btn', href: '#/' }, t('← Back to worlds'))));
}
