# What the checker says

A message names the **place** and the **kind** of the mistake. It never says which formula,
premise, label or line should stand there instead: with that, a student could press Check and
copy the answer. For the same reason a wrong step gets one message, whether the rule is the
wrong one or one of its premises is. The shape of every rule is in the rule table.

All messages below are tested in `tests/errors.test.js`. In Slovak the same messages come from
`src/platform/i18n-sk.js` (tested in `tests/i18n.test.js`), e.g. *Tento krok nie je správnym
použitím ⇒E*.

## Every system

| Mistake | Message |
|---|---|
| The step does not follow the rule | This step is not a correct use of ⇒E |
| Unknown rule | Unknown rule "⇒X": see the rule table for the names |
| Classical rule in an intuitionistic task | LEM is not allowed in this task (classical rule) |
| Variable not fresh | ∀I: The variable condition of the rule is not met: the variable must be fresh |
| Equality step | =E: The formula is not obtained by replacing equal terms |
| Axiom name on another formula | This is not an instance of axiom Q4 |
| Syntax | Syntax error at position 3: the formula ends too early (something is missing) |

## Trees (natural deduction, sequents)

| Mistake | Message |
|---|---|
| Number of premises | ∧I takes a different number of premises |
| Label where none belongs, or too many | ∧I does not discharge assumptions, so it takes no label · Too many labels for ⇒I |
| Label not available here | "a" is not an assumption that can be used here |
| Label of another formula | The label a stands for a different formula |
| `Premise` on another formula | This is not a premise of the task |
| Branch not closed | Not proved yet |
| Goal changed | The proof must end with the goal of the task |
| No ⊢ in a sequent | A sequent needs ⊢ (type \|-) |
| Two formulas right in LJ | Intuitionistic logic allows at most 1 formula on the right of ⊢ |

## Fitch

| Mistake | Message |
|---|---|
| Number of lines | ⇒E uses a different number of lines or boxes |
| Range that is not a box | Lines 1-1 are not a whole closed box |
| Line or box out of reach | Line 2 is inside a closed box and cannot be used here |
| Justification written wrongly | Write the rule and then the line numbers, e.g. "⇒E 1, 3" or "⇒I 3-5" |
| Box not finished | Not finished: a box is still open |
| Wrong last line | Not finished: the last line must be the goal, outside all boxes |
