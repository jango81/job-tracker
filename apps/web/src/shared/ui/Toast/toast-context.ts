import { createContext, useContext } from 'react';

export type ToastTone = 'default' | 'error';

export type ToastOptions = {
  title: string;
  description?: string;
  /** An action button such as "Retry"; running it also closes the toast. */
  action?: {
    label: string;
    onClick: () => void;
    /** Hint for screen readers when the toast is gone from view; defaults to `label`. */
    altText?: string;
  };
  tone?: ToastTone;
  /** Milliseconds before it closes on its own. Defaults: 5000, errors 8000. */
  duration?: number;
};

export type ToastApi = { show: (options: ToastOptions) => void };

export const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside <ToastProvider>.');
  return api;
}
