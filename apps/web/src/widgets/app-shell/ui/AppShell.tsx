import { useRef } from 'react';
import { Outlet } from 'react-router';
import { useMe } from '@/entities/session';
import { MAIN_CONTENT_ID } from '../model/main-content';
import { useAppMenu } from '../model/use-app-menu';
import { MenuDrawer } from './MenuDrawer';
import { MobileSearch } from './mobile-search/MobileSearch';
import { MobileTopBar } from './MobileTopBar';
import { Sidebar } from './Sidebar';
import styles from './AppShell.module.css';

/**
 * The frame of every page of a signed-in user: the sidebar on desktop; the top bar and the menu on
 * mobile; and the page itself in the one `main` landmark. It is rendered below `RequireSession`,
 * so the session is known here.
 */
export function AppShell() {
  const session = useMe();
  const menu = useAppMenu();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLElement>(null);

  function handleMenuCloseFocus(event: Event) {
    // After a navigation, or on the desktop layout, the page gets focus; otherwise the menu button.
    event.preventDefault();
    (menu.focusPage ? mainRef.current : menuButtonRef.current)?.focus();
  }

  if (session.status !== 'authenticated') {
    // The guard renders this layout only for a signed-in user; any other state renders nothing.
    return null;
  }

  return (
    <div className={styles.shell}>
      <a
        href={`#${MAIN_CONTENT_ID}`}
        className={styles.skipLink}
        onClick={(event) => {
          // The hash must not enter the router state: the location is the return path of sign-in.
          event.preventDefault();
          mainRef.current?.focus();
        }}
      >
        Skip to content
      </a>
      <Sidebar user={session.user} />
      <div className={styles.column}>
        <MobileTopBar
          menuOpen={menu.open}
          menuButtonRef={menuButtonRef}
          onOpenMenu={menu.openMenu}
          search={<MobileSearch userId={session.user.id} mainRef={mainRef} />}
        />
        <main
          id={MAIN_CONTENT_ID}
          ref={mainRef}
          tabIndex={-1}
          className={styles.main}
        >
          <Outlet />
        </main>
      </div>
      <MenuDrawer
        open={menu.open}
        user={session.user}
        swipe={menu.swipe}
        onClose={menu.closeMenu}
        onCloseAutoFocus={handleMenuCloseFocus}
      />
    </div>
  );
}
