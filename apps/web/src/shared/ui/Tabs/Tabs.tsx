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

export type TabsListProps = ComponentProps<typeof RadixTabs.List>;

/** Give it an `aria-label` that names the group of tabs. */
export function TabsList({ className, ...rest }: TabsListProps) {
  return <RadixTabs.List {...rest} className={join(styles.list, className)} />;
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
