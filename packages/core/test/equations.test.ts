import { describe, expect, it } from 'vitest';
import { blocksToMd, inlineHtmlToMd, inlineMdToHtml, mdToBlocks } from '../src/markdown';
import { htmlToText, inlineMathHtml, sanitizeInline, sanitizeStoredHtml, stripAtomContent } from '../src/html';

describe('equations', () => {
  it('round-trips display equations through Markdown, one-line and multi-line', () => {
    const { blocks } = mdToBlocks('Before\n\n$$\n\\int_0^1 x^2\\,dx\n$$\n\n$$E = mc^2$$\n');
    expect(blocks.map((b) => [b.type, b.text])).toEqual([
      ['paragraph', 'Before'],
      ['equation', '\\int_0^1 x^2\\,dx'],
      ['equation', 'E = mc^2'],
    ]);
    expect(blocksToMd(blocks.slice(1))).toBe('$$\n\\int_0^1 x^2\\,dx\n$$\n\n$$\nE = mc^2\n$$\n');
  });

  it('reads inline $math$ but leaves prices, escaped dollars and code alone', () => {
    expect(inlineMdToHtml('Energy $E = mc^2$ here')).toBe(`Energy ${inlineMathHtml('E = mc^2')} here`);
    expect(inlineMdToHtml('costs $5 and $10')).toBe('costs $5 and $10');
    expect(inlineMdToHtml('a $ b $ c')).toBe('a $ b $ c');
    expect(inlineMdToHtml('`$x$`')).toBe('<code>$x$</code>');
    expect(inlineMdToHtml('x < $a<b$')).toBe(`x &lt; ${inlineMathHtml('a<b')}`);
  });

  it('exports inline equations as $…$', () => {
    expect(inlineHtmlToMd(`Area ${inlineMathHtml('\\pi r^2')} m`)).toBe('Area $\\pi r^2$ m');
  });

  it('stores an inline equation as its source only', () => {
    const drawn = '<span class="inline-math" data-latex="x^2" contenteditable="false"><span class="katex">x²</span></span> ok';
    expect(stripAtomContent(drawn)).toBe('<span class="inline-math" data-latex="x^2" contenteditable="false"></span> ok');
    expect(stripAtomContent('plain <b>text</b>')).toBe('plain <b>text</b>');
    // pasting rendered math keeps the equation, not KaTeX's markup
    expect(sanitizeInline(drawn)).toBe('<span class="inline-math" data-latex="x^2" contenteditable="false"></span> ok');
    // stored equations survive the display sanitizer unchanged
    const stored = inlineMathHtml('a<b');
    expect(sanitizeStoredHtml(stored)).toBe(stored);
  });

  it('reads as its LaTeX in plain text (search, previews)', () => {
    expect(htmlToText(`Energy ${inlineMathHtml('E=mc^2')} here`)).toBe('Energy E=mc^2 here');
  });
});
