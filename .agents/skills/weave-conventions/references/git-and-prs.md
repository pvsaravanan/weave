# Git and pull requests

## Branches

`<type>/<issue#>-<short-name>` from the latest `main`, lowercase with hyphens: `feat/31-canvas-connectors`.

- Types: `feat`, `fix`, `refactor`, `chore`, `docs`, `test`, plus `contract/` for shared contracts and `spike/` for
  experiments that are never merged.
- One issue per branch, kept short-lived. Rebase your own branch on `main` to stay current.

## Commits and PR titles

`type(scope)!: summary`

- **Types:** `feat` `fix` `perf` `refactor` `docs` `test` `build` `ci` `chore` `revert`. Do not use `style`: the local
  hook accepts it, but the `pr-title` check rejects it.
- **Scopes (optional):** `app` `editor` `canvas` `databases` `model` `storage` `sync` `ui` `infra` `docs` `deps` `release`.
- **Summary:** imperative, **all lowercase** (including names such as `readme`), no trailing period. The whole line is
  at most 72 characters.

| Good | Rejected | Why |
| --- | --- | --- |
| `feat(editor): add slash menu` | `feat(editor): Add slash menu` | Uppercase letter |
| `docs: update readme links` | `docs: update README links` | Uppercase letters |
| `fix(storage): keep edits on reload` | `fix(storage): keep edits on reload.` | Trailing period |

PRs are squash-merged, and **the PR title becomes the commit on `main`**; the squash body is blank by default. Mark a
breaking change with `!` in the title, and explain the migration in the PR. If a `BREAKING CHANGE:` or `Release-As:`
footer is needed, the person merging must paste it into the squash message.

## Hooks (Lefthook)

`pre-commit` runs Biome on staged files, `commit-msg` runs commitlint, and `pre-push` type-checks affected packages.
They need `pnpm install`. If a hook fails, fix the cause. If the hook itself is wrong, fix it in a `chore(infra)` PR.

## Pull requests

- Fill in every section of `.github/pull_request_template.md`: what, why, exact test steps, and screenshots or a
  recording for UI changes. Tick only checklist items that are true.
- Include `Closes #N` or `Fixes #N`. The `no-issue` label is for trivial changes only.
- Open a draft early. Self-review the diff before marking it ready.

| Check | What it does |
| --- | --- |
| `pr-title` | Enforces the title rules above, including scopes |
| `pr-hygiene` | Requires a linked issue or `no-issue`; assigns the author and adds a size label |
| `verify` | Runs lint, typecheck, test and build once `package.json` exists. Treat a failure as blocking |
| `e2e` | Runs Playwright once its config exists |

`main` accepts squash merges only and needs one approval from the other partner. New pushes dismiss the approval, and
every conversation must be resolved. The author merges; auto-merge is off.

## Reviews

- Aim to respond within a working day. If that is not possible, a short comment saying when is enough.
- Read the whole diff, follow the test steps, try an edge case and check the acceptance criteria.
- Prefix comments. `blocker:` and `change:` block the merge; `question:`, `suggestion:`, `nit:` and `praise:` do not.
- When reviewing, look for data loss, broken offline use, crossed package boundaries and missing tests before style.

## Releases

release-please keeps a `chore(release): vX.Y.Z` PR open and updates the version and changelog from commits on `main`.
`feat`, `fix`, `perf` and `revert` appear in the changelog, so choose the type by its effect on users. Either partner
merges the release PR. Release tags (`v*`) cannot be moved or deleted.
