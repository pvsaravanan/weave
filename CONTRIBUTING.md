# Contributing to Weave

Weave is built by two equal partners. Neither is a lead; every change is reviewed by the other.
The full process is in the shared doc "Weave: equal-partner GitHub collaboration system". This is the short version.

## Workflow

1. **Idea** → Discussion (*Ideas*). **Decision** → Discussion (*RFCs*) → ADR in `docs/adr/`.
2. **Work** → an issue from a form (Feature, Bug, Technical issue, Task). Triage within 1 working day.
3. **Pick up** → assign yourself, set Status `In progress`. WIP limit: 2 items per person.
4. **Branch** → `feat|fix|chore|refactor|docs/<issue#>-<slug>` off `main`. Open a draft PR on day one.
5. **PR** → Conventional Commit title, fill the template, `Closes #<n>`. Under ~400 changed lines.
6. **Review** → the other partner responds within 1 working day, tests the change, approves or requests changes.
7. **Merge** → the author squash-merges after approval and green CI (or enables auto-merge).
8. **Release** → release-please opens a release PR; the release driver (alternating) merges it.

Bugs are fixed by the partner who did **not** report them, unless you both agree otherwise.

## Commit and PR titles

`type(scope)!: summary` — types: feat, fix, perf, refactor, docs, test, build, ci, chore, revert.
Scopes: app, editor, canvas, databases, model, storage, sync, ui, infra, docs, deps, release.

## Review comment prefixes

`blocker:` `change:` block merge. `question:` `suggestion:` `nit:` `praise:` don't.

## Disagreements

1. Discuss on the PR or issue, each stating the strongest version of the other's view.
2. Still stuck after one round → 30-minute call; write the outcome on the thread.
3. Still stuck → time-boxed spike (max 1 day) or pick the option that is easier to reverse, and record it in an ADR
   with a review date.
4. Default tie-breaker for code inside one PR: the author decides on `suggestion:`/`nit:`; the reviewer decides
   on `blocker:` items that concern data loss, security or acceptance criteria.

## Local setup

```sh
pnpm install        # also installs Lefthook git hooks
pnpm dev
pnpm turbo run lint typecheck test
```
