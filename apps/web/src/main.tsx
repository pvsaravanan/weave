import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
// Plus Jakarta Sans, bundled with the app (works offline, no external requests)
import '@fontsource-variable/plus-jakarta-sans';
// whiteboard fonts, bundled with the app (each file loads only when text uses it)
import '@fontsource-variable/lora/wght.css';
import '@fontsource-variable/lora/wght-italic.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import '@fontsource-variable/jetbrains-mono/wght-italic.css';
import '@fontsource-variable/nunito/wght.css';
import '@fontsource-variable/nunito/wght-italic.css';
import '@fontsource-variable/caveat/wght.css';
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
