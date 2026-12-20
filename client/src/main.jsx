import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import '@fontsource/pirata-one/400.css';
import '@fontsource/anton/400.css';
import '@fontsource/permanent-marker/400.css';
import './styles/index.css';
import { App } from './App.jsx';

registerSW({ immediate: true });

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
