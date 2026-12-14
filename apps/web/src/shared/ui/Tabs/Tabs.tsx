import { Tabs as RadixTabs } from 'radix-ui';
import type { ComponentProps } from 'react';
import styles from './Tabs.module.css';

function join(base: string | undefined, extra?: string): string | undefined {
  return extra ? `${base ?? ''} ${extra}`.trim() : base;
}

export type TabsProps = ComponentProps<typeof RadixTabs.Root>;

/** Root. Use `value` + `onValueChange` (controlled) or `defaultValue`. */
export function Tabs({ className, ...rest }: TabsProps) {
  return <RadixTabs.Root {...rest} className={join(styles.root, className)} />;
}

export type TabsListProps = ComponentProps<typeof RadixTabs.List> & {
  /**
   * `segmented` (default): a boxed group of equal tabs, with the active tab raised. `pills`: a row of
   * pill tabs that scrolls sideways when it is too narrow, with the active tab outlined in the accent.
   */
  variant?: 'segmented' | 'pills';
};

/** Give it an `aria-label` that names the group of tabs. */
export function TabsList({
  className,
  variant = 'segmented',
  ...rest
}: TabsListProps) {
  return (
    <RadixTabs.List
      {...rest}
      data-variant={variant}
      className={join(styles.list, className)}
    />
  );
}

export type TabsTriggerProps = ComponentProps<typeof RadixTabs.Trigger>;

export function TabsTrigger({ className, ...rest }: TabsTriggerProps) {
  return (
    <RadixTabs.Trigger {...rest} className={join(styles.trigger, className)} />
  );
}

export type TabsContentProps = ComponentProps<typeof RadixTabs.Content>;

export function TabsContent({ className, ...rest }: TabsContentProps) {
  return (
    <RadixTabs.Content {...rest} className={join(styles.content, className)} />
  );
}
