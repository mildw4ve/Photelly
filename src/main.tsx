import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// Apply the saved theme (or the OS appearance for the default "System" mode) before the first React paint.
try {
  const stored = JSON.parse(localStorage.getItem('photelly.ui.v1') ?? 'null') as { theme?: unknown } | null;
  if (stored?.theme === 'light' || stored?.theme === 'dark') {
    document.documentElement.dataset.theme = stored.theme;
  } else {
    const nativeTheme = window.photelly?.getSystemTheme?.();
    document.documentElement.dataset.theme =
      nativeTheme ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  }
} catch {
  document.documentElement.dataset.theme = 'dark';
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
