# Comparison with LogicProof

OnlineProver 2.0 re-implements the proof systems of
[LogicProof](https://github.com/6ximik9/naturalDeduction) as pure functions in `src/core/`.
Every rule was checked against the deployed LogicProof
(https://6ximik9.github.io/naturalDeduction/, built from commit e1c2683 of 12 Sep 2026):
the same formulas were proved in LogicProof in the browser, rule by rule with the same inputs,
and the resulting proofs were read from its page (`tests/logicproof/*.json`).
`tests/logicproof.test.js` writes each of these proofs out as a student would and checks it
with the rule files in `public/systems/` (`ndg` for LogicProof's Gentzen mode, `lk`, `fitch`):
every step must be accepted.

| System | Proofs taken from LogicProof | Rules covered | Result |
|---|---|---|---|
| Gentzen (`tests/logicproof/gentzen.json`) | 11 | Ax, ⊥E1, ⊥E2, ⊤I, ¬I, ¬E, ∧I, ∧E1, ∧E2, ∨I1, ∨I2, ∨E, ⇒I, ⇒E, ∃I, ∀I, ∀E, ∃E, =E1, =E2, =I, Ind, axioms of Q | every node equal: formula, Γ and rule |
| Fitch (`tests/logicproof/fitch.json`) | 5 | Assumption, R, ∧I, ∧E, ∨I, ⇒I, ⇒E, ¬I, ⊥E, ∀E, ∀I, ∃I, ∃E, =I, =E | every line equal: depth, formula, rule and cited lines |
| Sequent calculus (`tests/logicproof/sequent.json`) | 2 chains | ¬l, ¬r, ∧l1, ∧l2, ∧r, ∨l, ∨r1, ∨r2, ⇒l, ⇒r, wl, wr, cl, cr, ∀l, ∃l, ∃r, ∀r, cut | every sequent equal, including the order of formulas |

Also the same in both: intuitionistic mode removes ⊥E2 (Gentzen) and C, ¬¬E (Fitch); ∀I and ∀r refuse
a variable that occurs free; bound occurrences do not count; the premise order of ⇒E, ¬E, ∨E,
=E1, =E2 and =I; =I uses the predicate P when it is free; the order in which sequent rules put new
formulas (the new formula goes to the end of the side, except for the in-place rules ∧l, ∨r, the
quantifier rules, w and c).

## Rule by rule

On 13 Dec 2026 one step of each rule was applied on the deployed LogicProof and is now checked
in `tests/logicproof-rules.test.js` (`tests/logicproof/rules.json`): 17 Gentzen steps, 22 sequent
steps, Fitch lines and all 11 axioms. The quantifier and equality rules of Gentzen mode are covered by the
whole proofs above, which the test also rewrites for the `nd` system. The same test checks that

- every LogicProof rule exists under its LogicProof name, and the same rules disappear in
  intuitionistic and in propositional tasks;
- justifications can be written as LogicProof prints them: `∧E, 1`, `= E 2, 6`, `¬ ¬E 1`,
  `Axiom 4`, a line `c` at the start of the box of ∀I;
- axioms have LogicProof's names too (`Ax1` … `Ax11` besides `Q1` … `O4`) and the forms that
  LogicProof accepts: `s(x) ≠ 0`, trichotomy in any order, `z + x < y + z`; `Ax` closes an axiom
  itself;
- numbers are terms: `2` is `s(s(0))`, and `s0` is `s(0)`;
- Γ is a set in Gentzen mode; a sequent may have any number of formulas on the right, also none;
- the goals of LogicProof's example list open in the same system. `∀x □P(x) ⊢ □∀x P(x)` does not:
  LogicProof cannot read it either.

Axiom recognition was also compared with LogicProof's own validators on 60 000 generated
formulas: nothing is accepted only here, and the 8 formulas accepted only there are no instances
(see 10 in the table).

## Mistakes in LogicProof that OnlineProver does not repeat

Each was reproduced in the deployed LogicProof and has a test in `tests/logicproof.test.js`.

| # | System | Rule | What LogicProof does |
|---|---|---|---|
| 1 | Gentzen | ∧E1, ∧E2 | accepts any conjunction: the goal C is reduced to B∧A |
| 2 | Gentzen | ⇒E | accepts any implication: the goal B∧A is reduced to X and X⇒Y |
| 3 | Gentzen | =I | always uses the predicate P, so P(a), P(b) ⊢ a = b is proved with Ax, Ax |
| 4 | Fitch | ∨E | accepts only open boxes, so the second box is nested in the first and may reiterate its assumption: A∨B ⊢ A is "proved" |
| 5 | Fitch | ∃E | checks neither the assumption of the box nor the eigenvariable: ∃x P(x) ⊢ Q is "proved" |
| 6 | Fitch | ∀I | does not check that the constant is fresh: P(c) ⊢ ∀x P(x) is "proved" |
| 7 | Fitch | ¬E, ¬¬E, C | read `negation.value`, but the parser stores the negated formula in `operand`: ¬E and ¬¬E always refuse, C throws a TypeError |
| 8 | Sequent | ¬l, ⇒l, cut | intuitionistic mode does not limit the right side for these rules, so ¬¬A ⊢ A is proved intuitionistically |
| 9 | Sequent | ⊤l, ⊥r | the rules are empty functions; the button only shows a notice |
| 10 | Gentzen | Ax2, Ax3, Ax5 | the operator is not checked, so `¬(0 < s(y))` is Ax2 and `s(a + 0) + 1 = 1` is Ax5; Ax3 accepts `0 ≠ s(y) ⇒ ∃y (s(y) = s(y))`, where y is captured |
| 11 | Gentzen | Ax | closes an axiom of a theory that is switched off |

Earlier findings from reading the code: the Fitch completion check and theory-axiom Ax compare
∧ and ∨ commutatively; ¬¬A and ¬(¬A) are different formulas because double negation is stored
with a count; quantified formulas are compared by the name of the bound variable.

## Intended differences

- **Induction hypothesis.** LogicProof keeps the hypothesis φ(x) of Ind internally but does not show
  it in Γ; here the step may be written with it or, when it is not needed, without it.
- **Ind** is offered only with Robinson arithmetic (LogicProof shows it in every predicate task).
- **Fitch boxes for ∀I.** OnlineProver writes `[c]`; LogicProof's line `c` works too, as long as
  no other line uses it.
- **Cut.** LogicProof's card shows `Γ, Δ ⊢ Λ, Σ` but the rule keeps the whole context in both
  premises; here both forms are accepted.
- **⊤I in Fitch** exists only here.
- **LJ.** In intuitionistic mode ⇒l, ¬l and cut use the LJ forms (`Γ ⊢ φ` and `Γ, ψ ⊢ Δ` give
  `Γ, φ ⇒ ψ ⊢ Δ`), and cr and exr are hidden.
- **Where rules are checked.** LogicProof checks conditions in its dialogs; OnlineProver checks
  every step again in the core (`validate`), also for stored and imported proofs.

## Categories

The built-in worlds follow the categories of the LogicProof examples: for each proof system
(Gentzen, Fitch, sequent calculus) there are Propositional, Predicate and Theories worlds.

## Not ported yet

- LaTeX export, Monaco editor, smart mode, the guided tour, Slovak and Ukrainian UI.
