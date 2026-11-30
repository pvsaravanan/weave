import { describe, expect, it } from 'vitest';
import { blocksToMd, htmlToBlocks, mdToBlocks } from '../src/markdown';
import { headingLevel, headingType } from '@weave/model/headings';

describe('headings H1–H6', () => {
  it('maps levels and types both ways, clamping out-of-range levels', () => {
    expect([1, 2, 3, 4, 5, 6].map(headingType)).toEqual(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
    expect(headingType(9)).toBe('h6');
    expect(headingType(0)).toBe('h1');
    expect(headingLevel('h5')).toBe(5);
    expect(headingLevel('paragraph')).toBe(0);
  });

  it('round-trips every level through Markdown', () => {
    const md = '# Title\n\n## Two\n\n### Three\n\n#### Four\n\n##### Five\n\n###### Six\n';
    const { title, blocks } = mdToBlocks(md);
    expect(title).toBe('Title');
    expect(blocks.map((b) => b.type)).toEqual(['h2', 'h3', 'h4', 'h5', 'h6']);
    expect(blocksToMd(blocks)).toBe('## Two\n\n### Three\n\n#### Four\n\n##### Five\n\n###### Six\n');
  });

  it('keeps H4–H6 when pasting HTML', () => {
    const blocks = htmlToBlocks('<h4>Four</h4><h5>Five</h5><h6>Six</h6>')!;
    expect(blocks.map((b) => [b.type, b.text])).toEqual([['h4', 'Four'], ['h5', 'Five'], ['h6', 'Six']]);
  });
});
