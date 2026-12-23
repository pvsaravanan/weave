# Coding standards

Biome formats and lints. If Biome and a preference disagree, Biome wins. Do not reformat files you did not change.

## TypeScript

- Strict mode. Avoid `any`; use `unknown` and narrow it. An unavoidable `any` needs a comment with the reason.
- Use `@ts-expect-error` with a reason, never `@ts-ignore`.
- Validate data that enters the app (imported files, stored records, URL parameters) before treating it as typed.
- Model states so that invalid ones cannot be written: prefer a discriminated union to several booleans.

```ts
// Avoid: allows loading and error at once
type State = { loading: boolean; error?: Error; doc?: Doc };

// Prefer
type State =
  | { status: 'loading' }
  | { status: 'error'; error: Error }
  | { status: 'ready'; doc: Doc };
```

## Naming

| Thing | Style | Example |
| --- | --- | --- |
| Files and folders | `kebab-case` | `slash-menu.tsx` |
| Components and types | `PascalCase` | `SlashMenu` |
| Functions and variables | `camelCase` | `createDoc` |

## Code

- Keep domain logic in plain functions outside components, so it can be tested without rendering.
- Comments explain why, not what. No commented-out code and no `console.log`.
- Handle errors where something useful can be done. Never swallow one: a failed save must be visible to the user.
- Put unfinished work behind a flag in `apps/web/src/flags.ts` so `main` stays releasable.
- Do not log or send document content anywhere.

## UI

- Use shared components and theme tokens from `packages/ui`. Do not hard-code colors, spacing or fonts.
- Check light and dark themes, plus empty, loading and error states.
- Use semantic HTML. Everything works by keyboard, focus stays visible, and icon-only buttons have a label.
- If the issue does not settle a design question, ask instead of inventing one.

## Tests

| Kind | Tool | Location |
| --- | --- | --- |
| Unit and component | Vitest | Next to the code, `*.test.ts(x)` |
| Storage adapters | Shared contract suite | `packages/storage` |
| User journeys | Playwright | `apps/web/e2e` |

- Test what the user or caller sees, not internals. Name tests after the behavior.
- Cover offline use, empty data and reload for anything that saves.
- Run the affected tests while working and the full check once before the PR.
