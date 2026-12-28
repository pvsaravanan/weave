import { expect, test } from 'vitest';

const sources = import.meta.glob<string>(
  ['../../../{apps,packages}/*/src/**/*.{css,ts,tsx}', '!../../../packages/ui/src/tokens.css'],
  { query: '?raw', import: 'default', eager: true },
);

const COLOR_FUNCTION = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|light-dark)\(/i;
const HEX = '#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})';
const CSS_HEX = new RegExp(`${HEX}\\b`, 'i');
// In TypeScript only a quoted value is a colour: "#123" in a comment is an issue number.
const QUOTED_HEX = new RegExp(`['"\`]${HEX}['"\`]`, 'i');

test('colours are written only in the tokens file', () => {
  const files = Object.entries(sources);
  expect(files.length).toBeGreaterThan(5);

  const offenders = files.flatMap(([file, source]) => {
    const hex = file.endsWith('.css') ? CSS_HEX : QUOTED_HEX;
    return source
      .split('\n')
      .map((line, index) => ({ line, where: `${file}:${index + 1}` }))
      .filter(({ line }) => COLOR_FUNCTION.test(line) || hex.test(line))
      .map(({ line, where }) => `${where} ${line.trim()}`);
  });

  expect(offenders).toEqual([]);
});
