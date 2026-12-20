// Checks a Fitch-style proof written line by line: each line has a depth (how many
// boxes it is in), a formula and a justification such as "⇒E 1, 3", "⇒I 3-5",
// "Assumption" or "Premise". Boxes start with an assumption line ("[c]" or "[c] P(c)"
// opens a box with a fresh variable). As in check-tree.js, the messages never say what
// should be written instead.
import { equal, T, termEqual } from './formula.js';
import { matchFormula, CONDITIONS } from './schema.js';
import { rulesNamed, ruleKey } from './systems.js';
import { readFormula } from './check-tree.js';
import { axiomFor, axiomNamed } from './theories.js';
import { toLogicSymbols } from './symbols.js';
import { t } from '../platform/i18n.js';

const ASSUMPTION = ['assumption', 'ass', 'assume', 'hyp', 'hypothesis', 'a'];
const PREMISE = ['premise', 'prem', 'p'];

/** "⇒E 1, 3" → { name: '⇒E', refs: [{ line: 1 }, { line: 3 }] }; "∨E 1, 2-4, 5-7" with ranges. */
export function parseJustification(text) {
  const src = toLogicSymbols(String(text || '')).trim().replace(/(\d)\s*[-–—]\s*(?=\d)/g, '$1-');
  // Numbers may be separated by commas or spaces: "⇒E 1, 3" or "⇒E 1 3".
  const m = src.match(/^(.*?)(?:\s+(\d[\d\s,-]*))?$/);
  const name = (m?.[1] ?? src).trim().replace(/,$/, '');
  const refs = [];
  let bad = false;
  for (const part of (m?.[2] || '').split(/[\s,]+/).filter(Boolean)) {
    const r = part.match(/^(\d+)-(\d+)$/);
    if (r) refs.push({ from: +r[1], to: +r[2] });
    else if (/^\d+$/.test(part)) refs.push({ line: +part });
    else bad = true;
  }
  return { name, refs, bad };
}

/** "[c]" or "[c] P(c)" → { eigen: 'c', text: 'P(c)' }, otherwise { eigen: null, text }. */
function splitEigen(text) {
  const m = String(text || '').trim().match(/^\[\s*([A-Za-z]\w*)\s*\]\s*(.*)$/);
  return m ? { eigen: m[1], text: m[2] } : { eigen: null, text: String(text || '') };
}

/** A name in brackets is a variable; a capital letter is a constant. */
const eigenTerm = name => (/^[a-z]/.test(name) ? T.v(name) : T.f(name));

/**
 * lines: [{ id, depth, text, just }]
 * task: { goal, premises, settings, axioms }
 * Returns { byId, solved, counts, boxes }.
 */
