# Weave

Weave is a local-first workspace app. Docs, whiteboards and databases are one body of content: every doc opens as a page
or as an infinite canvas, and both show the same content. Two equal partners build it, @pvsaravanan and
@musfiramahjabeenmm. Neither is a lead, and each change is approved by the other person.

- **Phase 1 (to v1.0):** everything runs and is stored in the browser. No account, no server, works offline.
- **Phase 2 (to v2.0):** adds a server, sync and collaboration. Do not build any of it early.

The repo is being built from scratch. Check that a file, script or package exists before relying on it.

## Product rules

When two features conflict, these decide:

1. One content, two views. Page and canvas never hold separate copies.
2. The device holds the data. No Phase 1 feature may need the network.
3. The user owns the data. Any doc or workspace can be exported, and imports back in full.
4. Nothing is lost. Edits save as they happen, survive a reload and can be undone.
5. Structure lives with the content. Databases, files, links and comments sit inside their doc.

## Stack and layout

Planned: pnpm workspaces, Turborepo, strict TypeScript, Vite and React, Yjs for doc content, Dexie (IndexedDB) for
records, Biome, Vitest and Playwright. Node version is in `.nvmrc`.

| Path | Holds | May import |
| --- | --- | --- |
| `apps/web` | App shell and routes; connects storage to features | Any package |
| `packages/model` | Record types and rules | No other workspace package |
| `packages/core` | Logic with no interface, such as converters and geometry | `model` |
| `packages/storage` | `WeaveStorage` interface and its adapters | `model` |
| `packages/ui` | Shared components and theme tokens | No feature or storage package |
| `packages/editor`, `packages/canvas`, `packages/databases` | One feature area each | `model`, `core`, `ui` |

Feature packages never import `storage`. Create a package only when a task calls for it.

These are not decided yet. Do not pick one inside a feature PR; each needs a spike and an ADR in `docs/adr/`:
the editor engine, the canvas renderer and the Phase 2 server stack.

## Commands

Once the root `package.json` exists:

- Install: `pnpm install`
- Run: `pnpm dev`
- Full check before a PR: `pnpm turbo run lint typecheck test build`

## How to work here

- Before writing or reviewing code, naming a branch, committing or preparing a PR, read
  `.agents/skills/weave-conventions/SKILL.md` and the reference it lists for the task.
- Start from an issue and stay inside its acceptance criteria. Keep a PR to one task; there is no line limit.
- For anything beyond a small fix, show a short plan and wait for a yes before editing.
- Changes to `packages/model` or the `WeaveStorage` interface go alone, on a `contract/` branch.
- Behaviour changes need tests. A bug fix starts with a failing test. Never skip or weaken a test to get green.
- Ask before pushing, opening or merging a PR, or adding a dependency. Never push to `main` or use `--no-verify`.
- This repository is public. Never commit secrets, personal data or private links.
- Finish by saying which checks you ran, and what failed or was not run.
