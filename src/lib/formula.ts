/**
 * A tiny, sandboxed formula language for database columns. Expressions are tokenized, parsed
 * into an AST and interpreted — nothing is ever passed to eval / Function.
 *
 *   prop("Points") * 2
 *   if(prop("Done"), "✓ shipped", concat("due ", prop("Due")))
 *   dateBetween(prop("Due"), today(), "days")
 */

export type FValue = number | string | boolean | null | FValue[];

export class FormulaError extends Error {}

type Node =
  | { k: 'num'; v: number }
  | { k: 'str'; v: string }
  | { k: 'bool'; v: boolean }
  | { k: 'call'; name: string; args: Node[] }
  | { k: 'un'; op: string; a: Node }
  | { k: 'bin'; op: string; a: Node; b: Node };

interface Tok {
  t: 'num' | 'str' | 'id' | 'op' | 'eof';
  v: string;
  pos: number;
}

const OPS = ['==', '!=', '>=', '<=', '&&', '||', '+', '-', '*', '/', '%', '>', '<', '!', '(', ')', ',', '='];

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      const m = /^\d*\.?\d+(?:e[+-]?\d+)?/i.exec(src.slice(i))!;
      out.push({ t: 'num', v: m[0], pos: i });
      i += m[0].length;
      continue;
    }
    if (c === '"' || c === "'" || c === '“' || c === '”') {
      const close = c === '“' ? '”' : c;
      let j = i + 1;
      let s = '';
      while (j < src.length && src[j] !== close && !(close === '”' && src[j] === '"')) {
        if (src[j] === '\\' && j + 1 < src.length) {
          s += src[j + 1];
          j += 2;
        } else s += src[j++];
      }
      if (j >= src.length) throw new FormulaError('Unclosed string');
      out.push({ t: 'str', v: s, pos: i });
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))!;
      out.push({ t: 'id', v: m[0], pos: i });
      i += m[0].length;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) throw new FormulaError(`Unexpected “${c}”`);
    out.push({ t: 'op', v: op, pos: i });
    i += op.length;
  }
  out.push({ t: 'eof', v: '', pos: src.length });
  return out;
}

function parse(src: string): Node {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (...v: string[]) => peek().t === 'op' && v.includes(peek().v);
  const isWord = (...v: string[]) => peek().t === 'id' && v.includes(peek().v.toLowerCase());
  const expect = (v: string) => {
    if (!isOp(v)) throw new FormulaError(`Expected “${v}”`);
    p++;
  };

  const or = (): Node => {
    let a = and();
    while (isOp('||') || isWord('or')) {
      p++;
      a = { k: 'bin', op: '||', a, b: and() };
    }
    return a;
  };
  const and = (): Node => {
    let a = eq();
    while (isOp('&&') || isWord('and')) {
      p++;
      a = { k: 'bin', op: '&&', a, b: eq() };
    }
    return a;
  };
  const eq = (): Node => {
    let a = cmp();
    while (isOp('==', '!=', '=')) {
      const op = toks[p++].v === '!=' ? '!=' : '==';
      a = { k: 'bin', op, a, b: cmp() };
    }
    return a;
  };
  const cmp = (): Node => {
    let a = add();
    while (isOp('>', '<', '>=', '<=')) {
      const op = toks[p++].v;
      a = { k: 'bin', op, a, b: add() };
    }
    return a;
  };
  const add = (): Node => {
    let a = mul();
    while (isOp('+', '-')) {
      const op = toks[p++].v;
      a = { k: 'bin', op, a, b: mul() };
    }
    return a;
  };
  const mul = (): Node => {
    let a = unary();
    while (isOp('*', '/', '%')) {
      const op = toks[p++].v;
      a = { k: 'bin', op, a, b: unary() };
    }
    return a;
  };
  const unary = (): Node => {
    if (isOp('-', '!') || isWord('not')) {
      const op = toks[p++].v === '-' ? '-' : '!';
      return { k: 'un', op, a: unary() };
    }
    return primary();
  };
  const primary = (): Node => {
    const t = peek();
    if (t.t === 'num') {
      p++;
      return { k: 'num', v: parseFloat(t.v) };
    }
    if (t.t === 'str') {
      p++;
      return { k: 'str', v: t.v };
    }
    if (t.t === 'id') {
      p++;
      const low = t.v.toLowerCase();
      if (low === 'true' || low === 'false') return { k: 'bool', v: low === 'true' };
      if (!isOp('(')) throw new FormulaError(`Unknown name “${t.v}” — use prop("${t.v}") for a column`);
      p++;
      const args: Node[] = [];
      if (!isOp(')')) {
        args.push(or());
        while (isOp(',')) {
          p++;
          args.push(or());
        }
      }
      expect(')');
      return { k: 'call', name: low, args };
    }
    if (isOp('(')) {
      p++;
      const e = or();
      expect(')');
      return e;
    }
    throw new FormulaError(t.t === 'eof' ? 'Formula ended unexpectedly' : `Unexpected “${t.v}”`);
  };

  const ast = or();
  if (peek().t !== 'eof') throw new FormulaError(`Unexpected “${peek().v}”`);
  return ast;
}

