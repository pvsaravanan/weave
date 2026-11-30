import { describe, expect, it } from 'vitest';
import type { Doc } from '@weave/model/types';
import { docToMd, inlineHtmlToMd, mdToBlocks } from '../src/markdown';
import { footnoteHtml, htmlToText, sanitizeInline, sanitizeStoredHtml, stripAtomContent } from '../src/html';

const doc = (texts: string[]): Doc => ({
  id: 'd', workspaceId: 'w', title: 'Paper', mode: 'page', createdAt: 0, updatedAt: 0, trashed: false, favorite: false, tags: [],
  elements: [{ id: 'n', type: 'note', x: 0, y: 0, w: 1, h: 1, background: '', inPage: true, blocks: texts.map((text, i) => ({ id: `b${i}`, type: 'paragraph', text })) }],
});

describe('footnotes', () => {
  it('exports numbered references with definitions at the end', () => {
    const md = docToMd(doc([`Claim${footnoteHtml('Smith 2020')}.`, `Another${footnoteHtml('See p. 4')} and more`]));
    expect(md).toBe('# Paper\n\nClaim[^1].\n\nAnother[^2] and more\n\n[^1]: Smith 2020\n[^2]: See p. 4\n');
  });

  it('imports [^id] references from their definitions, wherever they are defined', () => {
    const { blocks } = mdToBlocks('[^a]: First source\n\nOne[^a] two[^b] three[^missing]\n\n[^b]: Second, "quoted"\n');
    expect(blocks).toHaveLength(1);
    expect(blocks[0].text).toBe(`One${footnoteHtml('First source')} two${footnoteHtml('Second, "quoted"')} three[^missing]`);
  });

  it('stores only the note text: the drawn number, ids and markup are dropped', () => {
    const drawn = '<span class="footnote-ref" data-note="Src" contenteditable="false"><sup>3</sup></span>';
    expect(stripAtomContent(drawn)).toBe(footnoteHtml('Src'));
    expect(sanitizeInline(drawn)).toBe(footnoteHtml('Src'));
    expect(sanitizeStoredHtml(footnoteHtml('a < b'))).toBe(footnoteHtml('a < b'));
  });

  it('keeps the note readable without a collector and in plain text', () => {
    expect(inlineHtmlToMd(`Claim${footnoteHtml('Smith')}`)).toBe('Claim [Smith]');
    expect(htmlToText(`Claim${footnoteHtml('Smith')}.`)).toBe('Claim (Smith).');
  });
});
