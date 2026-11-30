import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Download, Upload, Trash2, Sparkles, X } from 'lucide-react';
import { useStore, exportWorkspace, exportWorkspaceFiles, clearHistory, type WorkspaceExport } from '@weave/store/store';
import { importFiles } from '@weave/store/files';
import { Avatar, Modal, Confirm, download, pickFile, safeFilename, toast } from './ui';
import { createFeatureTour } from '../onboarding/featureTour';

export function SettingsDialog({ onClose, initialTab = 'appearance' }: { onClose: () => void; initialTab?: 'appearance' | 'workspace' | 'shortcuts' }) {
  const navigate = useNavigate();
  const settings = useStore((s) => s.settings);
  const wid = useStore((s) => s.currentWorkspaceId);
  const ws = useStore((s) => (wid ? s.workspaces[wid] : null));
  const wsCount = useStore((s) => Object.keys(s.workspaces).length);
  const [tab, setTab] = useState<'appearance' | 'workspace' | 'shortcuts'>(initialTab);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [withHistory, setWithHistory] = useState(false);
  const [withFiles, setWithFiles] = useState(true);
  const set = useStore.getState().setSettings;

  return (
    <Modal title="Settings" onClose={onClose} width={640}>
      <div className="settings">
        <div className="settings-tabs">
          {(['appearance', 'workspace', 'shortcuts'] as const).map((t) => (
            <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
              {t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
        <div className="settings-body">
          {tab === 'appearance' && (
            <>
              <div className="setting">
                <div>
                  <div className="setting-name">Theme</div>
                  <div className="setting-desc">Follow the system or pick one.</div>
                </div>
                <div className="segmented">
                  {(['system', 'light', 'dark'] as const).map((t) => (
                    <button key={t} className={settings.theme === t ? 'active' : ''} onClick={() => set({ theme: t })}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div className="setting">
                <div>
                  <div className="setting-name">Your name</div>
                  <div className="setting-desc">Shown on comments you write.</div>
                </div>
                <input
                  className="input"
                  style={{ maxWidth: 220 }}
                  placeholder="You"
                  value={settings.userName ?? ''}
                  onChange={(e) => set({ userName: e.target.value })}
                  aria-label="Your name"
                />
              </div>
              <div className="setting">
                <div>
                  <div className="setting-name">Full width by default</div>
                  <div className="setting-desc">Use the whole window width for pages.</div>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={settings.fullWidth} onChange={(e) => set({ fullWidth: e.target.checked })} />
                  <span />
                </label>
              </div>
              <div className="setting">
                <div>
                  <div className="setting-name">Code line numbers</div>
                  <div className="setting-desc">Number the lines of code blocks.</div>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={settings.codeLineNumbers !== false}
                    onChange={(e) => set({ codeLineNumbers: e.target.checked })}
                    aria-label="Code line numbers"
                  />
                  <span />
                </label>
              </div>
            </>
          )}
          {tab === 'workspace' && ws && (
            <>
              <div className="setting">
                <div>
                  <div className="setting-name">Workspace name</div>
                </div>
                <input className="input" style={{ maxWidth: 240 }} value={ws.name} onChange={(e) => useStore.getState().renameWorkspace(ws.id, e.target.value)} />
              </div>
              <div className="setting">
                <div style={{ flex: 1 }}>
                  <div className="setting-name">People</div>
                  <div className="setting-desc">Shared by every database in this workspace (Person columns, assignees).</div>
                  <div className="people-list">
                    {(ws.people ?? []).map((p) => (
                      <span key={p.id} className="person-chip">
                        <Avatar name={p.name} color={p.color} size={22} /> {p.name}
                        <button className="icon-btn sm" title={`Remove ${p.name}`} onClick={() => useStore.getState().removePerson(ws.id, p.id)}>
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                    {!(ws.people ?? []).length && <span className="setting-desc">Nobody yet — add people from any Person column.</span>}
                  </div>
                </div>
              </div>
              <div className="setting">
                <div>
                  <div className="setting-name">Storage</div>
                  <div className="setting-desc">Everything is saved locally in this browser (IndexedDB). Export regularly to keep a backup.</div>
                </div>
              </div>
              <div className="setting">
                <div>
                  <div className="setting-name">Feature tour</div>
                  <div className="setting-desc">Create a sample doc that shows every feature, with working databases and a whiteboard.</div>
                </div>
                <button
                  className="btn"
                  onClick={() => {
                    const id = createFeatureTour(ws.id);
                    onClose();
                    navigate(`/doc/${id}`);
                  }}
                >
                  <Sparkles size={15} /> Create
                </button>
              </div>
              <div className="setting">
                <div>
                  <div className="setting-name">Undo history</div>
                  <div className="setting-desc">Kept across reloads (the last 100 steps per doc, in this browser).</div>
                </div>
                <button
                  className="btn"
                  onClick={() => {
                    clearHistory();
                    toast('Undo history cleared');
                  }}
                >
                  Clear
                </button>
              </div>
              <div className="setting">
                <div>
                  <div className="setting-name">Export workspace</div>
                  <div className="setting-desc">Download all docs, tags and collections as a single JSON file.</div>
                  <label className="check-row">
                    <input type="checkbox" checked={withFiles} onChange={(e) => setWithFiles(e.target.checked)} />
                    Include attachments
                  </label>
                  <label className="check-row">
                    <input type="checkbox" checked={withHistory} onChange={(e) => setWithHistory(e.target.checked)} />
                    Include undo history
                  </label>
                  {withHistory && (
                    <div className="setting-desc">Lets you keep undoing after importing. The file gets larger and may contain text you have since deleted.</div>
                  )}
                </div>
                <button
                  className="btn"
                  onClick={async () => {
                    const data = exportWorkspace(ws.id, { history: withHistory });
                    if (withFiles) data.files = await exportWorkspaceFiles(ws.id);
                    download(`${safeFilename(ws.name)}.weave.json`, JSON.stringify(data), 'application/json');
                  }}
                >
                  <Download size={15} /> Export
                </button>
              </div>
              <div className="setting">
                <div>
                  <div className="setting-name">Import workspace</div>
                  <div className="setting-desc">Load a Weave workspace export as a new workspace.</div>
                </div>
                <button
                  className="btn"
                  onClick={async () => {
                    const f = await pickFile('.json,application/json');
                    if (!f) return;
                    try {
                      const data = JSON.parse(await f.text()) as WorkspaceExport;
                      if (data?.format !== 'weave-workspace' || !Array.isArray(data.docs)) throw new Error('Not a Weave workspace export');
                      // attachment bytes first: if storing them fails (storage full, a damaged file),
                      // no half-imported workspace is left behind, and trying again won't duplicate it.
                      // Bytes stored before a failure aren't referenced by anything and are cleaned up.
                      if (data.files) await importFiles(data.files);
                      useStore.getState().importWorkspace(data);
                      toast(`Imported workspace “${data.workspace.name}”`);
                      navigate('/all');
                      onClose();
                    } catch (err) {
                      toast(`Import failed: ${(err as Error).message}`);
                    }
                  }}
                >
                  <Upload size={15} /> Import
                </button>
              </div>
              <div className="setting danger-zone">
                <div>
                  <div className="setting-name">Delete workspace</div>
                  <div className="setting-desc">
                    {wsCount > 1 ? 'Permanently removes this workspace and all its docs.' : 'You need at least one other workspace before deleting this one.'}
                  </div>
                </div>
                <button className="btn btn-danger" disabled={wsCount < 2} onClick={() => setConfirmDelete(true)}>
                  <Trash2 size={15} /> Delete
                </button>
              </div>
            </>
          )}
          {tab === 'shortcuts' && (
            <div className="shortcuts">
              {[
                ['General', [['⌘K', 'Quick search'], ['⌘\\', 'Toggle sidebar'], ['⌘Z / ⇧⌘Z', 'Undo / redo'], ['⌥S', 'Switch page / edgeless'], ['⌘F', 'Find in page']]],
                ['Editor', [['/', 'Command menu'], ['@ or [[', 'Link a doc'], ['⌘B ⌘I ⌘U', 'Bold, italic, underline'], ['⌘E', 'Inline code'], ['⇧⌘S', 'Strikethrough'], ['Tab / ⇧Tab', 'Indent / outdent'], ['⇧↵', 'Line break'], ['⌘↵', 'Toggle to-do / exit code']]],
                ['Edgeless', [['V H N T S P E C F', 'Select, hand, note, text, shape, pen, eraser, connector, frame'], ['Space + drag', 'Pan'], ['⌘ + scroll', 'Zoom'], ['⇧1', 'Fit to screen'], ['⌘D', 'Duplicate'], ['[ ]', 'Send backward / bring forward'], ['↵', 'Edit selected']]],
              ].map(([group, rows]) => (
                <div key={group as string}>
                  <div className="menu-title">{group as string}</div>
                  {(rows as string[][]).map(([k, d]) => (
                    <div className="shortcut" key={k}>
                      <span>{d}</span>
                      <kbd>{k}</kbd>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {confirmDelete && ws && (
        <Confirm
          title="Delete workspace?"
          message={`“${ws.name}” and all of its docs will be permanently deleted. This can't be undone.`}
          confirmLabel="Delete workspace"
          danger
          onConfirm={() => {
            useStore.getState().deleteWorkspace(ws.id);
            navigate('/all');
            onClose();
          }}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </Modal>
  );
}
