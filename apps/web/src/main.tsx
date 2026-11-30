import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
// Plus Jakarta Sans, bundled with the app (works offline, no external requests)
import '@fontsource-variable/plus-jakarta-sans';
import './styles.css';
import { installGrabCursor } from './components/grabCursor';
import { TabGate } from './components/TabGate';

installGrabCursor();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TabGate>
      <App />
    </TabGate>
  </StrictMode>,
);
