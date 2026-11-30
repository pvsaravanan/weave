import { describe, expect, it } from 'vitest';
import { boundsOf, contains, intersects, rectEdgePoint, simplify } from '../src/geometry';
import { timeBucket, addDays } from '../src/date';

describe('geometry', () => {
  it('computes bounds', () => {
    expect(boundsOf([{ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: -5, w: 5, h: 5 }])).toEqual({ x: 0, y: -5, w: 25, h: 15 });
    expect(boundsOf([])).toBeNull();
  });
  it('intersects and contains', () => {
    const a = { x: 0, y: 0, w: 10, h: 10 };
    expect(intersects(a, { x: 5, y: 5, w: 10, h: 10 })).toBe(true);
    expect(intersects(a, { x: 11, y: 0, w: 1, h: 1 })).toBe(false);
    expect(contains(a, { x: 1, y: 1, w: 2, h: 2 })).toBe(true);
  });
  it('finds the rect edge towards a point', () => {
    expect(rectEdgePoint({ x: 0, y: 0, w: 100, h: 50 }, 500, 25)).toEqual([100, 25]);
    expect(rectEdgePoint({ x: 0, y: 0, w: 100, h: 50 }, 50, -500)).toEqual([50, 0]);
  });
  it('simplifies dense strokes but keeps endpoints', () => {
    const pts: [number, number][] = Array.from({ length: 50 }, (_, i) => [i * 0.2, 0]);
    const s = simplify(pts, 1.5);
    expect(s.length).toBeLessThan(pts.length);
    expect(s[0]).toEqual(pts[0]);
    expect(s[s.length - 1]).toEqual(pts[pts.length - 1]);
  });
});

describe('dates', () => {
  it('buckets timestamps', () => {
    const now = new Date(2026, 10, 28, 12).getTime();
    expect(timeBucket(now - 1000, now)).toBe('Today');
    expect(timeBucket(now - 86400000, now)).toBe('Yesterday');
    expect(timeBucket(now - 3 * 86400000, now)).toBe('Last 7 days');
    expect(timeBucket(now - 100 * 86400000, now)).toBe('Older');
  });
  it('adds days across months', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
  });
});
