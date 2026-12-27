import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { reactRootErrorHandlers } from './report-react-error';

/** Mounts the app on `#root`. Loaded by a dynamic import from main.tsx, after zod is configured. */
export function renderApp(): void {
  const rootElement = document.getElementById('root');
  if (!rootElement) {
    throw new Error('Root element "#root" was not found in index.html.');
  }

  // React reports errors through these handlers instead of writing the raw error object to the
  // console. See `report-react-error.ts`.
  createRoot(rootElement, reactRootErrorHandlers).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
