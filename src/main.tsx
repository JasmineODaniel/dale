import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/instrument-sans';
import './ui/styles.css';
import { App } from './ui/app';
import { store } from './app/store';

// Handy when poking at the game from the browser's console during development.
if (import.meta.env.DEV) Object.assign(window, { dale: store });

createRoot(document.getElementById('root')!).render(<App />);
