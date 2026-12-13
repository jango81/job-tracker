import { useRef } from 'react';
import { Outlet } from 'react-router';
import { MobileSearch } from '../src/widgets/app-shell/ui/mobile-search/MobileSearch';

/** A page with the search in its top bar, and the page routes rendered in `main`. */
export function MobileSearchPage({ userId }: { userId: string }) {
  const mainRef = useRef<HTMLElement>(null);
  return (
    <>
      <header>
        <MobileSearch userId={userId} mainRef={mainRef} />
      </header>
      <main ref={mainRef} tabIndex={-1}>
        <Outlet />
      </main>
    </>
  );
}
