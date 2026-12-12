import { useMe } from '@/entities/session';

/** A protected page stand-in: it shows who is signed in, so a test can see the session. */
export function BoardStub() {
  const session = useMe();
  return (
    <p>
      {session.status === 'authenticated'
        ? `Signed in as ${session.user.email}`
        : 'Not signed in'}
    </p>
  );
}
