---
name: weave-conventions
description: Development conventions for the Weave monorepo, covering project structure, TypeScript coding standards, tests, branches, commits, pull requests, reviews, releases, documentation and ADRs. Use when writing, changing, refactoring or reviewing code in this repository, adding a package or dependency, naming a branch, writing a commit message, preparing a pull request, or recording a decision. Not for general programming questions unrelated to this repository.
---

# Weave conventions

Weave is a workspace app (docs, canvas, databases) built by two equal partners, @pvsaravanan and
@musfiramahjabeenmm. Neither is a lead, and each change is approved by the other person.
Phase 1 is local-first: data lives in the browser and the app must work offline. Phase 2 adds a server and sync.

## Read what the task needs

| Task | Read first |
| --- | --- |
| Add or move code, packages, dependencies or storage | [project-structure.md](references/project-structure.md) |
| Write, refactor or review code and tests | [coding-standards.md](references/coding-standards.md) |
| Branch, commit, open or review a PR, release | [git-and-prs.md](references/git-and-prs.md) |
| Write docs or an ADR, or make a decision that is hard to reverse | [documentation.md](references/documentation.md) |

## Which source wins

1. What the developer asks for now.
2. Config that runs: `commitlint.config.mjs`, `lefthook.yml`, `.github/workflows/`, `biome.json` once it exists.
3. Accepted ADRs in `docs/adr/`.
4. `CONTRIBUTING.md`, then this skill.

If two sources disagree, follow the higher one and tell the developer about the mismatch.
Check that a file, script or package exists before relying on it: the monorepo is still being set up.

## Always

- **Start from an issue.** Read its acceptance criteria and stay inside them. Note unrelated problems for a new
  issue instead of fixing them in the same change.
- **Keep changes small.** One task per PR, with no fixed line limit. Propose a split when a PR covers more than one task.
- **Follow the code that is there.** Look for an existing helper, component or pattern before adding one.
- **Protect user data.** In Phase 1 the browser holds the only copy. Never ship a storage change that can drop or
  corrupt existing data; write and test the migration.
- **Keep it working offline.** No Phase 1 feature may need a network request.
- **Test behaviour changes.** A bug fix starts with a failing test. Never skip, weaken or delete a test to get green.
- **Never commit secrets.** `.env` files stay untracked; document variables in `.env.example`.
- **Report honestly.** Say which checks you ran and what failed or was not run.

## Ask the developer first

- Pushing, opening or merging a PR, creating issues, or changing GitHub settings, unless they already asked for it.
- Adding a runtime dependency, a new package, or a change to a shared contract (`packages/model`, storage interface).
- Choosing something an ADR should decide, such as the editor engine, canvas renderer or sync backend.
- Deleting files or data, or rewriting history on a branch someone else uses.

Never push to `main`, bypass hooks with `--no-verify`, edit `CHANGELOG.md` or versions by hand, or move a release tag.

## Before calling work done

1. Every acceptance criterion is met, and you tried one edge case (offline, empty or large data).
2. `pnpm turbo run lint typecheck test build` passes. If there is no root `package.json` yet, say that there was
   nothing to run.
3. The diff has no debug logs, commented-out code, stray files or unrelated edits.
4. Docs changed with the behaviour: package README, ADR or `CONTRIBUTING.md`.
5. The proposed PR title passes the rules in [git-and-prs.md](references/git-and-prs.md).
