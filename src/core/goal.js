// What a task asks to prove: "φ" or "Γ ⊢ φ". In the sequent calculus the right side may hold
// any number of formulas, also none: "¬(A ∧ B) ⊢ ¬A, ¬B", "A, ¬A ⊢".
import { parseFormula, ParseError } from '../parser/parse.js';
import { F } from './formula.js';
import { toLogicSymbols } from './symbols.js';
import { splitTopLevel } from './schema.js';
import { t } from '../platform/i18n.js';

/** Reads a goal for a system; throws ParseError. Returns { ant, suc } (lists of formulas). */
export function parseGoal(text, system, settings = {}) {
  const parts = toLogicSymbols(String(text || '')).split('⊢');
  if (parts.length > 2) throw new ParseError(t('Write ⊢ only once'));
  const [left, right] = parts.length === 2 ? parts : ['', parts[0]];
  const ant = splitTopLevel(left).map(parseFormula), suc = splitTopLevel(right).map(parseFormula);
  if (!ant.length && !suc.length) throw new ParseError(t('Empty formula'));
  const many = system?.kind === 'sequent' && system.maxSuccedent !== 1;
  if (!many && suc.length !== 1) throw new ParseError(t('This proof system needs exactly one formula right of ⊢'));
  const most = settings.paradigm === 'intuitionistic' ? system?.maxSuccedentIntuitionistic : null;
  if (most != null && suc.length > most) throw new ParseError(t('Intuitionistic logic allows at most {n} formula on the right of ⊢', { n: most }));
  return { ant, suc };
}

/** The right side as one formula: a disjunction, ⊥ when it is empty. */
export const asFormula = suc => (suc.length ? suc.reduce((a, b) => F.or(a, b)) : F.bot());
