import { useEffect, useState, type ReactNode } from 'react';
import { hydrate, suspendPersistence } from '@weave/store/store';
import { acquire, onTakeoverRequested, release, waitForOwnership } from '@weave/store/tabLock';
import { WeaveLogo } from './Sidebar';

type Phase = 'waiting' | 'open' | 'blocked' | 'handedOff';

/** StrictMode runs effects twice; acquire and hydrate must run once. */
let started = false;

/**
 * When another tab asks for the data: take the editor away first (so nothing typed during the
 * hand-over is lost), save what's pending and stop writing, then give up the lock.
 */
function handOverOnRequest(onHandedOff: () => void) {
  onTakeoverRequested(async () => {
    onHandedOff();
    (document.activeElement as HTMLElement | null)?.blur?.();
    await suspendPersistence();
    release();
  });
}

const notice = {
  textAlign: 'center',
  maxWidth: 360,
  padding: '0 16px',
} as const;

/**
 * Only the tab that owns the tab lock loads and saves data. Other tabs show a notice instead of
 * the app, so no two tabs ever overwrite each other's stored state.
 */
export function TabGate({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>('waiting');
  const [busy, setBusy] = useState(false);
  // the button is busy only while a takeover is in flight: a tab that took over and later handed
  // the data away again must be able to take it back
  useEffect(() => setBusy(false), [phase]);

  useEffect(() => {
    if (started) return;
    started = true;
    // if the browser's lock service errors, fall back to the old behaviour (this tab owns the data)
    void acquire().catch((e) => {
      console.error('Weave: tab lock unavailable', e);
      return 'owner' as const;
    }).then(async (result) => {
      if (result === 'owner') {
        handOverOnRequest(() => setPhase('handedOff'));
        await hydrate();
        setPhase('open');
      } else {
        setPhase('blocked');
      }
    });
  }, []);

  if (phase === 'open') return <>{children}</>;

  if (phase === 'waiting') {
    return (
      <div className="splash">
        <WeaveLogo size={44} />
      </div>
    );
  }

  const useHere = async () => {
    setBusy(true);
    await waitForOwnership();
    if (phase === 'handedOff') {
      // this tab's memory is stale after handing over, so reload instead of reusing it
      window.location.reload();
      return;
    }
    handOverOnRequest(() => setPhase('handedOff'));
    await hydrate();
    setPhase('open');
  };

  return (
    <div className="empty-state full load-error">
      <WeaveLogo size={44} />
      <div style={notice}>
        <h2 style={{ margin: '0 0 6px' }}>Weave is open in another tab</h2>
        <p style={{ margin: 0 }}>
          Only one tab can edit your notes at a time. Use Weave here to make this tab the one that edits.
        </p>
      </div>
      <button className="btn btn-primary" onClick={() => void useHere()} disabled={busy}>
        Use Weave here
      </button>
    </div>
  );
}
