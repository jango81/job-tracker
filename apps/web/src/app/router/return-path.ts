import { matchPath } from 'react-router';
import { z } from 'zod';

/** Where to go after sign-in: only the parts that `navigate()` needs, never a full URL. */
export interface ReturnTarget {
  pathname: string;
  search: string;
  hash: string;
}

/** Mirrors the router state that `RequireSession` sets when it sends the user to `/login`. */
const fromStateSchema = z.object({
  from: z.object({
    pathname: z.string(),
    search: z.string().optional(),
    hash: z.string().optional(),
  }),
});

/**
 * The return target that a protected page leaves in the state of the sign-in page. The search text
 * (`q`) is left out: it belongs to the board of the user who was signed in, and the next user to
 * sign in on this tab must not land on it. The other parameters and the hash stay.
 */
export function toReturnTarget(location: ReturnTarget): ReturnTarget {
  const params = new URLSearchParams(location.search);
  params.delete('q');
  const search = params.toString();
  return {
    pathname: location.pathname,
    search: search === '' ? '' : `?${search}`,
    hash: location.hash,
  };
}

/** Any state that is missing or fails the checks goes to the board (fail closed). */
function boardTarget(): ReturnTarget {
  return { pathname: '/', search: '', hash: '' };
}

/**
 * The page the user should land on after sign-in, read from the router state. Only a path inside
 * this app is accepted: a protocol-relative or backslash path, a control character, or `/login`
 * itself falls back to the board. The result has exactly the three fields, so no other state
 * value can reach `navigate()`.
 */
export function getReturnTarget(state: unknown): ReturnTarget {
  const parsed = fromStateSchema.safeParse(state);
  if (!parsed.success) {
    return boardTarget();
  }
  const { pathname, search = '', hash = '' } = parsed.data.from;
  if (!isSafePathname(pathname) || !isSafeSearch(search) || !isSafeHash(hash)) {
    return boardTarget();
  }
  return { pathname, search, hash };
}

/** True for a C0 control character or DEL, which browsers and logs treat as text breaks. */
function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function isSafePathname(pathname: string): boolean {
  if (!pathname.startsWith('/')) {
    return false;
  }
  // `//host` and `/\host` are read as another origin by browsers.
  if (pathname[1] === '/' || pathname[1] === '\\') {
    return false;
  }
  if (
    pathname.includes('\\') ||
    pathname.includes('?') ||
    pathname.includes('#')
  ) {
    return false;
  }
  if (hasControlCharacter(pathname)) {
    return false;
  }
  // Sign-in never returns to itself.
  return matchPath('/login', pathname) === null;
}

function isSafeSearch(search: string): boolean {
  return (
    search === '' || (search.startsWith('?') && !hasControlCharacter(search))
  );
}

function isSafeHash(hash: string): boolean {
  return hash === '' || (hash.startsWith('#') && !hasControlCharacter(hash));
}
