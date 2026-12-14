import { useRef, type ComponentType, type RefObject } from 'react';
import { Outlet } from 'react-router';

/** The props of the mobile search in the top bar. The widget's search takes exactly these. */
export interface SearchComponentProps {
  userId: string;
  mainRef: RefObject<HTMLElement | null>;
}

/**
 * A page with the search in its top bar, and the page routes rendered in `main`. The search is
 * passed in, so the test helpers import nothing from the widget: each widget test passes its own
 * component.
 */
export function MobileSearchPage({
  userId,
  Search,
}: {
  userId: string;
  Search: ComponentType<SearchComponentProps>;
}) {
  const mainRef = useRef<HTMLElement>(null);
  return (
    <>
      <header>
        <Search userId={userId} mainRef={mainRef} />
      </header>
      <main ref={mainRef} tabIndex={-1}>
        <Outlet />
      </main>
    </>
  );
}
