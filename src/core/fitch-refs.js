// Line numbers inside Fitch justifications: "⇒E 1, 3", "⇒I 3-5". When a line is added or
// removed, the numbers written in the other lines have to follow.
const ASSUMPTION = /^\s*(assumption|assume|ass|hyp|hypothesis|a)\s*$/i;
export const isAssumption = just => ASSUMPTION.test(just || '');

/** Applies range(from, to) and single(n) to the numbers after the rule name. */
function mapRefs(just, single, range) {
  const m = String(just || '').match(/^(\s*\S+\s+)(.*)$/);
  if (!m || /^\s*axiom\s/i.test(just)) return just; // "Axiom 4" is a name, 4 is not a line
  return m[1] + m[2].replace(/(\d+)\s*[-–]\s*(\d+)|\d+/g, (all, from, to) => (from ? range(+from, +to) : String(single(+all))));
}

/** lines: [{ depth, just }] with the new line already at index at. Returns the new justifications. */
export function refsAfterInsert(lines, at) {
  const n = at + 1, added = lines[at];
  const up = k => (k >= n ? k + 1 : k);
  return lines.map((l, i) => (i === at ? l.just : mapRefs(l.just, up, (from, to) => {
    const first = lines[up(from) - 1];
    // A line added at the end of a box belongs to the box.
    const grows = to === n - 1 && first && added.depth >= first.depth && !(added.depth === first.depth && isAssumption(added.just));
    return `${up(from)}-${grows ? to + 1 : up(to)}`;
  })));
}

/** justs: the justifications left after line number n was removed. A lost number becomes "?". */
export function refsAfterRemove(justs, n) {
  const down = k => (k > n ? k - 1 : k);
  return justs.map(j => mapRefs(j, k => (k === n ? '?' : down(k)), (from, to) => (from === n ? '?' : `${down(from)}-${to >= n ? to - 1 : to}`)));
}

/** The box that the line at index i is in at the given depth: { from, to } (line numbers) or null. */
export function boxAt(lines, i, depth) {
  const opens = l => l.depth === depth && isAssumption(l.just);
  let a = i, b = i;
  while (a >= 0 && lines[a].depth >= depth && !opens(lines[a])) a--;
  if (a < 0 || lines[a].depth < depth) return null;
  while (b + 1 < lines.length && lines[b + 1].depth >= depth && !opens(lines[b + 1])) b++;
  return { from: a + 1, to: b + 1 };
}

/** Adds "3" or "3-5" to a justification: "⇒E" → "⇒E 3", "⇒E 1" → "⇒E 1, 3". */
export function addRef(just, ref) {
  const s = String(just || '').replace(/[\s,]+$/, '');
  if (!s) return `${ref}`;
  return /\s[\d\s,–-]*\d$/.test(s) ? `${s}, ${ref}` : `${s} ${ref}`;
}
