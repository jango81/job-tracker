import axios from 'axios';
import { ProblemDetailsError } from './problem-details';

/**
 * The only fields of a failure that may reach a log. A request's headers, body, config and
 * message can hold the bearer token, recruiter contacts or notes, so they are never copied here.
 */
// A type alias, not an interface: the logger takes a record, and only a type alias gets the
// implicit index signature that a record needs.
export type ErrorLogContext = {
  errorName: string;
  status?: number;
  method?: string;
  /** The URL path, without the query string or the hash. */
  route?: string;
};

/**
 * Reduces any thrown value to the fields that are safe to log. Use it for every error log, so a
 * caller never has to remember which fields of an `AxiosError` are sensitive.
 */
export function toErrorLogContext(error: unknown): ErrorLogContext {
  if (axios.isAxiosError(error)) {
    const context: ErrorLogContext = { errorName: error.name };
    if (error.response !== undefined) {
      context.status = error.response.status;
    }
    if (error.config?.method !== undefined) {
      context.method = error.config.method.toUpperCase();
    }
    if (error.config?.url !== undefined) {
      context.route = pathOf(error.config.url);
    }
    return context;
  }
  if (error instanceof ProblemDetailsError) {
    return {
      errorName: error.name,
      status: error.status,
      route: pathOf(error.problem.instance),
    };
  }
  if (error instanceof Error) {
    return { errorName: error.name };
  }
  return { errorName: 'unknown' };
}

/** The path part of a URL or request path: everything before `?` or `#`. */
function pathOf(url: string): string {
  return url.split(/[?#]/, 1)[0] ?? '';
}
