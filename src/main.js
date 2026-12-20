// OnlineProver 2.0 - a front-end platform for natural deduction exercises.
// Routes (hash): #/ worlds · #/world/:w · #/level/:w/:l · #/playground · #/progress
//                #/lecturer · #/lecturer/world/:w · #/lecturer/level/:w/:l
//                #/lecturer/systems · #/lecturer/system/:id
import { el, $, toast } from './ui/dom.js';
import { renderWorlds, renderWorld, renderLevel, renderPlayground, renderProgress, notFound, cleanupProof } from './ui/pages.js';
import { renderLecturer, renderWorldEditor, renderLevelEditor, loginDialog, logoutLecturer } from './ui/lecturer.js';
import { renderSystems, renderSystemEditor } from './ui/systems.js';
import { isLecturer } from './platform/auth.js';
import { getContent, getProgress } from './platform/store.js';
import { applyTheme, currentTheme, toggleTheme, watchTheme, THEME_KEY } from './platform/theme.js';
import { loadRegistry, registryProblems } from './platform/registry.js';
import { t, lang, setLang, applyLang, LANGS, LANG_KEY } from './platform/i18n.js';

const app = $('#app');
const proofMode = () => document.body.classList.contains('proof-mode');

function themeButton() {
  const other = currentTheme() === 'dark' ? 'light' : 'dark';
  const label = other === 'light' ? t('Switch to the light theme') : t('Switch to the dark theme');
  return el('button', {
    class: 'btn small theme-toggle', type: 'button', title: label, 'aria-label': label,
    onclick: () => { toggleTheme(); header(); $('.theme-toggle')?.focus(); },
  }, other === 'light' ? '☀' : '☾');
}

function langSwitch() {
  return el('span', { class: 'lang-switch', role: 'group', 'aria-label': t('Language') },
    ...LANGS.map(([code, name, short]) => el('button', {
      class: 'btn small' + (lang() === code ? ' on' : ''), type: 'button', lang: code, title: name, 'aria-pressed': String(lang() === code),
      onclick: () => {
        if (lang() === code) return;
        setLang(code);
        // Never throw away the proof that is being written: only the top bar changes now.
        if (proofMode()) { header(); toast(t('The task page changes its language when you open it again')); } else route();
        $(`.lang-switch [lang="${code}"]`)?.focus();
      },
    }, short)));
}

function header() {
  const content = getContent();
  const ids = new Set(content.worlds.flatMap(w => w.levels.map(l => l.id)));
  const solved = Object.entries(getProgress()).filter(([id, v]) => v?.solved && ids.has(id)).length;
  const here = location.hash || '#/';
  const link = (href, label, extra) => el('a', { href, class: 'nav-link' + (here === href || (href !== '#/' && here.startsWith(href)) ? ' active' : '') }, label, extra);
  $('#top').replaceChildren(
    el('a', { class: 'brand', href: '#/' }, el('span', { class: 'brand-mark' }, '⊢'), 'OnlineProver', el('span', { class: 'ver' }, '2.0')),
    el('nav', { class: 'nav' },
      link('#/', t('Worlds')),
      link('#/playground', t('Playground')),
      link('#/progress', t('Progress'), el('span', { class: 'count-badge' }, String(solved))),
      isLecturer()
        ? el('span', { class: 'lecturer' },
          link('#/lecturer', t('Lecturer')),
          el('button', { class: 'btn small', onclick: () => { logoutLecturer(); route(); } }, t('Log out')))
        : el('button', { class: 'btn small', onclick: async () => { if (await loginDialog()) route(); } }, t('Lecturer mode')),
      langSwitch(),
      themeButton()),
  );
}

function route() {
  const h = location.hash || '#/';
  const [path, query] = h.slice(1).split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  header();
  document.body.classList.toggle('proof-mode', parts[0] === 'level' || (parts[0] === 'playground' && new URLSearchParams(query || '').get('f')));
  document.title = 'OnlineProver 2.0';
  if (!parts.length) { cleanupProof(); return renderWorlds(app); }
  switch (parts[0]) {
    case 'world': cleanupProof(); return renderWorld(app, parts[1]);
    case 'level': return renderLevel(app, parts[1], parts[2]);
    case 'playground': return renderPlayground(app, query);
    case 'progress': return renderProgress(app);
    case 'lecturer':
      if (parts[1] === 'world') return renderWorldEditor(app, parts[2]);
      if (parts[1] === 'level') return renderLevelEditor(app, parts[2], parts[3]);
      if (parts[1] === 'systems') return renderSystems(app);
      if (parts[1] === 'system') return renderSystemEditor(app, parts[2]);
      return renderLecturer(app);
    default: return notFound(app);
  }
}

window.addEventListener('hashchange', route);
window.addEventListener('storage', e => {
  if (e.key === THEME_KEY) applyTheme();
  if (e.key === LANG_KEY) applyLang();
  // Another tab changed something: never throw away the proof that is being written here.
  if (e.key === THEME_KEY || proofMode()) header();
  else route();
});
watchTheme(() => header());
applyLang();
loadRegistry().then(() => {
  route();
  const problems = registryProblems();
  if (problems.length) console.warn('OnlineProver data files:', problems);
});
