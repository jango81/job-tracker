import { Dialog as RadixDialog } from 'radix-ui';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import styles from './SideSheet.module.css';

type PanelProps = Omit<
  ComponentPropsWithoutRef<typeof RadixDialog.Content>,
  'children' | 'className' | 'aria-describedby' | 'onCloseAutoFocus'
>;

type ScrimProps = Omit<
  ComponentPropsWithoutRef<typeof RadixDialog.Overlay>,
  'className'
>;

export type SideSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The accessible name of the sheet. It is not shown on screen. */
  title: string;
  children?: ReactNode;
  /**
   * Runs when the sheet has closed and focus is about to return. Call `preventDefault()` to put
   * focus somewhere else.
   */
  onCloseAutoFocus?: (event: Event) => void;
  /** Extra props of the panel (pointer handlers, inline style for dynamic values). */
  panelProps?: PanelProps;
  /** Extra props of the scrim (inline style for dynamic values). */
  scrimProps?: ScrimProps;
};

/**
 * A panel that slides in from the right edge over a scrim. Radix keeps the focus inside while it is
 * open, closes it on Escape and on a press on the scrim, and returns focus when it closes. The
 * panel is mounted only while it is open (plus its exit animation).
 */
export function SideSheet({
  open,
  onOpenChange,
  title,
  children,
  onCloseAutoFocus,
  panelProps,
  scrimProps,
}: SideSheetProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay {...scrimProps} className={styles.scrim} />
        <RadixDialog.Content
          {...panelProps}
          className={styles.panel}
          onCloseAutoFocus={onCloseAutoFocus}
          // The sheet has no description; Radix expects an explicit opt-out.
          aria-describedby={undefined}
        >
          <RadixDialog.Title className={styles.visuallyHidden}>
            {title}
          </RadixDialog.Title>
          {children}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
