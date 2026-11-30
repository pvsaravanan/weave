import { describe, expect, it } from 'vitest';
import { blocksToMd, inlineHtmlToMd, inlineMdToHtml, mdToBlocks } from '../lib/markdown';
import { sanitizeInline, htmlToText, docRefsIn } from '../lib/html';

describe('inline markdown', () => {
  it('round-trips basic formatting', () => {
    const html = inlineMdToHtml('a **bold** *it* `co<de>` ~~gone~~ [link](https://x.dev)');
    expect(html).toBe('a <b>bold</b> <i>it</i> <code>co&lt;de&gt;</code> <s>gone</s> <a href="https://x.dev">link</a>');
    expect(inlineHtmlToMd(html)).toBe('a **bold** *it* `co<de>` ~~gone~~ [link](https://x.dev)');
  });
  it('drops unsafe link schemes', () => {
    const out = inlineMdToHtml('[x](javascript:alert(1))');
    expect(out).not.toContain('<a');
    expect(out).not.toContain('javascript');
  });
  it('resolves [[doc]] references', () => {
    const html = inlineMdToHtml('see [[Plan]]', (t) => (t === 'Plan' ? 'abc' : undefined));
    expect(docRefsIn(html)).toEqual(['abc']);
    expect(inlineHtmlToMd(html, () => 'Plan')).toBe('see [[Plan]]');
  });
});

describe('block markdown', () => {
  const md = `# Title

## Section
- one
  - nested
1. first
2. second
- [x] done
- [ ] todo
> quoted
---
\`\`\`ts
const a = 1;
\`\`\`
| A | B |
| --- | --- |
| 1 | 2 |
plain text`;

  it('parses the main block types', () => {
    const { title, blocks } = mdToBlocks(md);
    expect(title).toBe('Title');
    expect(blocks.map((b) => b.type)).toEqual([
      'h2', 'bulleted', 'bulleted', 'numbered', 'numbered', 'todo', 'todo', 'quote', 'divider', 'code', 'table', 'paragraph',
    ]);
    expect(blocks[2].indent).toBe(1);
    expect(blocks[5].checked).toBe(true);
    expect(blocks[9].text).toBe('const a = 1;');
    expect(blocks[9].language).toBe('ts');
    expect(blocks[10].rows).toEqual([['A', 'B'], ['1', '2']]);
  });

  it('serializes back to equivalent markdown', () => {
    const { blocks } = mdToBlocks(md);
    const again = mdToBlocks(blocksToMd(blocks)).blocks;
    expect(again.map((b) => [b.type, b.text, b.indent ?? 0])).toEqual(blocks.map((b) => [b.type, b.text, b.indent ?? 0]));
  });
});

describe('sanitize', () => {
  it('keeps the inline subset only', () => {
    const out = sanitizeInline('<div><strong>a</strong><script>x()</script><img src=x onerror=1><a href="javascript:x" onclick="y">l</a><em>i</em></div>');
    expect(out).toBe('<b>a</b><a>l</a><i>i</i>');
  });
  it('extracts text', () => {
    expect(htmlToText('a<br>b &amp; <b>c</b>')).toBe('a\nb & c');
  });
});
