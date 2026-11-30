import { describe, expect, it } from 'vitest';
import { renderInlineMath } from '../src/editor/MathBlocks';
import { normalizeHtml } from '../src/editor/caret';
import { inlineMathHtml } from '@weave/core/html';

const settle = async (el: HTMLElement) => {
  for (let i = 0; i < 50 && !el.querySelector('.katex'); i++) await new Promise((r) => setTimeout(r, 20));
};

describe('inline equations in the editor', () => {
  it('draws KaTeX inside the atom, and saving keeps only the source', async () => {
    const el = document.createElement('div');
    el.innerHTML = `E ${inlineMathHtml('mc^2')} done`;
    renderInlineMath(el);
    await settle(el);
    expect(el.querySelector('.inline-math .katex')).not.toBeNull();
    expect(normalizeHtml(el.innerHTML)).toBe(`E ${inlineMathHtml('mc^2')} done`);
  });

  it('shows a placeholder for an empty equation without storing it', () => {
    const el = document.createElement('div');
    el.innerHTML = inlineMathHtml('');
    renderInlineMath(el);
    expect(el.querySelector('.inline-math')!.textContent).toBe('Equation');
    expect(el.querySelector('.inline-math')!.getAttribute('class')).toBe('inline-math');
    expect(normalizeHtml(el.innerHTML)).toBe(inlineMathHtml(''));
  });

  it('refuses KaTeX commands that need trust (links, HTML attributes)', async () => {
    const el = document.createElement('div');
    el.innerHTML = inlineMathHtml('\\href{javascript:alert(1)}{x} \\htmlData{foo=bar}{y}');
    renderInlineMath(el);
    await settle(el);
    expect(el.querySelector('a')).toBeNull();
    expect(el.querySelector('[data-foo]')).toBeNull();
  });
});
