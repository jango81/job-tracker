import { createContext, useContext } from 'react';

export type ToastTone = 'default' | 'error';

export type ToastOptions = {
  title: string;
  description?: string;
  /** Label of the action button (for example "Retry"); needs `onAction`. */
  actionLabel?: string;
  onAction?: () => void;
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
