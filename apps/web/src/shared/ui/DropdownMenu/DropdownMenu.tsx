import { DropdownMenu as RadixMenu } from 'radix-ui';
import type { ReactNode } from 'react';
import styles from './DropdownMenu.module.css';

export type DropdownMenuProps = {
  /** A single focusable element (usually an icon `Button`) that opens the menu. */
  trigger: ReactNode;
  /** `DropdownMenuItem`, `DropdownMenuLabel` and `DropdownMenuSeparator`. */
  children: ReactNode;
  align?: 'start' | 'center' | 'end';
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function DropdownMenu({
  trigger,
  children,
  align = 'end',
  open,
  onOpenChange,
}: DropdownMenuProps) {
  return (
    <RadixMenu.Root open={open} onOpenChange={onOpenChange}>
      <RadixMenu.Trigger asChild>{trigger}</RadixMenu.Trigger>
      <RadixMenu.Portal>
        <RadixMenu.Content
          className={styles.content}
          align={align}
          sideOffset={4}
          collisionPadding={8}
        >
          {children}
        </RadixMenu.Content>
      </RadixMenu.Portal>
    </RadixMenu.Root>
  );
}

export type DropdownMenuItemProps = {
  children: ReactNode;
  /** A decorative icon shown before the text (hidden from screen readers). */
  icon?: ReactNode;
  /** `danger` is for destructive actions such as Delete. */
  tone?: 'default' | 'danger';
  disabled?: boolean;
  onSelect?: (event: Event) => void;
};

export function DropdownMenuItem({
  children,
  icon,
  tone = 'default',
  disabled,
  onSelect,
}: DropdownMenuItemProps) {
  return (
    <RadixMenu.Item
      className={styles.item}
      data-tone={tone}
      disabled={disabled}
      onSelect={onSelect}
    >
      {icon ? (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {children}
    </RadixMenu.Item>
  );
}

export function DropdownMenuLabel({ children }: { children: ReactNode }) {
  return <RadixMenu.Label className={styles.label}>{children}</RadixMenu.Label>;
}

export function DropdownMenuSeparator() {
  return <RadixMenu.Separator className={styles.separator} />;
}
