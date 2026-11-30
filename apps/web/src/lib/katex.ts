import type { KatexOptions } from 'katex';

/**
 * KaTeX, loaded only when a doc shows an equation. Its stylesheet and fonts are bundled with the
 * app, so nothing is fetched online.
 */
type Katex = typeof import('katex').default;
let lib: Promise<Katex> | null = null;

export function loadKatex(): Promise<Katex> {
  lib ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')])
    .then(([m]) => m.default)
    .catch((err) => {
      lib = null; // let a later render retry (e.g. after a failed chunk load)
      throw err;
    });
  return lib;
}

/**
 * Locked-down rendering: no `trust` (so \\href, \\url, \\includegraphics and \\htmlData are refused),
 * no global macro definitions leaking between equations, bounded size and expansion, and errors
 * shown in place instead of thrown.
 */
const OPTIONS: KatexOptions = {
  throwOnError: false,
  trust: false,
  strict: 'ignore',
  globalGroup: false,
  maxSize: 40,
  maxExpand: 500,
  output: 'htmlAndMathml',
};

/** Render `latex` into `el` (replacing its content). Resolves false if KaTeX couldn't be loaded. */
export async function renderLatex(el: HTMLElement, latex: string, displayMode: boolean): Promise<boolean> {
  let katex: Katex;
  try {
    katex = await loadKatex();
  } catch {
    el.textContent = latex;
    return false;
  }
  katex.render(latex, el, { ...OPTIONS, displayMode });
  return true;
}
