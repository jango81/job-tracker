import { X } from 'lucide-react';
import { Dialog as RadixDialog } from 'radix-ui';
import type { ReactNode, RefObject } from 'react';
import styles from './Dialog.module.css';

export type DialogPlacement = 'center' | 'bottom-sheet';

export type DialogProps = {
  /** Required: it is the accessible name of the dialog. */
  title: string;
  /** A subtitle under the title; it is also the accessible description. */
  description?: string;
  /** A decorative icon shown in a tile before the title. */
  icon?: ReactNode;
  /** The content slot: form fields, a list of options. */
  children?: ReactNode;
  /** The action row (Cancel, Save), separated from the content by a line. */
  footer?: ReactNode;
  /** Controlled state. Leave both out when `trigger` opens the dialog. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** A single focusable element (usually a `Button`) that opens the dialog. */
  trigger?: ReactNode;
  /** `bottom-sheet` slides up from the bottom edge (mobile pickers). */
  placement?: DialogPlacement;
  /** Accessible name of the close button. */
  closeLabel?: string;
  /** The element that gets focus when the dialog opens. Defaults to the first focusable element. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /**
   * Runs when the dialog has closed and focus is about to return. Call `preventDefault()` to put
   * focus somewhere else.
   */
  onCloseAutoFocus?: (event: Event) => void;
};

export function Dialog({
  title,
  description,
  icon,
  children,
  footer,
  open,
  onOpenChange,
  trigger,
  placement = 'center',
  closeLabel = 'Close',
  initialFocusRef,
  onCloseAutoFocus,
}: DialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? (
        <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger>
      ) : null}
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={styles.overlay} />
        <RadixDialog.Content
          className={styles.content}
          data-placement={placement}
          onOpenAutoFocus={(event) => {
            if (initialFocusRef) {
              event.preventDefault();
              initialFocusRef.current?.focus();
            }
          }}
          onCloseAutoFocus={onCloseAutoFocus}
          // Without a description Radix expects an explicit opt-out; with one,
          // the prop must stay absent so Radix can wire the description.
          {...(description ? {} : { 'aria-describedby': undefined })}
        >
          <div className={styles.header}>
            {icon ? (
              <span className={styles.icon} aria-hidden="true">
                {icon}
              </span>
            ) : null}
            <div className={styles.heading}>
              <RadixDialog.Title className={styles.title}>
                {title}
              </RadixDialog.Title>
              {description ? (
                <RadixDialog.Description className={styles.description}>
                  {description}
                </RadixDialog.Description>
              ) : null}
            </div>
            <RadixDialog.Close className={styles.close} aria-label={closeLabel}>
              <X size={18} aria-hidden="true" />
            </RadixDialog.Close>
          </div>
          {children ? <div className={styles.body}>{children}</div> : null}
          {footer ? <div className={styles.footer}>{footer}</div> : null}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
