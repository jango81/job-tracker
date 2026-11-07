import { SetMetadata, type CustomDecorator } from '@nestjs/common';

/** Metadata key set by `@Public()` and read by the global authentication guard. */
export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marks a route or controller as reachable without an access token. Every other route
 * requires one, so a forgotten decorator fails closed (401), never open.
 */
export const Public = (): CustomDecorator => SetMetadata(IS_PUBLIC_KEY, true);
