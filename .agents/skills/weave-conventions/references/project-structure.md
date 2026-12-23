# Project structure

## In the repository today

| Path | Purpose |
| --- | --- |
| `.github/` | Workflows, issue forms, PR template, CODEOWNERS; `settings/` holds copies of labels and rulesets |
| `docs/adr/` | Architecture decision records |
| `scripts/` | Repository setup scripts |
| `commitlint.config.mjs`, `lefthook.yml` | Commit rules and git hooks |
| `release-please-config.json`, `renovate.json` | Release and dependency automation |

## Planned layout (pnpm workspaces + Turborepo)

This is the direction, not a record of what exists. Create a package only when an issue calls for it, and follow the
accepted ADRs if they differ.

| Path | Responsibility | May import |
| --- | --- | --- |
| `apps/web` | App shell, routing, PWA; wires storage into features | Any package |
| `packages/model` | Domain types and rules, no I/O | No other workspace package |
| `packages/storage` | `WeaveStorage` interface and local adapters | `model` |
| `packages/ui` | Shared components and theme tokens | No feature or storage package |
| `packages/editor`, `packages/canvas`, `packages/databases` | One feature area each | `model`, `ui` |

## Boundaries

- Feature packages never import `storage`. They receive data and callbacks; only `apps/web` connects storage.
- Import a package by its entry point, `@weave/model`, never `@weave/model/src/...`.
- Export only what another package uses. No circular dependencies.
- Keep code in its feature until a second feature needs it, then move it to a shared package.

## Shared contracts

`packages/model` and the `WeaveStorage` interface affect both developers, so they change on their own:

1. Use a `contract/<issue#>-<name>` branch holding only the contract change, its adapters and a contract test.
2. Prefer additive changes: optional fields and new methods. Deprecate before renaming or removing.
3. Every storage adapter passes the same contract test suite.

Records are built so Phase 2 sync needs no rewrite: globally unique ids, created and updated timestamps, and
soft deletes. Do not use auto-increment ids, and hard-delete a record only when the user empties the trash.

## Dependencies

- Use pnpm only. Commit `pnpm-lock.yaml` with the `package.json` change.
- Check for a platform API or existing dependency first. State size, maintenance and license in the PR. Weave is
  Apache-2.0, so avoid dependencies whose license conflicts with it.
- Renovate handles routine updates. Keep manual upgrades in their own PR.
- Change root tooling (`turbo.json`, root `package.json`, `biome.json`, workflows) in a separate `chore(infra)`,
  `build` or `ci` PR.
