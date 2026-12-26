import { describe, expect, it } from 'vitest';
import { fromDateTimeInputs } from './date-input';
import { readNativeInputValue } from './native-input';

/** A native input whose `validity.badInput` is set to the given value, as a browser reports it. */
function inputWithBadInput(badInput: boolean): HTMLInputElement {
  const input = document.createElement('input');
  Object.defineProperty(input, 'validity', {
    configurable: true,
    value: { badInput },
  });
  return input;
}

describe('readNativeInputValue', () => {
  it('gives the value back when the input is complete', () => {
    expect(readNativeInputValue('2026-11-20', inputWithBadInput(false))).toBe(
      '2026-11-20',
    );
  });

  it('gives a value that no date accepts when the input is half-typed', () => {
    const checked = readNativeInputValue('', inputWithBadInput(true));

    expect(fromDateTimeInputs(checked, '')).toBeNull();
    expect(fromDateTimeInputs('2026-11-20', checked)).toBeNull();
  });

  it('gives the value back when there is no input to check', () => {
    expect(readNativeInputValue('14:30', undefined)).toBe('14:30');
    expect(readNativeInputValue('14:30', null)).toBe('14:30');
  });

  it('gives the value back when the reference is not a native input', () => {
    expect(
      readNativeInputValue('14:30', { validity: { badInput: true } }),
    ).toBe('14:30');
  });
});
