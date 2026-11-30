/**
 * Mermaid, loaded only when a doc shows a diagram (bundled with the app; nothing is fetched).
 *
 * Diagrams are drawn in Mermaid's `strict` security mode and then shown as an <img> of the SVG,
 * never inserted into the page: an SVG displayed as an image can't run scripts, load resources or
 * read the page, so even a gap in Mermaid's own sanitising can't reach the app.
 */
type Mermaid = typeof import('mermaid').default;
let lib: Promise<Mermaid> | null = null;
let themed: 'default' | 'dark' | null = null;
let seq = 0;

function load(): Promise<Mermaid> {
  lib ??= import('mermaid')
    .then((m) => m.default)
    .catch((err) => {
      lib = null;
      throw err;
    });
  return lib;
}

/** The app's current theme (system, or the one chosen in settings). */
function appTheme(): 'default' | 'dark' {
  const forced = document.documentElement.getAttribute('data-theme');
  const dark = forced ? forced === 'dark' : window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return dark ? 'dark' : 'default';
}

export type DiagramResult = { ok: true; src: string } | { ok: false; error: string };

/** Render Mermaid source to an image URL (SVG data URL), or an error message. */
export async function renderDiagram(code: string): Promise<DiagramResult> {
  let mermaid: Mermaid;
  try {
    mermaid = await load();
  } catch {
    return { ok: false, error: 'The diagram renderer could not be loaded.' };
  }
  const theme = appTheme();
  if (themed !== theme) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme,
      // labels as SVG text (not HTML in <foreignObject>), so they draw inside an <img>
      htmlLabels: false,
      flowchart: { htmlLabels: false },
      fontFamily: 'Arial, Helvetica, sans-serif',
    });
    themed = theme;
  }
  try {
    const { svg } = await mermaid.render(`weave-mermaid-${++seq}`, code);
    return { ok: true, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` };
  } catch (err) {
    // mermaid leaves its error graphic in the page; remove it
    document.getElementById(`dweave-mermaid-${seq}`)?.remove();
    return { ok: false, error: err instanceof Error ? err.message.split('\n')[0] : 'Invalid diagram' };
  }
}
