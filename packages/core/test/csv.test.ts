import { describe, expect, it } from 'vitest';
import { parseCsv, toCsv, detectDelimiter, markdownTableGrid } from '../src/csv';

describe('csv', () => {
  it('parses quotes, escaped quotes and newlines in fields', () => {
    const grid = parseCsv('name,notes\r\n"Smith, J","said ""hi""\nthen left"\nAda,\n\n');
    expect(grid).toEqual([
      ['name', 'notes'],
      ['Smith, J', 'said "hi"\nthen left'],
      ['Ada', ''],
    ]);
  });
  it('detects tab and semicolon delimiters and strips a BOM', () => {
    expect(detectDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t');
    expect(parseCsv('﻿a;b\n1;2')).toEqual([['a', 'b'], ['1', '2']]);
  });
  it('pads ragged rows', () => {
    expect(parseCsv('a,b,c\n1')).toEqual([['a', 'b', 'c'], ['1', '', '']]);
  });
  it('round-trips through toCsv', () => {
    const grid = [['a', 'b, c'], ['line\nbreak', 'quote "x"']];
    expect(parseCsv(toCsv(grid))).toEqual(grid);
  });
  it('finds the first markdown table', () => {
    const md = '# Doc\n\ntext\n\n| Name | Qty |\n| --- | ---: |\n| **Apple** | 3 |\n| Pear \\| x | 5 |\n\nafter';
    expect(markdownTableGrid(md)).toEqual([['Name', 'Qty'], ['Apple', '3'], ['Pear | x', '5']]);
    expect(markdownTableGrid('no tables')).toBeNull();
  });
});
