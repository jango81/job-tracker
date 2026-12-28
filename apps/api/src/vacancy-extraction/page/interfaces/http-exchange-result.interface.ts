import type { GuardedResponse } from './guarded-response.interface.js';

/** Outcome of one request: a redirect to follow or the final response. */
export type HttpExchangeResult =
  | { readonly kind: 'redirect'; readonly location: string }
  | { readonly kind: 'response'; readonly response: GuardedResponse };
