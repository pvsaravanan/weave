import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

const { useStore, exportWorkspace, historyBoundary } = await import('../src/store');

describe('doc icons', () => {
  let wid: string;
  beforeEach(() => {
    useStore.setState({ workspaces: {}, docs: {}, tags: {}, collections: {} });
    wid = useStore.getState().createWorkspace('W');
  });

  it('is undoable like any other edit', () => {
    const s = useStore.getState();
    const id = s.createDoc({ title: 'Plan' });
    historyBoundary(id);
    s.updateDoc(id, (d) => void (d.icon = { type: 'emoji', unicode: '🚀' }));
    expect(useStore.getState().docs[id].icon).toEqual({ type: 'emoji', unicode: '🚀' });
    useStore.getState().undo(id);
    expect(useStore.getState().docs[id].icon).toBeUndefined();
  });

  it('is kept by duplication and by workspace export / import', () => {
    const s = useStore.getState();
    const id = s.createDoc({ title: 'Plan' });
    s.updateDoc(id, (d) => void (d.icon = { type: 'icon', name: 'Brain', color: 'purple' }));
    const copy = useStore.getState().duplicateDoc(id)!;
    expect(useStore.getState().docs[copy].icon).toEqual({ type: 'icon', name: 'Brain', color: 'purple' });

    const data = JSON.parse(JSON.stringify(exportWorkspace(wid)));
    const w2 = useStore.getState().importWorkspace(data);
    const imported = Object.values(useStore.getState().docs).filter((d) => d.workspaceId === w2);
    expect(imported.map((d) => d.icon)).toEqual([{ type: 'icon', name: 'Brain', color: 'purple' }, { type: 'icon', name: 'Brain', color: 'purple' }]);
  });
});
