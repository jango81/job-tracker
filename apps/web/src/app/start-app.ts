// This file must not import schema (zod) modules: it is evaluated in the entry chunk, before the
// app loads, and a schema created there would probe eval before zod is configured.
import { logger } from '@/shared/lib';

/** The module that mounts the app. main.tsx loads it with a dynamic import (see zod-jitless.ts). */
export interface AppModule {
  renderApp: () => void;
}

/**
 * Loads and mounts the app. When the load or the mount fails, `#root` shows a short message with a
 * Reload button instead of staying empty. The message is plain DOM with no inline handler and no
 * HTML string, because of the CSP, and it sets its own system colors, because the app stylesheet
 * may not have loaded. The failure is logged with its error name only. A missing `#root` only
 * gets logged: it must not cause a second error.
 */
export async function startApp(
  loadApp: () => Promise<AppModule>,
  reload: () => void = () => window.location.reload(),
): Promise<void> {
  try {
    const app = await loadApp();
    app.renderApp();
  } catch (error) {
    logger.error('app failed to start', { errorName: errorNameOf(error) });
    const root = document.getElementById('root');
    if (root) showStartupFailure(root, reload);
  }
}

function errorNameOf(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown';
}

function showStartupFailure(root: HTMLElement, reload: () => void): void {
  const panel = document.createElement('div');
  panel.setAttribute('role', 'alert');
  panel.style.cssText =
    'padding: 24px; font: 16px/1.5 system-ui, sans-serif; color: CanvasText; background: Canvas;';

  const title = document.createElement('p');
  title.style.fontWeight = '600';
  title.textContent = 'Job Tracker could not start.';

  const hint = document.createElement('p');
  hint.textContent = 'Check your connection, then reload the page.';

  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Reload';
  button.style.cssText =
    'min-height: 44px; min-width: 44px; padding: 0 16px; font: inherit; color: ButtonText; background: ButtonFace; border: 1px solid ButtonText; border-radius: 6px; cursor: pointer;';
  button.addEventListener('click', () => {
    reload();
  });

  panel.append(title, hint, button);
  root.replaceChildren(panel);
  button.focus();
}
