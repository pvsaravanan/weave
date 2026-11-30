import type { ReactNode } from 'react';
import { PanelLeftOpen } from 'lucide-react';
import { useStore } from '@weave/store/store';

export function SidebarToggle() {
  const open = useStore((s) => s.settings.sidebarOpen);
  if (open) return null;
  return (
    <button className="icon-btn" title="Open sidebar (⌘\\)" onClick={() => useStore.getState().setSettings({ sidebarOpen: true })}>
      <PanelLeftOpen size={16} />
    </button>
  );
}

export function PageHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-header">
      <SidebarToggle />
      <h1 className="page-header-title">{title}</h1>
      <div className="spacer" />
      <div className="header-actions">{children}</div>
    </header>
  );
}
