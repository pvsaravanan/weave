# @weave/ui

Shared components and theme tokens. It depends on no feature or storage package.

## Use

Import the styles once, before any component:

```tsx
import '@weave/ui/styles.css';
import { AppLayout } from '@weave/ui';

<AppLayout sidebar={<nav>…</nav>} header={<h1>Projects</h1>}>
  <p>Page content</p>
</AppLayout>;
```

| Export                             | What it does                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------- |
| `styles.css`                       | The font, the tokens and the base styles                                                    |
| `AppLayout`                        | The sidebar, the header and the content panel. At 720 px and below, the sidebar is a drawer |
| `getThemeChoice`, `setThemeChoice` | Read or change the theme: `system`, `light` or `dark`                                       |

## Tokens

`src/tokens.css` holds every colour, font size, space, radius, shadow and duration. Use them in CSS:

```css
.card {
  padding: var(--space-6) var(--space-7);
  border: var(--border-default);
  border-radius: var(--radius-card);
  background: var(--color-bg-elevated);
  font: var(--type-ui);
}
```

- Never write a colour outside that file. A test in `apps/web` fails if you do.
- A colour that differs between themes is one line: `light-dark(<light>, <dark>)`.
- `light-dark()` needs Chrome 123, Safari 17.5 or Firefox 120, or newer.

## Theme

"System" needs no JavaScript: the browser follows the computer's setting. Choosing light or dark sets
`data-theme` on `<html>` and saves the choice in `localStorage`. A small script in `apps/web/index.html` applies the
saved choice before the first paint, so the page does not flash in the wrong theme.
