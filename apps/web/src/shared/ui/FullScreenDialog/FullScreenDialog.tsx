import { Dialog as RadixDialog } from 'radix-ui';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import styles from './FullScreenDialog.module.css';

/**
 * The circle a full-screen layer grows from, in viewport pixels: its center and its radius. The
 * radius must reach the farthest corner, or the layer would not cover the screen when it is open.
 */
export interface FullScreenReveal {
  x: number;
  y: number;
  radius: number;
}

type CssVariables = CSSProperties & Record<`--${string}`, string | number>;

export type FullScreenDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The accessible name of the layer. It is not shown on screen. */
  title: string;
  /** A single focusable element (usually a button) that opens the layer. */
  trigger?: ReactNode;
  /** Where the layer is revealed from; it is measured by the caller, at the time of opening. */
  reveal: FullScreenReveal;
  /** The element that gets focus when the layer opens. Defaults to the first focusable element. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /**
   * Runs when the layer has closed and focus is about to return. Call `preventDefault()` to put
   * focus somewhere else.
   */
  onCloseAutoFocus?: (event: Event) => void;
  children?: ReactNode;
};

/**
 * A layer that covers the whole screen and grows from a point, such as the button that opened it.
 * Radix keeps focus inside it, closes it on Escape and returns focus when it closes. The layer
 * stays mounted for its exit animation, and `prefers-reduced-motion` turns the animation off.
 */
export function FullScreenDialog({
  open,
  onOpenChange,
  title,
  trigger,
  reveal,
  initialFocusRef,
  onCloseAutoFocus,
  children,
}: FullScreenDialogProps) {
  const style: CssVariables = {
    '--reveal-x': `${reveal.x}px`,
    '--reveal-y': `${reveal.y}px`,
    '--reveal-radius': `${reveal.radius}px`,
  };

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? (
        <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger>
      ) : null}
      <RadixDialog.Portal>
        <RadixDialog.Content
          className={styles.layer}
          style={style}
          onOpenAutoFocus={(event) => {
            if (initialFocusRef) {
              event.preventDefault();
              initialFocusRef.current?.focus();
            }
          }}
          onCloseAutoFocus={onCloseAutoFocus}
          // The layer has no description; Radix expects an explicit opt-out.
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
