/**
 * Makes a native date or time input report a half-typed value. jsdom always reports `badInput` as
 * false, so a test sets it on the input itself. Pass `false` to report a complete value again.
 */
export function stubBadInput(input: HTMLElement, badInput: boolean): void {
  Object.defineProperty(input, 'validity', {
    configurable: true,
    value: { badInput },
  });
}
