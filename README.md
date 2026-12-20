# OnlineProver 2.0

A front-end platform where students practise formal proofs the way they write them on paper:
they write every formula and every rule name themselves, and the checker tells them where a
step is wrong, but not what should stand there. It is not a calculator — nothing is derived automatically. Exercises are grouped into
worlds of levels (as in Rocq Game); each level opens the editor its proof system needs:

- **natural deduction** trees with labelled assumptions (as in [OnlineProver](http://onlineprover.com)),
- **natural deduction with contexts** `Γ ⊢ φ` (as in LogicProof's Gentzen mode),
- **sequent calculus** LK / LJ,
- **Fitch** lines with boxes,

in propositional or predicate logic, classical or intuitionistic, optionally with Robinson
arithmetic or order axioms.

Everything runs in the browser and the site is static, so it can be hosted on GitHub Pages.
Progress and the lecturer's edits are stored in localStorage and can be exported and imported.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # tests (vitest)
npm run build    # static site in dist/
```

## Students

- **Write the proof.** In a tree, the goal is at the bottom. Draw a line above a formula
  (`+ rule`), write the rule name on it and the premises above it (`+` adds a premise).
  Picking a rule in the rule table writes its name and leaves empty places for its premises,
  with the shape of each premise shown in grey; the formulas you write yourself.
- **Assumptions.** A rule that discharges an assumption gets a label, `⇒I [a]`; the assumption
  is closed with `[ ] close` and the label, and looks as on paper: `[A]ᵃ`. Premises of the task
  are closed with `Premise`, axioms of a theory with their name (`Q4`).
- **Fitch.** Each line has a formula and a justification such as `⇒E 1, 3` or `⇒I 3-5`.
  `⊏` opens a box with an assumption, `⊐` continues outside it; `[c]` opens a box with a fresh
  variable (∀I), `[c] P(c)` one for ∃E.
- **Check** (`Ctrl+Enter`). Every formula, rule and step is checked. The sheet gets numbered
  marks; the list under it names the place and the kind of the mistake (a step that is not a
  correct use of its rule, a variable that is not fresh, an open branch), never the right
  formula. All messages: [docs/checker-messages.md](docs/checker-messages.md).
- **Typing.** `->` ⇒, `/\` or `&` ∧, `\/` or `|` ∨, `~` ¬, `_|_` ⊥, `|-` ⊢, `!=` ≠, `forall` ∀,
  `exists` ∃, or use the symbol bar. Predicates `P(x)`, terms `s(0)`, `x + y`, `x * y`.
  LaTeX names such as `\to`, `\land`, `\neg` work too. The bar also has the letters of the task.
- **Keyboard.** In a tree, `Enter` draws a line and opens a list of rules, `Enter` again goes to
  the premises; `Shift+Enter` closes a branch, `Alt`+arrows move, `Alt+C` copies the line below.
  In Fitch, `Enter` goes on to the next field or line, `Alt+→` / `Alt+←` open and leave a box, and
  a click on a line number or on the bar of a box adds it to the justification. Line numbers
  follow when lines are added or removed.
- **Language.** EN / SK in the top bar switches the interface, the tasks and the checker's messages
  between English and Slovak (slovenčina). Without a choice, a browser set to Slovak or Czech
  starts in Slovak. The names of the rules (`⇒E`, `∧I`) and the words `Premise` and `Assumption`
  are the same in both languages.
- **Theme.** ☀ / ☾ in the top bar switches between the light and the dark theme.
- **Progress.** Solved levels are kept with their proofs; export, import or delete them on the
  Progress page. The Playground proves any formula in any system.

## Lecturers

Click "Lecturer mode" and enter the password (default `lecturer`; `src/platform/auth.js` stores
only its SHA-256 hash). The check runs in the browser, so it keeps the editing tools out of
students' way but is not real security.

- **Worlds and levels**: create, edit, reorder and delete them; a level has a goal (`φ` or
  `Γ ⊢ φ`) and settings (proof system, logic, paradigm, theories).
- **Two languages**: the editors of worlds and levels have a field for the title and the
  description in English and in Slovak. Students see the language they chose and, where a text
  is missing, the other one; the lecturer page marks worlds and levels without a translation.
  In `worlds.json` the Slovak texts stand next to the English ones:
  `{ "title": "Identity", "i18n": { "sk": { "title": "Identita" } } }`. Worlds saved in the
  browser before the Slovak texts existed get them with "Add the Slovak texts of the built-in
  worlds" (only missing texts are added).
- **Proof systems** are data: each is a JSON file of rule schemas. The Proof systems page edits
  them with a live check and shows the rule table students will see. Write rules like
  `{ "name": "⇒E", "premises": ["A ⇒ B", "A"], "conclusion": "B" }`,
  `{ "premises": [{ "formula": "B", "assume": "A" }] }` for a discharged assumption,
  `"A[t/x]"` for substitution, `"Γ, A ⊢ Δ"` for sequents, `"[A … B]"` for Fitch boxes, and
  conditions such as `"fresh(a)"`. The page lists every option. The Slovak name, description,
  rule-table headings and rule notes of a system are written in the fields "Texts in Slovenčina"
  under the editor; they are kept in the system's `"i18n": { "sk": { … } }` part.
- **Publish for everyone**: the site loads these files next to `index.html`:

  ```
  public/worlds.json            worlds and levels
  public/theories.json          axioms of the theories
  public/systems/index.json     the list of systems
  public/systems/<id>.json      one proof system each
  ```

  Download them in lecturer mode, put them into `public/`, commit and push. The workflow in
  `.github/workflows/pages.yml` tests, builds and publishes the site on GitHub Pages
  (Settings → Pages → Source: GitHub Actions). On an already built site the same files can be
  replaced in its folder directly, without building.

## Built-in worlds

The worlds page is organised like the LogicProof examples: one section per proof system with
the categories Propositional, Predicate and Theories. Several worlds include exercises from two
courses at KPI FEI TUKE: [Logic for Computer Science](https://kurzy.kpi.fei.tuke.sk/lpi/) and
[Type Theory](https://kurzy.kpi.fei.tuke.sk/tt/).

## Checked against LogicProof

`tests/logicproof.test.js` takes proofs built in LogicProof, writes them out as a student would
and checks them with the JSON systems; it also checks that the LogicProof mistakes listed in
[docs/logicproof-comparison.md](docs/logicproof-comparison.md) are rejected.

`tests/soundness.test.js` compares the propositional rules of every system with truth tables and
keeps wrong proofs that must be refused, such as `P(c) ⇒ ∀x P(x)`.

`tests/logicproof-rules.test.js` checks one step of every LogicProof rule and all axioms.

## Structure

```
public/                  data: systems, theories, worlds (no build needed to change them)
src/parser/              LogicProof grammar and ANTLR parser, conversion to formulas
src/core/formula.js      formulas and terms, substitution, matching, printing
src/core/schema.js       rule schemas: compiling, matching, side conditions
src/core/systems.js      compiling a system file, rule names
src/core/check-tree.js   checking proof trees (natural deduction, sequents)
src/core/check-fitch.js  checking Fitch proofs
src/core/goal.js         reading a goal such as Γ ⊢ φ
src/core/fitch-refs.js   line numbers in Fitch justifications
src/platform/            loading the data files, localStorage, lecturer login
src/platform/i18n*.js    languages: t() for the interface, loc() for data, the Slovak texts
src/ui/write/            the proof editors and the rule table
src/ui/                  pages, lecturer pages, proof-system editor
tests/                   tests
```
