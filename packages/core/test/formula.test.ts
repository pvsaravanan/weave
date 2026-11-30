import { describe, expect, it } from 'vitest';
import { evaluate, checkFormula, FormulaError } from '../src/formula';

const props: Record<string, unknown> = { Points: 8, Name: 'Ship it', Done: true, Due: '2026-12-24', Tags: ['a', 'b'], Empty: null };
const run = (src: string) => evaluate(src, (n) => {
  if (!(n in props)) throw new FormulaError(`No column ${n}`);
  return props[n] as never;
});

describe('formula', () => {
  it('does arithmetic with precedence', () => {
    expect(run('1 + 2 * 3')).toBe(7);
    expect(run('(1 + 2) * 3')).toBe(9);
    expect(run('-prop("Points") + 10 % 4')).toBe(-6);
    expect(run('5)'.slice(0, 1))).toBe(5);
    expect(run('.5 * 4')).toBe(2);
  });
  it('reads properties and concatenates text', () => {
    expect(run('prop("Points") * 2')).toBe(16);
    expect(run('prop("Name") + "!"')).toBe('Ship it!');
    expect(run('concat(prop("Name"), " · ", prop("Points"))')).toBe('Ship it · 8');
  });
  it('supports comparisons, logic and if', () => {
    expect(run('if(prop("Points") > 5, "big", "small")')).toBe('big');
    expect(run('prop("Done") and not empty(prop("Name"))')).toBe(true);
    expect(run('prop("Points") == 8 or false')).toBe(true);
    expect(run('"8" == 8')).toBe(true);
    expect(run('if(empty(prop("Empty")), "none")')).toBe('none');
  });
  it('has text, list, math and date functions', () => {
    expect(run('upper(prop("Name"))')).toBe('SHIP IT');
    expect(run('length(prop("Tags"))')).toBe(2);
    expect(run('contains(prop("Tags"), "b")')).toBe(true);
    expect(run('round(10 / 3, 2)')).toBe(3.33);
    expect(run('max(3, prop("Points"), 1)')).toBe(8);
    expect(run('sum(1, 2, 3)')).toBe(6);
    expect(run('dateBetween(prop("Due"), "2026-12-01", "days")')).toBe(23);
    expect(run('dateAdd(prop("Due"), 1, "weeks")')).toBe('2026-12-31');
    expect(run('year(prop("Due"))')).toBe(2026);
  });
  it('reports errors instead of throwing raw exceptions', () => {
    expect(() => run('1 / 0')).toThrow('Division by zero');
    expect(() => run('prop("Nope")')).toThrow('No column Nope');
    expect(() => checkFormula('1 +')).toThrow(FormulaError);
    expect(() => checkFormula('foo')).toThrow(/prop\("foo"\)/);
    expect(() => checkFormula('"open')).toThrow('Unclosed string');
    expect(() => run('nope(1)')).toThrow('Unknown function');
  });
  it('cannot reach JavaScript globals', () => {
    expect(() => run('constructor("return 1")()')).toThrow(FormulaError);
    expect(() => checkFormula('this.x')).toThrow(FormulaError);
  });
});
