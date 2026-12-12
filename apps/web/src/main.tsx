import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import { reactRootErrorHandlers } from '@/app/report-react-error';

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
