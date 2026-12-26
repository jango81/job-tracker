import { useMediaQuery } from './media-query';

/** The primary pointer is a finger or a pen-like coarse input. */
export const COARSE_POINTER_QUERY = '(pointer: coarse)';

/**
 * Whether the primary input is coarse (a touch screen). It follows changes, so a window that is
 * resized or a device whose input changes gets the matching control without a reload.
 */
export function useHasCoarsePointer(): boolean {
  return useMediaQuery(COARSE_POINTER_QUERY);
}
