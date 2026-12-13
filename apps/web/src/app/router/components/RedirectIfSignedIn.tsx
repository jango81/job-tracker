import { Navigate, Outlet, useLocation } from 'react-router';
import { useMe } from '@/entities/session';
import { getReturnTarget } from '../return-path';

/**
 * The guard of `/login`. A signed-in user is sent on to the page they came from, or to the board,
 * with a replace so the sign-in page is not left in the history. Anonymous users, and users whose
 * session failed to load, see the sign-in page.
 */
export function RedirectIfSignedIn() {
  const session = useMe();
  const location = useLocation();

  if (session.status === 'authenticated') {
    return <Navigate to={getReturnTarget(location.state)} replace />;
  }
  return <Outlet />;
}
