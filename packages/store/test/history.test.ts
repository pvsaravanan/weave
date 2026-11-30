import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

const { useStore, transaction, setActiveDoc, consumeUndoNotice, historyBoundary } = await import('../src/store');

const s = () => useStore.getState();
const title = (id: string) => s().docs[id].title;
const setTitle = (id: string, t: string) => s().updateDoc(id, (d) => void (d.title = t));

describe('cross-doc history', () => {
  let a: string;
  let b: string;
  beforeEach(() => {
    vi.useRealTimers();
    useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
    s().createWorkspace('W');
    a = s().createDoc({ title: 'A0' });
    b = s().createDoc({ title: 'B0' });
    setActiveDoc(null);
    consumeUndoNotice();
  });

  it('undoes a transaction in every doc it touched, from either doc', () => {
    transaction(() => {
      setTitle(a, 'A1');
      setTitle(b, 'B1');
    });
    expect(s().undo(b)).toBe(true);
    expect([title(a), title(b)]).toEqual(['A0', 'B0']);
    expect(s().redo(a)).toBe(true);
    expect([title(a), title(b)]).toEqual(['A1', 'B1']);
  });

  it('records edits to another doc against the doc being viewed', () => {
    setActiveDoc(a);
    setTitle(b, 'B1'); // e.g. editing a mirrored relation stored in doc B while viewing A
    expect(s().undo(a)).toBe(true);
    expect([title(a), title(b)]).toEqual(['A0', 'B0']);
    expect(s().redo(a)).toBe(true);
    expect(title(b)).toBe('B1');
    setActiveDoc(null);
  });

  it('leaves a doc alone if it was edited after the transaction, and says so', () => {
    transaction(() => {
      setTitle(a, 'A1');
      setTitle(b, 'B1');
    });
    historyBoundary(b);
    setTitle(b, 'B2'); // later, unrelated edit in B
    expect(s().undo(a)).toBe(true);
    expect([title(a), title(b)]).toEqual(['A0', 'B2']);
    expect(consumeUndoNotice()).toMatch(/skipped “B0”|skipped “B2”/);
    expect(consumeUndoNotice()).toBeNull();
  });

  it('merges keystroke transactions with the same key into one step', () => {
    // restore real timers inside the test: a faked clock left running stalls the runner's hooks
    vi.useFakeTimers();
    try {
      const t0 = Date.now();
      for (let i = 1; i <= 4; i++) {
        vi.setSystemTime(t0 + i * 100);
        transaction(
          () => {
            setTitle(a, `A${i}`);
            setTitle(b, `B${i}`);
          },
          { mergeKey: 'title' },
        );
      }
    } finally {
      vi.useRealTimers();
    }
    s().undo(a);
    expect([title(a), title(b)]).toEqual(['A0', 'B0']);
    expect(s().undo(a)).toBe(false);
  });

  it('keeps plain edits separate from a preceding transaction', () => {
    transaction(() => setTitle(b, 'B1'), { origin: a });
    setTitle(a, 'A1'); // immediately after: must not merge into the transaction's marker
    s().undo(a);
    expect([title(a), title(b)]).toEqual(['A0', 'B1']);
    s().undo(a);
    expect([title(a), title(b)]).toEqual(['A0', 'B0']);
  });

  it('still merges ordinary typing within a doc', () => {
    setTitle(a, 'A1');
    setTitle(a, 'A12');
    s().undo(a);
    expect(title(a)).toBe('A0');
  });
});
