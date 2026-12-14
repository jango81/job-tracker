import {
  BookOpen,
  CircleHelp,
  Kanban,
  SearchCheck,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react';

/** A page of the app that the navigation links to. */
export interface NavItem {
  id: 'board' | 'contacts';
  label: string;
  icon: LucideIcon;
  to: string;
  /**
   * Paths under this prefix also belong to the item. The current page gets `aria-current="page"`;
   * a page inside the section gets `aria-current="true"`.
   */
  sectionPrefix?: string;
}

/** A planned page: shown as disabled with a "Soon" badge, never as a link. */
export interface SoonItem {
  id: string;
  label: string;
  icon: LucideIcon;
}

/** Both navigation variants (the sidebar and the mobile menu) read these lists. */
export const NAV_ITEMS: readonly NavItem[] = [
  {
    id: 'board',
    label: 'Board',
    icon: Kanban,
    to: '/',
    sectionPrefix: '/applications',
  },
  { id: 'contacts', label: 'Contacts', icon: Users, to: '/contacts' },
];

export const NAV_SOON_ITEMS: readonly SoonItem[] = [
  { id: 'vacancy-match', label: 'Vacancy match', icon: SearchCheck },
  { id: 'interview-prep', label: 'Interview prep', icon: BookOpen },
];

/** Menu-only rows for pages that do not exist yet. */
export const MENU_SOON_ITEMS: readonly SoonItem[] = [
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'help', label: 'Help & feedback', icon: CircleHelp },
];