const cache = new Map<string, Node>();
function compile(src: string): Node {
  let n = cache.get(src);
  if (!n) {
    n = parse(src);
    if (cache.size > 500) cache.clear();
    cache.set(src, n);
  }
  return n;
}

/** Throws FormulaError if the expression does not parse. */
export function checkFormula(src: string): void {
  compile(src);
}

/* ---------- runtime helpers ---------- */

export function toText(v: FValue): string {
  if (v === null) return '';
  if (Array.isArray(v)) return v.map(toText).filter(Boolean).join(', ');
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 1e10) / 1e10) : '';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return v;
}

function toNum(v: FValue): number | null {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function truthy(v: FValue): boolean {
  if (Array.isArray(v)) return v.length > 0;
  return !!v;
}

function isEmpty(v: FValue): boolean {
  return v === null || v === '' || (Array.isArray(v) && v.length === 0);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}/;
function toDate(v: FValue): Date | null {
  if (typeof v !== 'string' || !DATE_RE.test(v)) return null;
  const [y, m, d] = v.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}
function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function needNum(v: FValue, fn: string): number {
  const n = toNum(v);
  if (n === null) throw new FormulaError(`${fn}: expected a number`);
  return n;
}
function needDate(v: FValue, fn: string): Date {
  const d = toDate(v);
  if (!d) throw new FormulaError(`${fn}: expected a date (yyyy-mm-dd)`);
  return d;
}
const flat = (args: FValue[]): FValue[] => args.flatMap((a) => (Array.isArray(a) ? flat(a) : [a]));

const UNIT_MS: Record<string, number> = { days: 864e5, day: 864e5, weeks: 6048e5, week: 6048e5 };

export const FUNCTIONS: Record<string, { sig: string; fn: (a: FValue[]) => FValue }> = {
  concat: { sig: 'concat(a, b, …)', fn: (a) => a.map(toText).join('') },
  join: { sig: 'join(separator, a, b, …)', fn: ([sep, ...rest]) => flat(rest).map(toText).filter(Boolean).join(toText(sep)) },
  length: { sig: 'length(text or list)', fn: ([v]) => (Array.isArray(v) ? v.length : toText(v ?? null).length) },
  lower: { sig: 'lower(text)', fn: ([v]) => toText(v ?? null).toLowerCase() },
  upper: { sig: 'upper(text)', fn: ([v]) => toText(v ?? null).toUpperCase() },
  trim: { sig: 'trim(text)', fn: ([v]) => toText(v ?? null).trim() },
  contains: {
    sig: 'contains(text or list, value)',
    fn: ([h, n]) =>
      Array.isArray(h) ? h.some((x) => toText(x).toLowerCase() === toText(n ?? null).toLowerCase()) : toText(h ?? null).toLowerCase().includes(toText(n ?? null).toLowerCase()),
  },
  replace: { sig: 'replace(text, find, with)', fn: ([s, a, b]) => toText(s ?? null).split(toText(a ?? null)).join(toText(b ?? null)) },
  round: {
    sig: 'round(n, digits?)',
    fn: ([n, d]) => {
      const f = 10 ** (d === undefined ? 0 : needNum(d, 'round'));
      return Math.round(needNum(n ?? null, 'round') * f) / f;
    },
  },
  floor: { sig: 'floor(n)', fn: ([n]) => Math.floor(needNum(n ?? null, 'floor')) },
  ceil: { sig: 'ceil(n)', fn: ([n]) => Math.ceil(needNum(n ?? null, 'ceil')) },
  abs: { sig: 'abs(n)', fn: ([n]) => Math.abs(needNum(n ?? null, 'abs')) },
  sqrt: { sig: 'sqrt(n)', fn: ([n]) => Math.sqrt(needNum(n ?? null, 'sqrt')) },
  pow: { sig: 'pow(base, exp)', fn: ([a, b]) => needNum(a ?? null, 'pow') ** needNum(b ?? null, 'pow') },
  min: { sig: 'min(a, b, …)', fn: (a) => nums(a, Math.min) },
  max: { sig: 'max(a, b, …)', fn: (a) => nums(a, Math.max) },
  sum: { sig: 'sum(a, b, …)', fn: (a) => flat(a).reduce<number>((s, v) => s + (toNum(v) ?? 0), 0) },
  average: {
    sig: 'average(a, b, …)',
    fn: (a) => {
      const n = flat(a).map(toNum).filter((x): x is number => x !== null);
      return n.length ? n.reduce((s, v) => s + v, 0) / n.length : null;
    },
  },
  tonumber: { sig: 'toNumber(value)', fn: ([v]) => toNum(v ?? null) },
  totext: { sig: 'toText(value)', fn: ([v]) => toText(v ?? null) },
  empty: { sig: 'empty(value)', fn: ([v]) => isEmpty(v ?? null) },
  today: { sig: 'today()', fn: () => iso(new Date()) },
  now: { sig: 'now()', fn: () => new Date().toLocaleString() },
  year: { sig: 'year(date)', fn: ([d]) => needDate(d ?? null, 'year').getFullYear() },
  month: { sig: 'month(date)', fn: ([d]) => needDate(d ?? null, 'month').getMonth() + 1 },
  day: { sig: 'day(date)', fn: ([d]) => needDate(d ?? null, 'day').getDate() },
  datebetween: {
    sig: 'dateBetween(a, b, "days"|"weeks"|"months"|"years")',
    fn: ([a, b, u]) => {
      if (isEmpty(a ?? null) || isEmpty(b ?? null)) return null;
      const da = needDate(a!, 'dateBetween');
      const db = needDate(b!, 'dateBetween');
      const unit = toText(u ?? 'days').toLowerCase();
      if (unit.startsWith('month')) return (da.getFullYear() - db.getFullYear()) * 12 + da.getMonth() - db.getMonth();
      if (unit.startsWith('year')) return da.getFullYear() - db.getFullYear();
      const ms = UNIT_MS[unit];
      if (!ms) throw new FormulaError('dateBetween: unit must be days, weeks, months or years');
      return Math.round((da.getTime() - db.getTime()) / ms);
    },
  },
  dateadd: {
    sig: 'dateAdd(date, n, "days"|"weeks"|"months"|"years")',
    fn: ([d, n, u]) => {
      if (isEmpty(d ?? null)) return null;
      const date = needDate(d!, 'dateAdd');
      const k = needNum(n ?? null, 'dateAdd');
      const unit = toText(u ?? 'days').toLowerCase();
      if (unit.startsWith('month')) date.setMonth(date.getMonth() + k);
      else if (unit.startsWith('year')) date.setFullYear(date.getFullYear() + k);
      else if (unit.startsWith('week')) date.setDate(date.getDate() + 7 * k);
      else if (unit.startsWith('day')) date.setDate(date.getDate() + k);
      else throw new FormulaError('dateAdd: unit must be days, weeks, months or years');
      return iso(date);
    },
  },
};

function nums(a: FValue[], f: (...n: number[]) => number): number | null {
  const n = flat(a).map(toNum).filter((x): x is number => x !== null);
  return n.length ? f(...n) : null;
}

function equals(a: FValue, b: FValue): boolean {
  const na = toNum(a);
  const nb = toNum(b);
  if (na !== null && nb !== null) return na === nb;
  return toText(a) === toText(b);
}

function compare(a: FValue, b: FValue): number {
  const na = toNum(a);
  const nb = toNum(b);
  if (na !== null && nb !== null) return na - nb;
  return toText(a).localeCompare(toText(b));
}

/**
 * Evaluate `src`. `prop(name)` looks a column up through `getProp`, which receives the column
 * name and should return the cell value (it may evaluate other formulas — it must guard cycles).
 */
export function evaluate(src: string, getProp: (name: string) => FValue): FValue {
  if (!src.trim()) return null;
  const run = (n: Node): FValue => {
    switch (n.k) {
      case 'num':
      case 'str':
      case 'bool':
        return n.v;
      case 'un': {
        const v = run(n.a);
        return n.op === '-' ? -needNum(v, 'minus') : !truthy(v);
      }
      case 'bin': {
        if (n.op === '&&') return truthy(run(n.a)) && truthy(run(n.b));
        if (n.op === '||') return truthy(run(n.a)) || truthy(run(n.b));
        const a = run(n.a);
        const b = run(n.b);
        switch (n.op) {
          case '+':
            if (typeof a === 'number' && typeof b === 'number') return a + b;
            if (toNum(a) !== null && toNum(b) !== null && typeof a !== 'string' && typeof b !== 'string') return toNum(a)! + toNum(b)!;
            return toText(a) + toText(b);
          case '-':
            return needNum(a, 'minus') - needNum(b, 'minus');
          case '*':
            return needNum(a, 'multiply') * needNum(b, 'multiply');
          case '/': {
            const d = needNum(b, 'divide');
            if (d === 0) throw new FormulaError('Division by zero');
            return needNum(a, 'divide') / d;
          }
          case '%':
            return needNum(a, 'modulo') % needNum(b, 'modulo');
          case '==':
            return equals(a, b);
          case '!=':
            return !equals(a, b);
          case '>':
            return compare(a, b) > 0;
          case '<':
            return compare(a, b) < 0;
          case '>=':
            return compare(a, b) >= 0;
          case '<=':
            return compare(a, b) <= 0;
        }
        throw new FormulaError(`Unknown operator ${n.op}`);
      }
      case 'call': {
        if (n.name === 'prop') {
          if (n.args.length !== 1) throw new FormulaError('prop() takes one column name');
          return getProp(toText(run(n.args[0])));
        }
        if (n.name === 'if') {
          if (n.args.length < 2) throw new FormulaError('if(condition, then, else)');
          return truthy(run(n.args[0])) ? run(n.args[1]) : n.args[2] ? run(n.args[2]) : null;
        }
        const f = FUNCTIONS[n.name];
        if (!f) throw new FormulaError(`Unknown function ${n.name}()`);
        const r = f.fn(n.args.map(run));
        if (typeof r === 'number' && !Number.isFinite(r)) throw new FormulaError('Result is not a finite number');
        return r;
      }
    }
  };
  return run(compile(src));
}
