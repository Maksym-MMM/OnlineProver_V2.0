// Opens the editor that fits the system of a task: a proof tree (natural deduction,
// sequent calculus) or Fitch lines.
import { parseGoal } from '../../core/goal.js';
import { show } from '../../core/formula.js';
import { showSeq } from '../../core/schema.js';
import { activeAxioms } from '../../platform/registry.js';
import { mountTreeWriter } from './tree.js';
import { mountFitchWriter } from './fitch.js';

/** Builds what the checker and the editor need from a goal "Γ ⊢ φ" and the settings. */
export function buildTask(goalText, settings, system) {
  const { ant, suc } = parseGoal(goalText, system, settings);
  const axioms = activeAxioms(settings);
  if (system.kind === 'sequent') {
    const seq = { ant, suc };
    return { goalText: showSeq(seq), premisesText: [], checkTask: { goal: seq, premises: [], settings, axioms }, settings };
  }
  const [goal] = suc;
  return {
    goalText: show(goal),
    premisesText: ant.map(f => show(f)),
    checkTask: { goal, premises: ant, settings, axioms },
    settings,
  };
}

export function mountWriter(container, system, opts) {
  return system.kind === 'fitch' ? mountFitchWriter(container, { system, ...opts }) : mountTreeWriter(container, { system, ...opts });
}
