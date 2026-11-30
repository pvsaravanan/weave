import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', async () => (await import('@weave/test-utils/idbMock')).idbMock);

const { useStore } = await import('../src/store');

describe('doc properties', () => {
  let wid: string;
  beforeEach(() => {
    useStore.setState({
      workspaces: {},
      docs: {},
      tags: {},
      collections: {},
      settings: { theme: 'system', fullWidth: false, sidebarOpen: true },
    });
    wid = useStore.getState().createWorkspace('W');
  });

  it('adds, renames and deletes workspace properties, removing their values from every doc', () => {
    const s = useStore.getState();
    const pid = s.addDocProp(wid, '  Status ', 'text');
    expect(useStore.getState().workspaces[wid].docProps).toEqual([{ id: pid, name: 'Status', type: 'text' }]);
    s.updateDocProp(wid, pid, { name: 'Stage' });
    s.updateDocProp(wid, pid, { name: '   ' }); // a blank name is ignored
    expect(useStore.getState().workspaces[wid].docProps![0].name).toBe('Stage');

    const a = s.createDoc({ title: 'A' });
    const b = s.createDoc({ title: 'B' });
    s.updateDoc(a, (d) => void (d.props = { [pid]: 'Draft' }));
    s.updateDoc(b, (d) => void (d.props = { [pid]: 'Done' }));
    s.setPropVisibility(wid, pid, 'hide-empty');
    expect(useStore.getState().workspaces[wid].propVisibility).toEqual({
      [pid]: 'hide-empty',
    });

    s.deleteDocProp(wid, pid);
    const st = useStore.getState();
    expect(st.workspaces[wid].docProps).toEqual([]);
    expect(st.workspaces[wid].propVisibility).toEqual({});
    expect(st.docs[a].props).toEqual({});
    expect(st.docs[b].props).toEqual({});
  });

  it('records who created a doc from the name in Settings', () => {
    const s = useStore.getState();
    const before = s.createDoc();
    expect(useStore.getState().docs[before].createdBy).toBeUndefined();
    s.setSettings({ userName: ' Ada ' });
    const after = s.createDoc();
    expect(useStore.getState().docs[after].createdBy).toBe('Ada');
  });

  it('makes a new doc from a template: same title and content, not a template itself', () => {
    const s = useStore.getState();
    const t = s.createDoc({ title: 'Weekly review' });
    s.updateDoc(t, (d) => void ((d.template = true), (d.favorite = true)));
    const copy = s.duplicateDoc(t, { fromTemplate: true })!;
    const d = useStore.getState().docs[copy];
    expect(d).toMatchObject({
      title: 'Weekly review',
      template: undefined,
      favorite: false,
      trashed: false,
    });
    // a plain duplicate of a template is still a template
    const dup = s.duplicateDoc(t)!;
    expect(useStore.getState().docs[dup]).toMatchObject({
      title: 'Weekly review (copy)',
      template: true,
    });
  });
});
