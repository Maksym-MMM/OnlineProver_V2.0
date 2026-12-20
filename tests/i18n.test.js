// The interface in Slovak: every text has a translation, the data files carry their
// Slovak texts, and the checker speaks the chosen language.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { t, loc, setLoc, hasLoc, setLang, lang, groupName, ruleNote, plural } from '../src/platform/i18n.js';
import { SK } from '../src/platform/i18n-sk.js';
import { compileSystem, translationTemplate } from '../src/core/systems.js';
import { checkTree, readFormula } from '../src/core/check-tree.js';
import { checkFitch } from '../src/core/check-fitch.js';
import { EXAMPLES, KINDS, STARTERS } from '../src/ui/system-guide.js';
import { CATEGORIES } from '../src/platform/content.js';
import { LOGIC_NAMES } from '../src/ui/dom.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => JSON.parse(fs.readFileSync(path.join(root, 'public', p), 'utf8'));
const sources = [];
const walk = dir => fs.readdirSync(dir).forEach(f => {
  const p = path.join(dir, f);
  if (fs.statSync(p).isDirectory()) { if (f !== 'generated') walk(p); } else if (f.endsWith('.js') && f !== 'i18n-sk.js') sources.push(p);
});
walk(path.join(root, 'src'));
const code = p => fs.readFileSync(p, 'utf8').split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');

