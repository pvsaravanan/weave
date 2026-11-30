import { describe, expect, it } from 'vitest';
import {
  alignRects,
  angleTo,
  arrangeGrid,
  distributeRects,
  elbowRoute,
  polylineMidpoint,
  roughOutline,
  rotatedBounds,
  snapMove,
  snapResize,
} from '../src/canvas';

const r = (x: number, y: number, w = 100, h = 50) => ({ x, y, w, h });

describe('snapping', () => {
  it('snaps an edge or centre to the nearest line within the threshold, with a guide', () => {
    const s = snapMove(r(103, 200), [r(100, 0)], 6);
    expect(s.dx).toBe(-3);
    expect(s.dy).toBe(0);
    expect(s.guides.some((g) => g.axis === 'x' && g.pos === 100)).toBe(true);
    // centres line up too
    expect(snapMove(r(50 - 3, 300, 100), [r(0, 0, 100)], 6).dx).toBe(3);
    // nothing near: no shift, no guides
    expect(snapMove(r(500, 500), [r(0, 0)], 6)).toEqual({ dx: 0, dy: 0, guides: [], gaps: [] });
  });

  it('snaps only the edges being resized', () => {
    const { rect, guides } = snapResize(r(0, 100, 197, 50), 'e', [r(100, 0, 100, 40)], 6);
    expect(rect.w).toBe(200);
    expect(guides.every((g) => g.axis === 'x')).toBe(true);
    const nw = snapResize(r(4, 3, 100, 100), 'nw', [r(0, 0, 10, 10)], 6).rect;
    expect(nw).toEqual({ x: 5, y: 5, w: 99, h: 98 }); // the other box's centre (5) is nearest
  });
});

describe('align, distribute, tidy up', () => {
  const rs = [r(0, 0, 100, 50), r(200, 30, 50, 100), r(80, 300, 40, 20)];
  it('aligns to the combined bounds', () => {
    expect(alignRects(rs, 'left').map((p) => p[0])).toEqual([0, 0, 0]);
    expect(alignRects(rs, 'right').map((p) => p[0])).toEqual([150, 200, 210]);
    expect(alignRects(rs, 'center').map((p) => p[0])).toEqual([75, 100, 105]);
    expect(alignRects(rs, 'bottom').map((p) => p[1])).toEqual([270, 220, 300]);
    expect(alignRects(rs, 'middle').map((p) => p[1])).toEqual([135, 110, 150]);
  });

  it('spaces evenly, keeping the outermost in place', () => {
    const out = distributeRects([r(0, 0, 10), r(15, 0, 10), r(100, 0, 10)], 'x');
    expect(out.map((p) => p[0])).toEqual([0, 50, 100]);
    expect(distributeRects([r(0, 0), r(5, 5)], 'x')).toEqual([
      [0, 0],
      [5, 5],
    ]);
  });

  it('tidies into rows with even gaps', () => {
    const out = arrangeGrid([r(500, 0, 10, 10), r(0, 0, 10, 10), r(30, 400, 10, 10), r(300, 410, 10, 10)], 20);
    // 2 columns; the top row keeps left-to-right order
    expect(out).toEqual([
      [30, 0],
      [0, 0],
      [0, 30],
      [30, 30],
    ]);
  });
});

describe('rotation', () => {
  it('measures the box around a turned shape, and angles from the centre', () => {
    const b = rotatedBounds(r(0, 0, 100, 100), 45);
    expect(b.w).toBeCloseTo(141.42, 1);
    expect(b.x).toBeCloseTo(-20.71, 1);
    expect(angleTo(0, 0, 0, -10)).toBe(0); // straight up
    expect(angleTo(0, 0, 10, 0)).toBe(90);
    expect(angleTo(0, 0, 10, -9, true)).toBe(45);
  });
});

describe('connectors', () => {
  it('routes at right angles between facing sides', () => {
    const pts = elbowRoute({ rect: r(0, 0, 100, 100), x: 0, y: 0 }, { rect: r(300, 200, 100, 100), x: 0, y: 0 }, 0);
    expect(pts[0]).toEqual([100, 50]);
    expect(pts[pts.length - 1]).toEqual([298, 250]);
    expect(pts.length).toBe(4);
    for (let i = 1; i < pts.length; i++) expect(pts[i][0] === pts[i - 1][0] || pts[i][1] === pts[i - 1][1]).toBe(true);
    expect(
      polylineMidpoint([
        [0, 0],
        [10, 0],
        [10, 10],
      ]),
    ).toEqual([10, 0]);
  });
});

describe('hand-drawn outlines', () => {
  it('wobbles the same way every time for the same element', () => {
    const pts: [number, number][] = [
      [0, 0],
      [100, 0],
      [100, 50],
    ];
    expect(roughOutline(pts, 'a')).toBe(roughOutline(pts, 'a'));
    expect(roughOutline(pts, 'a')).not.toBe(roughOutline(pts, 'b'));
  });
});

describe('even spacing', () => {
  it('centres a box between its two neighbours, and marks the equal gaps', () => {
    // neighbours at 0–100 and 400–500; a 100-wide box near the middle settles at 200 (gaps of 100)
    const s = snapMove(r(196, 0), [r(0, 0), r(400, 0)], 6);
    expect(s.dx).toBe(4);
    expect(s.gaps).toEqual([
      { axis: 'x', from: 100, to: 200, at: 25 },
      { axis: 'x', from: 300, to: 400, at: 25 },
    ]);
  });

  it('continues a row with the same gap', () => {
    // 0–100, gap 50, 150–250: the next box goes at 300
    const s = snapMove(r(304, 10), [r(0, 0), r(150, 0)], 6);
    expect(s.dx).toBe(-4);
    expect(s.gaps.length).toBe(2);
    // the same downwards
    expect(snapMove(r(10, 203, 100, 50), [r(0, 0, 100, 50), r(0, 100, 100, 50)], 6).dy).toBe(-3);
  });

  it('ignores boxes in other rows', () => {
    expect(snapMove(r(196, 500), [r(0, 0), r(400, 0)], 6).gaps).toEqual([]);
  });
});
