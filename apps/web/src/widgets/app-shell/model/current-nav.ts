import type { NavItem } from '../config/nav-items';

/**
 * The `aria-current` value of a nav item for the path on screen: `page` on the item's own path,
 * `true` on a page inside its section, and no value for any other item.
 */
export function navCurrent(
  item: NavItem,
  pathname: string,
): 'page' | 'true' | undefined {
  if (pathname === item.to) {
    return 'page';
  }
  if (item.sectionPrefix && pathname.startsWith(`${item.sectionPrefix}/`)) {
    return 'true';
  }
  return undefined;
}