/** Texts passed to t() as they are written. */
function literalKeys() {
  const keys = new Set();
  for (const p of sources) {
    for (const m of code(p).matchAll(/\b(?:t|tr)\(\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g)) keys.add(JSON.parse(m[1][0] === '"' ? m[1] : `"${m[1].slice(1, -1).replace(/\\'/g, "'").replace(/"/g, '\\"')}"`));
  }
  return keys;
}

// Words in such tables that are data, not text: the keys of the theories.
const NOT_TEXT = ['order'];

/** Texts that reach t() from tables: keyboard help, the guide, the symbol names. */
function tableKeys() {
  const keys = new Set();
  for (const f of ['ui/write/tree.js', 'ui/write/fitch.js', 'ui/system-guide.js', 'ui/pages.js']) {
    for (const m of code(path.join(root, 'src', f)).matchAll(/\[\s*'(?:[^'\\]|\\.)*',\s*'((?:[^'\\]|\\.)*)'/g)) {
      const text = m[1].replace(/\\\\/g, '\\').replace(/\\'/g, "'");
      if (/[a-z]{3,}/.test(text) && !NOT_TEXT.includes(text)) keys.add(text);
    }
  }
  Object.values(EXAMPLES).flat().forEach(([, why]) => keys.add(why));
  Object.values(KINDS).flat().forEach(x => keys.add(x));
  CATEGORIES.forEach(([, name]) => keys.add(name));
  Object.values(LOGIC_NAMES).forEach(x => keys.add(x));
  return keys;
}

const params = s => [...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();

describe('Slovak texts of the interface', () => {
  afterEach(() => setLang('en'));

  it('every text passed to t() has a Slovak translation', () => {
    const missing = [...literalKeys()].filter(k => !(k in SK));
    expect(missing).toEqual([]);
  });

  it('every text of the tables (keyboard, guide, symbols) has a Slovak translation', () => {
    const missing = [...tableKeys()].filter(k => !(k in SK));
    expect(missing).toEqual([]);
  });

  it('a translation keeps the {placeholders} of its text', () => {
    const wrong = Object.entries(SK).filter(([k, v]) => typeof v === 'string' && params(k).join() !== params(v).join()).map(([k]) => k);
    expect(wrong).toEqual([]);
  });

  it('plurals', () => {
    expect([1, 2, 4, 5, 0].map(n => plural(n, 'úroveň', 'úrovne', 'úrovní'))).toEqual(['úroveň', 'úrovne', 'úrovne', 'úrovní', 'úrovní']);
    expect(t('{n} levels', { n: 3 }, 'sk')).toBe('3 úrovne');
    expect(t('{n} levels', { n: 1 }, 'en')).toBe('1 level');
    expect(t('{n} mistakes', { n: 5 }, 'sk')).toBe('5 chýb');
    expect(t('Line {n}', { n: 7 }, 'sk')).toBe('Riadok 7');
  });

  it('English stays the default without a browser', () => {
    expect(lang()).toBe('en');
    expect(t('Check')).toBe('Check');
    setLang('sk');
    expect(t('Check')).toBe('Skontrolovať');
    setLang('xx');
    expect(lang()).toBe('sk');
  });
});

describe('texts of worlds and levels', () => {
  it('loc picks the language and falls back to the other one', () => {
    const level = { title: 'Identity', description: 'Write ⇒I', i18n: { sk: { title: 'Identita' } } };
    expect(loc(level, 'title', 'sk')).toBe('Identita');
    expect(loc(level, 'title', 'en')).toBe('Identity');
    expect(loc(level, 'description', 'sk')).toBe('Write ⇒I');
    expect(loc({ title: '', i18n: { sk: { title: 'Len po slovensky' } } }, 'title', 'en')).toBe('Len po slovensky');
    expect(hasLoc(level, 'description', 'sk')).toBe(false);
  });

  it('setLoc writes one language and removes empty ones', () => {
    const o = setLoc(setLoc({ title: 'A' }, 'title', 'sk', ' B '), 'description', 'sk', 'C');
    expect(o).toEqual({ title: 'A', i18n: { sk: { title: 'B', description: 'C' } } });
    setLoc(o, 'title', 'sk', '');
    setLoc(o, 'description', 'sk', '');
    expect(o).toEqual({ title: 'A' });
  });

  it('every built-in world and level has a Slovak title, and a description where it has one in English', () => {
    const missing = [];
    for (const w of read('worlds.json').worlds) {
      for (const x of [w, ...w.levels]) {
        if (!x.i18n?.sk?.title) missing.push(`${x.id}: title`);
        if (x.description && !x.i18n?.sk?.description) missing.push(`${x.id}: description`);
      }
    }
    expect(missing).toEqual([]);
  });
});

describe('texts of proof systems', () => {
  const ids = read('systems/index.json');

  it.each(ids)('system %s has a Slovak name, description, every group and every note', id => {
    const json = read(`systems/${id}.json`);
    const { system, errors } = compileSystem(json);
    expect(errors).toEqual([]);
    expect(json.i18n.sk.name).toBeTruthy();
    expect(json.i18n.sk.description).toBeTruthy();
    for (const g of system.groups) expect(groupName(system, g, 'sk')).not.toBe(g);
    for (const r of system.rules.filter(x => x.note)) expect(ruleNote(system, r, 'sk')).not.toBe(r.note);
  });

  it('compileSystem names mistakes in "i18n"', () => {
    const errs = json => compileSystem({ ...STARTERS.tree, i18n: json }).errors;
    expect(errs({ sk: { name: 'Môj systém', groups: { Conjunction: 'Konjunkcia' }, notes: { '⇒I': 'Poznámka' } } })).toEqual([]);
    expect(errs({ de: {} })[0]).toContain('unknown language');
    expect(errs({ sk: { groups: { Nothing: 'x' } } })[0]).toContain('there is no group "Nothing"');
    expect(errs({ sk: { notes: { X: 'x' } } })[0]).toContain('there is no rule "X"');
    expect(errs([])[0]).toContain('"i18n" must be an object');
  });

  it('the template lists every group and note, filled where a translation is known', () => {
    const json = { ...STARTERS.tree, rules: [...STARTERS.tree.rules, { name: 'X', group: 'Own', note: 'Own note', premises: ['A'], conclusion: 'A' }] };
    const tpl = translationTemplate(json, 'sk', x => { const s = t(x, {}, 'sk'); return s === x ? '' : s; });
    expect(tpl.groups).toEqual({ Conjunction: 'Konjunkcia', Implication: 'Implikácia', Own: '' });
    expect(tpl.notes).toEqual({ X: '' });
    expect(compileSystem({ ...json, i18n: { sk: tpl } }).errors).toEqual([]);
  });
});

describe('the checker in Slovak', () => {
  afterEach(() => setLang('en'));
  let id = 1;
  const N = (text, rule = '', premises = []) => ({ id: id++, text, rule, premises });
  const msgs = r => [...r.byId.values()].flatMap(x => x.messages);
  const S = { logic: 'PL', paradigm: 'classical', theories: {} };

  it('trees', () => {
    setLang('sk');
    const nd = compileSystem(read('systems/nd.json')).system;
    const task = { goal: readFormula('A -> A').f, premises: [], settings: S, axioms: [] };
    expect(msgs(checkTree(N('A -> A', '/\\I', [N('A', 'x'), N('A', 'x')]), nd, task))).toContain('Tento krok nie je správnym použitím ∧I');
    expect(msgs(checkTree(N('A -> A', '->I [a]', [N('A')]), nd, task))).toContain('Ešte nedokázané');
    expect(msgs(checkTree(N('A -> A', 'XYZ'), nd, task))).toContain('Neznáme pravidlo „XYZ“: názvy nájdete v tabuľke pravidiel');
    expect(msgs(checkTree(N('A -> (', '->I [a]', [N('A', 'a')]), nd, task))[0]).toMatch(/^Syntaktická chyba na pozícii \d+: formula končí predčasne/);
  });

  it('Fitch', () => {
    setLang('sk');
    const fitch = compileSystem(read('systems/fitch.json')).system;
    const L = (depth, text, just) => ({ id: id++, depth, text, just });
    const task = { goal: readFormula('A -> A').f, premises: [], settings: S, axioms: [] };
    const r = checkFitch([L(1, 'A', 'Assumption'), L(0, 'A -> A', '->I 1-2')], fitch, task);
    expect(msgs(r)).toContain('Riadky 1-2 nie sú celý uzavretý box');
    const open = checkFitch([L(1, 'A', 'Assumption')], fitch, task);
    expect(msgs(open)).toContain('Nie je hotové: box je stále otvorený');
    const bad = checkFitch([L(0, 'A ->', 'R 1')], fitch, task);
    expect(msgs(bad).some(m => m.startsWith('Syntaktická chyba'))).toBe(true);
  });
});
