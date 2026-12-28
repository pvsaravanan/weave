import { type ReactNode, useId } from 'react';
import styles from './app-layout.module.css';

type AppLayoutProps = {
  sidebar: ReactNode;
  header: ReactNode;
  children: ReactNode;
};

/** The frame of the app: a sidebar on the grey background, and a panel with a header on top. */
export function AppLayout({ sidebar, header, children }: AppLayoutProps) {
  const sidebarId = useId();

  return (
    <>
      <Sidebar id={sidebarId}>{sidebar}</Sidebar>
      <main className={styles.panel}>
        <Header sidebarId={sidebarId}>{header}</Header>
        <div className={styles.content}>{children}</div>
      </main>
    </>
  );
}

/**
 * On a wide window the CSS always shows the sidebar and `popover` does nothing visible. On a narrow
 * one it is the drawer, and the browser handles Escape, a tap outside and returning the focus.
 */
function Sidebar({ id, children }: { id: string; children: ReactNode }) {
  return (
    <aside id={id} popover="auto" aria-label="Sidebar" className={styles.sidebar}>
      {children}
    </aside>
  );
}

function Header({ sidebarId, children }: { sidebarId: string; children: ReactNode }) {
  return (
    <header className={styles.header}>
      <button
        type="button"
        popoverTarget={sidebarId}
        aria-label="Open sidebar"
        className={styles.menuButton}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className={styles.menuIcon}>
          <path d="M4 5h16M4 12h16M4 19h16" />
        </svg>
      </button>
      {children}
    </header>
  );
}
