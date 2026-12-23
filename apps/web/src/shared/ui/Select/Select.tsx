import { Check, ChevronDown } from 'lucide-react';
import { Select as RadixSelect } from 'radix-ui';
import type { ReactNode, Ref } from 'react';
import styles from './Select.module.css';

export type SelectOption = {
  /** Must not be an empty string (Radix reserves it for "no value"). */
  value: string;
  label: string;
  disabled?: boolean;
  /** A decorative leading element, such as a colored dot. Shown in the list and in the trigger. */
  icon?: ReactNode;
};

export type SelectProps = {
  options: SelectOption[];
  value?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  name?: string;
  /** Pass the props from `FormField` (`id`, `aria-invalid`, `aria-describedby`) so the label points at the trigger. */
  id?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  /** Points at the trigger button, so a form can focus the select. */
  ref?: Ref<HTMLButtonElement>;
  /**
   * Decorative text before the value in the trigger, such as the word "Stage". It is hidden from
   * assistive technology, so the value is read once; the name comes from `aria-label`.
   */
  prefix?: ReactNode;
};

export function Select({
  options,
  value,
  onValueChange,
  placeholder,
  disabled,
  name,
  id,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
  ref,
  prefix,
}: SelectProps) {
  return (
    <RadixSelect.Root
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      name={name}
    >
      <RadixSelect.Trigger
        ref={ref}
        id={id}
        className={styles.trigger}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
      >
        <span className={styles.value}>
          {prefix ? (
            <span className={styles.prefix} aria-hidden="true">
              {prefix}
            </span>
          ) : null}
          <RadixSelect.Value placeholder={placeholder} />
        </span>
        <RadixSelect.Icon asChild>
          <ChevronDown size={18} aria-hidden="true" />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal>
        <RadixSelect.Content
          className={styles.content}
          position="popper"
          sideOffset={4}
        >
          <RadixSelect.Viewport className={styles.viewport}>
            {options.map((option) => (
              <RadixSelect.Item
                key={option.value}
                value={option.value}
                disabled={option.disabled}
                className={styles.item}
              >
                <RadixSelect.ItemText>
                  <span className={styles.itemText}>
                    {option.icon ? (
                      <span className={styles.icon} aria-hidden="true">
                        {option.icon}
                      </span>
                    ) : null}
                    {option.label}
                  </span>
                </RadixSelect.ItemText>
                <RadixSelect.ItemIndicator className={styles.check}>
                  <Check size={16} aria-hidden="true" />
                </RadixSelect.ItemIndicator>
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}
