import { CircleAlert, X } from 'lucide-react';
import { Toast as RadixToast } from 'radix-ui';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import styles from './Toast.module.css';
import { ToastContext } from './toast-context';
import type { ToastOptions } from './toast-context';

type ToastItem = ToastOptions & { id: number };

const DEFAULT_DURATION = 5000;
const ERROR_DURATION = 8000;

/** Mount once at the app level; it renders the toasts and the viewport. */
export function ToastProvider({
  children,
  dismissLabel = 'Dismiss',
  viewportLabel = 'Notifications',
}: {
  children: ReactNode;
  /** Accessible name of the dismiss button. */
  dismissLabel?: string;
  /** Accessible name of the region that holds the toasts. */
  viewportLabel?: string;
}) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(0);

  const show = useCallback((options: ToastOptions) => {
    nextId.current += 1;
    const item = { ...options, id: nextId.current };
    setToasts((current) => [...current, item]);
  }, []);

  const remove = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      <RadixToast.Provider swipeDirection="right">
        {children}
        {toasts.map((toast) => {
          const tone = toast.tone ?? 'default';
          const isError = tone === 'error';
          return (
            <RadixToast.Root
              key={toast.id}
              className={styles.toast}
              data-tone={tone}
              // Radix renders role="status"; errors must interrupt, so override it.
              role={isError ? 'alert' : 'status'}
              type={isError ? 'foreground' : 'background'}
              duration={
                toast.duration ?? (isError ? ERROR_DURATION : DEFAULT_DURATION)
              }
              onOpenChange={(open) => {
                if (!open) remove(toast.id);
              }}
            >
              {isError ? (
                <CircleAlert
                  className={styles.icon}
                  size={18}
                  aria-hidden="true"
                />
              ) : null}
              <div className={styles.text}>
                <RadixToast.Title className={styles.title}>
                  {toast.title}
                </RadixToast.Title>
                {toast.description ? (
                  <RadixToast.Description className={styles.description}>
                    {toast.description}
                  </RadixToast.Description>
                ) : null}
              </div>
              {toast.actionLabel && toast.onAction ? (
                <RadixToast.Action
                  altText={toast.actionLabel}
                  className={styles.action}
                  onClick={toast.onAction}
                >
                  {toast.actionLabel}
                </RadixToast.Action>
              ) : null}
              <RadixToast.Close
                className={styles.dismiss}
                aria-label={dismissLabel}
              >
                <X size={16} aria-hidden="true" />
              </RadixToast.Close>
            </RadixToast.Root>
          );
        })}
        <RadixToast.Viewport
          className={styles.viewport}
          label={viewportLabel}
        />
      </RadixToast.Provider>
    </ToastContext.Provider>
  );
}
