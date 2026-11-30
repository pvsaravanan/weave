import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { HashRouter, Navigate, Route, Routes } from 'react-router';
import { AlertTriangle } from 'lucide-react';
import { useStore, loadHistory, flushNow, onSaveStatus, getSaveStatus, type SaveStatus } from '@weave/store/store';
import { seedIfEmpty } from './onboarding/seed';
import { Sidebar, WeaveLogo, type SettingsTab } from './components/Sidebar';
import { QuickSearch } from './components/QuickSearch';
import { SettingsDialog } from './components/SettingsDialog';
import { Toasts, toast } from './components/ui';
import { InlineMenu } from './editor/InlineMenu';
import { FormatToolbar } from './editor/FormatToolbar';
import { InlineMathEditor } from './editor/MathBlocks';
import { FootnoteEditor } from './editor/Footnotes';
import { useBlockSelectionKeys } from './editor/blockSelection';
import { DocPage } from './pages/DocPage';
import { AllDocsPage, CollectionPage, TagPage, TagsPage, TrashPage } from './pages/ListPages';

function useTheme() {
  const theme = useStore((s) => s.settings.theme);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
  }, [theme]);
}

/** Stays up while changes can't be saved (storage full, browser storage error); saving retries on its own. */
function SaveWarning() {
  const [status, setStatus] = useState<SaveStatus>(getSaveStatus);
  useEffect(
    () =>
      onSaveStatus((s) => {
        setStatus(s);
        if (s.ok) toast('All changes saved');
      }),
    [],
  );
  if (status.ok) return null;
  return (
    <div className="save-warning" role="alert">
      <AlertTriangle size={16} />
      <span>
        {status.quota
          ? 'Changes can’t be saved: this browser’s storage is full. Free up space (e.g. remove large files or empty the trash), or export a backup.'
          : 'Changes can’t be saved right now. Weave keeps retrying — don’t close this tab, or export a backup first.'}
      </span>
      <button className="btn sm" onClick={() => void flushNow()}>
        Try again
      </button>
    </div>
  );
}

function Shell() {
  const sidebarOpen = useStore((s) => s.settings.sidebarOpen);
  const [search, setSearch] = useState(false);
  const [settings, setSettings] = useState<SettingsTab | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        // render (and focus) the search box before the next keystroke arrives, so fast typing isn't lost
        flushSync(() => setSearch((v) => !v));
      } else if (mod && e.key === '\\') {
        e.preventDefault();
        const s = useStore.getState();
        s.setSettings({ sidebarOpen: !s.settings.sidebarOpen });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useBlockSelectionKeys();

  return (
    <div className={`app${sidebarOpen ? '' : ' sidebar-closed'}`}>
      {sidebarOpen && <Sidebar onSearch={() => setSearch(true)} onSettings={(tab) => setSettings(tab ?? 'appearance')} />}
      <main className="main">
        <SaveWarning />
        <Routes>
          <Route path="/" element={<Navigate to="/all" replace />} />
          <Route path="/all" element={<AllDocsPage />} />
          <Route path="/doc/:docId" element={<DocPage />} />
          <Route path="/journal/:day" element={<DocPage />} />
          <Route path="/tags" element={<TagsPage />} />
          <Route path="/tag/:tagId" element={<TagPage />} />
          <Route path="/collection/:collectionId" element={<CollectionPage />} />
          <Route path="/trash" element={<TrashPage />} />
          <Route path="*" element={<Navigate to="/all" replace />} />
        </Routes>
      </main>
      {search && <QuickSearch onClose={() => setSearch(false)} onSettings={() => setSettings('appearance')} />}
      {settings && <SettingsDialog initialTab={settings} onClose={() => setSettings(null)} />}
      <InlineMenu />
      <FormatToolbar />
      <InlineMathEditor />
      <FootnoteEditor />
      <Toasts />
    </div>
  );
}

export function App() {
  useTheme();
  const hydrated = useStore((s) => s.hydrated);
  const loadError = useStore((s) => s.loadError);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!hydrated || loadError) return;
    const welcome = seedIfEmpty();
    if (welcome) window.location.hash = `#/doc/${welcome}`;
    // restore undo history from the previous session before anything can be edited
    void loadHistory().finally(() => setReady(true));
  }, [hydrated, loadError]);

  if (loadError) {
    return (
      <div className="empty-state full load-error" role="alert">
        <AlertTriangle size={32} />
        <h1>Weave couldn’t load your data</h1>
        <p>Nothing was changed. Your data is still stored in this browser.</p>
        <button className="btn btn-primary" onClick={() => window.location.reload()}>
          Try again
        </button>
      </div>
    );
  }
  if (!ready) {
    return (
      <div className="splash">
        <WeaveLogo size={44} />
      </div>
    );
  }
  return (
    <HashRouter>
      <Shell />
    </HashRouter>
  );
}
