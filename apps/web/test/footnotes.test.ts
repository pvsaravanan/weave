import { describe, expect, it } from 'vitest';
import { docFootnotes, markFootnotes, numberFootnotes } from '../src/editor/Footnotes';
import { normalizeHtml } from '../src/editor/caret';
import { footnoteHtml } from '@weave/core/html';
import type { Doc } from '@weave/model/types';

describe('footnotes in the page', () => {
  it('numbers footnotes in reading order and renumbers when one is removed', () => {
    const page = document.createElement('div');
    page.innerHTML = `<p>A${footnoteHtml('one')}</p><p>B${footnoteHtml('two')} C${footnoteHtml('three')}</p>`;
    numberFootnotes(page);
    expect([...page.querySelectorAll('.footnote-ref')].map((r) => r.textContent)).toEqual(['1', '2', '3']);
    page.querySelector('.footnote-ref')!.remove();
    numberFootnotes(page);
    expect([...page.querySelectorAll('.footnote-ref')].map((r) => r.textContent)).toEqual(['1', '2']);
  });

  it('never saves the drawn number or any attribute on the span', () => {
    const p = document.createElement('p');
    p.innerHTML = `Claim${footnoteHtml('Smith')}`;
    markFootnotes(p);
    numberFootnotes(p);
    expect(p.textContent).toBe('Claim1');
    expect(normalizeHtml(p.innerHTML)).toBe(`Claim${footnoteHtml('Smith')}`);
  });

  it('lists a doc’s footnotes in page order, including table cells', () => {
    const doc = {
      elements: [
        {
          id: 'n', type: 'note', inPage: true,
          blocks: [
            { id: 'a', type: 'paragraph', text: `x${footnoteHtml('first')}` },
            { id: 't', type: 'table', text: '', rows: [[`cell${footnoteHtml('second')}`, '']] },
          ],
        },
      ],
    } as unknown as Doc;
    expect(docFootnotes(doc)).toEqual(['first', 'second']);
  });
});