export function checkFitch(lines, system, task) {
  const byId = new Map();
  const res = id => byId.get(id) || byId.set(id, { status: 'ok', messages: [] }).get(id);
  const fail = (id, msg) => { const r = res(id); r.status = 'error'; r.messages.push(msg); };

  const rows = lines.map((l, i) => ({ ...l, n: i + 1, ...splitEigen(l.text) }));
  rows.forEach(r => {
    res(r.id);
    r.kind = ASSUMPTION.includes(ruleKey(r.just)) ? 'assume' : PREMISE.includes(ruleKey(r.just)) ? 'premise' : 'step';
    if (r.kind !== 'assume' && r.eigen) fail(r.id, t('[{c}] opens a box: write "Assumption" as its justification', { c: r.eigen }));
    if (r.text.trim()) {
      const p = readFormula(r.text);
      if (p.error) fail(r.id, p.error.startsWith(t('Syntax error')) ? p.error : `${t('Syntax error')}: ${p.error}`);
      r.f = p.f ?? null;
    } else if (!(r.kind === 'assume' && r.eigen)) {
      fail(r.id, t('Write a formula on this line'));
      r.f = null;
    } else r.f = null;
    if (!String(r.just || '').trim()) fail(r.id, t('Write a justification (a rule and the lines it uses)'));
  });

  const boxes = [];
  const stack = [];
  let seenStep = false;
  for (const r of rows) {
    const d = Math.max(0, r.depth | 0);
    if (r.kind === 'assume') {
      if (d < 1) fail(r.id, t('An assumption opens a box: indent it'));
      while (stack.length > Math.max(0, d - 1)) stack.pop().end = r.n - 1;
      if (d - 1 > stack.length) fail(r.id, t('Open the outer box first'));
      const box = { id: boxes.length, start: r.n, end: null, depth: stack.length + 1, parent: stack[stack.length - 1] ?? null, eigen: r.eigen, assume: r.f };
      boxes.push(box);
      stack.push(box);
    } else {
      if (d > stack.length) fail(r.id, t('Only an assumption may open a new box'));
      while (stack.length > d) stack.pop().end = r.n - 1;
      if (r.kind === 'premise' && (seenStep || d > 0)) fail(r.id, t('Premises come first, outside all boxes'));
      if (r.kind !== 'premise') seenStep = true;
    }
    r.path = [...stack];
  }
  stack.forEach(b => { b.end = rows.length; b.open = true; });

  const linePath = r => r.path;
  const accessibleLine = (cur, ref) => ref.n < cur.n && linePath(ref).every(b => cur.path.includes(b));
  const boxFor = (from, to) => boxes.find(b => b.start === from && b.end === to && !b.open) || null;
  const accessibleBox = (cur, box) => box.end < cur.n && (box.parent === null || cur.path.includes(box.parent));
  const rowsIn = box => rows.filter(r => r.path.includes(box));

  for (const r of rows) {
    if (r.kind === 'assume' || !r.f || res(r.id).status === 'error') continue;
    if (r.kind === 'premise') {
      if (!(task.premises || []).some(p => equal(p, r.f))) fail(r.id, t('This is not a premise of the task'));
      continue;
    }
    const { name, refs, bad } = parseJustification(r.just);
    const head = name.split(/\s+/)[0];
    if (bad || (name.includes(' ') && rulesNamed(system, head, task.settings).allowed.length)) {
      fail(r.id, t('Write the rule and then the line numbers, e.g. "⇒E 1, 3" or "⇒I 3-5"'));
      continue;
    }
    // "Axiom 4" is a name, not a rule with line 4.
    const whole = axiomNamed(r.just, task.axioms);
    const axiom = whole || axiomNamed(name, task.axioms);
    if (axiom) {
      if (refs.length && !whole) fail(r.id, t('Axiom {label} uses no lines', { label: axiom.label }));
      else if (!axiomFor(r.f, [axiom])) fail(r.id, t('This is not an instance of axiom {label}', { label: axiom.label }));
      continue;
    }
    const { allowed, blocked } = rulesNamed(system, name, task.settings);
    if (!allowed.length) {
      fail(r.id, blocked.length ? t('{name} is not allowed in this task', { name: blocked[0].name }) : t('Unknown rule "{name}". See the rule table for the names', { name }));
      continue;
    }

    const cited = [];
    let refError = null;
    for (const ref of refs) {
      if (refError) break;
      if (ref.line != null) {
        const l = rows[ref.line - 1];
        if (!l) refError = t('There is no line {n}', { n: ref.line });
        else if (!accessibleLine(r, l)) refError = l.n >= r.n ? t('Line {n} comes after this line', { n: ref.line }) : t('Line {n} is inside a closed box and cannot be used here', { n: ref.line });
        else if (!l.f) refError = t('Line {n} has no formula', { n: ref.line });
        else cited.push({ kind: 'line', f: l.f, n: l.n });
      } else {
        const box = boxFor(ref.from, ref.to);
        if (!box) refError = t('Lines {from}-{to} are not a whole closed box', ref);
        else if (!accessibleBox(r, box)) refError = box.end >= r.n ? t('The box {from}-{to} is not finished before this line', ref) : t('The box {from}-{to} is inside a closed box and cannot be used here', ref);
        else {
          const last = rows[box.end - 1];
          if (last.path.length !== box.depth) refError = t('The box {from}-{to} must end with a line in that box', ref);
          else if (!last.f) refError = t('Line {n} has no valid formula yet', { n: box.end });
          else cited.push({ kind: 'box', box, last: last.f, from: ref.from, to: ref.to });
        }
      }
    }
    if (refError) { fail(r.id, refError); continue; }

    let best = null;
    for (const rule of allowed) {
      const a = tryRule(rule, r, cited);
      if (a.ok) { best = a; break; }
      if (!best || a.score > best.score) best = a;
    }
    if (!best.ok) fail(r.id, best.message);
  }

  function tryRule(rule, r, cited) {
    if (cited.length !== rule.refs.length) return { ok: false, score: 0, message: t('{name} uses a different number of lines or boxes', { name: rule.name }) };
    let best = { ok: false, score: 1, message: t('This step is not a correct use of {name}', { name: rule.name }) };
    const start = matchFormula(rule.conclusion, r.f);
    if (!start) return best;
    for (const order of permutations(cited)) {
      let b = start;
      for (let i = 0; i < rule.refs.length && b; i++) b = matchRef(rule.refs[i], order[i], b);
      if (!b) continue;
      const broken = conditions(rule, b, r, order);
      if (!broken) return { ok: true };
      best = { ok: false, score: 2, message: `${rule.name}: ${broken}` };
    }
    return best;
  }

  /**
   * LogicProof starts the box of ∀I with the bare variable: a line "c" instead of "[c]". That
   * line only names the variable, so no other line may use it as an assumption.
   */
  function bareName(box) {
    const f = box.assume;
    if (f?.t !== 'atom' || f.args.length || !/^[a-z]/.test(f.name)) return null;
    return rows.some(r => parseJustification(r.just).refs.some(x => x.line === box.start)) ? null : f.name;
  }

  function matchRef(pat, item, b) {
    if (pat.line) return item.kind === 'line' ? matchFormula(pat.line, item.f, b) : null;
    if (item.kind !== 'box') return null;
    const { box } = item;
    if (pat.box.eigen && !box.eigen && pat.box.assume && box.assume) {
      const nb = matchFormula(pat.box.assume, box.assume, b);
      return nb && item.last ? matchFormula(pat.box.last, item.last, nb) : null;
    }
    let eigen = box.eigen;
    if (pat.box.eigen) {
      const bare = !eigen && !pat.box.assume ? bareName(box) : null;
      if (bare) eigen = bare;
      if (!eigen) return null;
      b = { ...b, t: new Map(b.t) };
      if (b.t.has(pat.box.eigen) && !termEqual(b.t.get(pat.box.eigen), eigenTerm(eigen))) return null;
      b.t.set(pat.box.eigen, eigenTerm(eigen));
    } else if (box.eigen) return null;
    if (pat.box.assume) {
      if (!box.assume) return null;
      b = matchFormula(pat.box.assume, box.assume, b);
      if (!b) return null;
    } else if (box.assume && eigen === box.eigen) return null;
    return item.last ? matchFormula(pat.box.last, item.last, b) : null;
  }

  function conditions(rule, b, r, order) {
    for (const c of rule.conditions) {
      const eigenBox = order.find((x, i) => x.kind === 'box' && rule.refs[i].box?.eigen)?.box;
      // The variable must be new to everything the box can use and to what the step states.
      // Lines in other closed boxes do not matter: two boxes may both start with [c].
      const reach = eigenBox ? rows.filter(x => x.f && x.n < eigenBox.start && x.path.every(p => rows[eigenBox.start - 1].path.includes(p))) : [];
      const outside = [...reach.map(x => x.f), ...order.filter(x => x.kind === 'line').map(x => x.f), r.f, ...(task.premises || []), ...(task.axioms || []).map(a => a.f)];
      const msg = CONDITIONS[c.name](c.args, { bindings: b, outside });
      if (msg) return msg;
    }
    return null;
  }

  let solved = false;
  const last = rows[rows.length - 1];
  const errors = [...byId.values()].some(x => x.status === 'error');
  if (rows.length && !errors) {
    if (boxes.some(b => b.open)) {
      const r = res(last.id);
      if (r.status === 'ok') r.status = 'open';
      r.messages.push(t('Not finished: a box is still open'));
    } else if (!task.goal || (last.path.length === 0 && last.f && equal(last.f, task.goal))) solved = true;
    else {
      const r = res(last.id);
      if (r.status === 'ok') r.status = 'open';
      r.messages.push(t('Not finished: the last line must be the goal, outside all boxes'));
    }
  }

  const counts = { ok: 0, error: 0, open: 0 };
  for (const x of byId.values()) counts[x.status]++;
  return { byId, solved, counts, boxes };
}

function* permutations(list) {
  if (list.length <= 1) { yield list; return; }
  for (let i = 0; i < list.length; i++) {
    for (const rest of permutations([...list.slice(0, i), ...list.slice(i + 1)])) yield [list[i], ...rest];
  }
}
