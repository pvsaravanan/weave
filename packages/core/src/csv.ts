/** RFC 4180 CSV parsing / writing. The delimiter (comma, tab or semicolon) is auto-detected. */

export function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const count = (d: string) => firstLine.split(d).length - 1;
  const candidates = ['\t', ';', ','].map((d) => [d, count(d)] as const).sort((a, b) => b[1] - a[1]);
  return candidates[0][1] > 0 ? candidates[0][0] : ',';
}

export function parseCsv(text: string, delimiter = detectDelimiter(text)): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = 0;
  const src = text.replace(/^﻿/, '');
  while (i < src.length) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i++;
        continue;
      }
      field += c;
      i++;
      continue;
    }
    if (c === '"' && field === '') {
      quoted = true;
      i++;
    } else if (c === delimiter) {
      row.push(field);
      field = '';
      i++;
    } else if (c === '\n' || c === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += c === '\r' && src[i + 1] === '\n' ? 2 : 1;
    } else {
      field += c;
      i++;
    }
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  // drop fully blank lines and pad ragged rows to the widest
  const kept = rows.filter((r) => r.some((c) => c.trim() !== ''));
  const width = Math.max(0, ...kept.map((r) => r.length));
  return kept.map((r) => [...r, ...Array(width - r.length).fill('')]);
}

/**
 * Text a spreadsheet app would run as a formula when the CSV is opened (=, +, @, tab, CR, or a "-"
 * that doesn't start a number). Plain numbers like "-5" are left alone.
 */
const FORMULA_START = /^([=+@\t\r]|-(?!\d+([.,]\d+)?$))/;

export function toCsv(rows: string[][]): string {
  const cell = (raw: string) => {
    // a leading apostrophe makes Excel / Sheets / Numbers show the text instead of evaluating it
    const s = FORMULA_START.test(raw) ? `'${raw}` : raw;
    return /[",\n\r]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** First GitHub-style table found in a Markdown document, as a grid of plain-text cells. */
export function markdownTableGrid(md: string): string[][] | null {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i + 1 < lines.length; i++) {
    const head = lines[i].trim();
    if (!head.startsWith('|') || !/^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(lines[i + 1].trim())) continue;
    const split = (r: string) =>
      r
        .trim()
        .replace(/^\|/, '')
        .replace(/(?<!\\)\|$/, '')
        .split(/(?<!\\)\|/)
        .map((c) => c.trim().replace(/\\\|/g, '|').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`(.+?)`/g, '$1'));
    const grid = [split(head)];
    for (let j = i + 2; j < lines.length && lines[j].trim().startsWith('|'); j++) grid.push(split(lines[j]));
    const width = Math.max(...grid.map((r) => r.length));
    return grid.map((r) => [...r, ...Array(width - r.length).fill('')]);
  }
  return null;
}
