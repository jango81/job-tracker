import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/shared/lib';
import { startApp, type AppModule } from './start-app';

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
  vi.spyOn(logger, 'error').mockImplementation(() => {});
});

function appThat(renderApp: () => void): () => Promise<AppModule> {
  return () => Promise.resolve({ renderApp });
}

describe('startApp', () => {
  it('mounts the app and shows no message when the app loads', async () => {
    const renderApp = vi.fn();

    await startApp(appThat(renderApp));

    expect(renderApp).toHaveBeenCalledOnce();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('shows a message with a Reload button and logs the error name when the app cannot be loaded', async () => {
    await startApp(() =>
      Promise.reject(
        new TypeError('Failed to fetch dynamically imported module'),
      ),
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Job Tracker could not start.');
    expect(screen.getByRole('button', { name: 'Reload' })).toHaveFocus();
    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      'app failed to start',
      {
        errorName: 'TypeError',
      },
    );
  });

  it('shows the same message when the app throws while it mounts', async () => {
    await startApp(
      appThat(() => {
        throw new RangeError('boom');
      }),
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Job Tracker could not start.',
    );
    expect(logger.error).toHaveBeenCalledWith('app failed to start', {
      errorName: 'RangeError',
    });
  });

  it('reloads the page when the Reload button is pressed', async () => {
    const reload = vi.fn();
    const user = userEvent.setup();
    await startApp(() => Promise.reject(new Error('offline')), reload);

    await user.click(screen.getByRole('button', { name: 'Reload' }));

    expect(reload).toHaveBeenCalledOnce();
  });

  it('only logs when there is no #root, and does not throw a second error', async () => {
    document.body.innerHTML = '';

    await expect(
      startApp(
        appThat(() => {
          throw new Error('Root element "#root" was not found in index.html.');
        }),
      ),
    ).resolves.toBeUndefined();

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      'app failed to start',
      {
        errorName: 'Error',
      },
    );
  });
});
