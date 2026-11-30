import { describe, expect, it } from 'vitest';
import { dayDistance, friendlyTimestamp, monthSpan } from '@weave/core/date';

const now = new Date(2026, 10, 29, 12, 0); // Sun Nov 29 2026, noon
const at = (y: number, m: number, d: number, h = 9, min = 5) => new Date(y, m, d, h, min).getTime();

describe('journal date labels', () => {
  it('friendly timestamps', () => {
    expect(friendlyTimestamp(at(2026, 10, 29), now)).toMatch(/^Today at /);
    expect(friendlyTimestamp(at(2026, 10, 28), now)).toMatch(/^Yesterday at /);
    // dates follow the user's locale ("Nov 3" or "3 Nov"), so build the expectation the same way
    const short = (d: number, year: boolean) =>
      new Date(d).toLocaleDateString(undefined, year ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' });
    expect(friendlyTimestamp(at(2026, 10, 3), now).startsWith(`${short(at(2026, 10, 3), false)} at `)).toBe(true);
    expect(friendlyTimestamp(at(2025, 10, 3), now).startsWith(`${short(at(2025, 10, 3), true)} at `)).toBe(true);
    expect(friendlyTimestamp(at(2026, 10, 3), now)).not.toContain('2026'); // same year: no year shown
    // just after midnight still counts as today, not by 24-hour distance
    expect(friendlyTimestamp(at(2026, 10, 29, 0, 1), new Date(2026, 10, 29, 23, 59))).toMatch(/^Today/);
  });

  it('day distance', () => {
    expect(['2026-11-29', '2026-11-28', '2026-11-30', '2026-11-22', '2026-12-02'].map((d) => dayDistance(d, now))).toEqual([
      'Today',
      'Yesterday',
      'Tomorrow',
      '7 days ago',
      'in 3 days',
    ]);
  });

  it('month span across months and years', () => {
    expect(monthSpan('2026-11-23', '2026-11-29')).toBe('November 2026');
    expect(monthSpan('2026-11-30', '2026-12-06')).toBe('Nov – Dec 2026');
    expect(monthSpan('2026-12-28', '2027-01-03')).toBe('Dec 2026 – Jan 2027');
  });
});

describe('journal entries', async () => {
  const { docHasContent } = await import('../src/components/hooks');
  const { newBlock, newNote } = await import('@weave/store/store');
  const doc = (over: Record<string, unknown> = {}) =>
    ({ id: 'd', workspaceId: 'w', title: 'Nov 1, 2026', mode: 'page', createdAt: 0, updatedAt: 0, trashed: false, favorite: false, tags: [], journal: '2026-11-01', elements: [newNote([newBlock()])], ...over }) as never;

  it('an untouched entry (only its date title) has no content', () => {
    expect(docHasContent(doc())).toBe(false);
    expect(docHasContent(doc({ elements: [newNote([newBlock('paragraph', '   ')])] }))).toBe(false);
  });
  it('text, attachments, comments or whiteboard shapes count', () => {
    expect(docHasContent(doc({ elements: [newNote([newBlock('paragraph', 'hi')])] }))).toBe(true);
    expect(docHasContent(doc({ attachments: [{ id: 'f', name: 'a.png', type: 'image/png', size: 1, addedAt: 0 }] }))).toBe(true);
    expect(docHasContent(doc({ comments: [{ id: 'c', text: 'x', author: 'You', createdAt: 0 }] }))).toBe(true);
    expect(docHasContent(doc({ elements: [newNote([newBlock()]), { id: 's', type: 'shape' }] }))).toBe(true);
  });
});
