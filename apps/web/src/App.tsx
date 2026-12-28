import { AppLayout } from '@weave/ui';
import styles from './app.module.css';

export function App() {
  return (
    <AppLayout
      sidebar={
        <p className={`${styles.empty} ${styles.sidebar}`}>Your docs will be listed here.</p>
      }
      header={<h1 className={styles.title}>Weave</h1>}
    >
      <p className={`${styles.empty} ${styles.page}`}>No doc is open.</p>
    </AppLayout>
  );
}
