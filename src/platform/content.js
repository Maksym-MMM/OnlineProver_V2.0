// Defaults for task settings and the categories of the worlds page (the categories of
// the LogicProof examples). The tasks themselves are in public/worlds.json.
//
// Level: { id, title, description, difficulty (1-5), goal: 'Γ ⊢ φ' | 'φ', settings }
// settings: { system: id of a system in public/systems, logic: 'VL' | 'PL',
//             paradigm: 'classical' | 'intuitionistic', theories: { robinson, order } }

export const DEFAULT_SETTINGS = { system: 'nd', logic: 'VL', paradigm: 'classical', theories: { robinson: false, order: false } };

export const CATEGORIES = [
  ['propositional', 'Propositional'],
  ['predicate', 'Predicate'],
  ['theories', 'Theories'],
];
