import { useIsMutating } from '@tanstack/react-query';
import { CalendarClock, Columns3, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { authenticateMutationKey } from '@/entities/session';
import type { AuthMode } from '../model/useAuthenticate';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui';
import { AuthForm } from './AuthForm';
import styles from './LoginPage.module.css';

const COPY: Record<AuthMode, { heading: string; sub: string }> = {
  'sign-in': {
    heading: 'Welcome back',
    sub: 'Sign in to see your board.',
  },
  'sign-up': {
    heading: 'Create your account',
    sub: 'Start tracking your applications in a minute.',
  },
};

const POINTS = [
  {
    icon: Columns3,
    title: 'See where each application stands',
    text: 'Drag cards through Applied, Screening, Interview and Offer.',
  },
  {
    icon: CalendarClock,
    title: 'Never miss a next step',
    text: 'Overdue and upcoming dates stand out on every card.',
  },
  {
    icon: UsersRound,
    title: 'Keep recruiters straight',
    text: 'Contacts, notes and history live with each application.',
  },
];

/**
 * The sign-in and sign-up page. On desktop it has two panes (the product pitch and the form); below
 * 768 px only the logo row and the form remain.
 */
export function LoginPage() {
  const [mode, setMode] = useState<AuthMode>('sign-in');
  const copy = COPY[mode];
  // A request in flight belongs to the form it started in. Switching the tab would unmount that form
  // and lose its navigation, so the tabs stay locked until the request settles.
  const requestPending =
    useIsMutating({ mutationKey: authenticateMutationKey }) > 0;

  return (
    <div className={styles.page}>
      <div className={styles.pitch}>
        <div className={styles.brand}>
          <span className={styles.logo} aria-hidden="true">
            <Columns3 size={20} />
          </span>
          <span className={styles.brandName}>Job Tracker</span>
        </div>
        <div className={styles.pitchContent}>
          <h2 className={styles.pitchTitle}>
            Every application on one calm board.
          </h2>
          <ul className={styles.points}>
            {POINTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className={styles.point}>
                <span className={styles.pointIcon} aria-hidden="true">
                  <Icon size={16} />
                </span>
                <span className={styles.pointBody}>
                  <span className={styles.pointTitle}>{title}</span>
                  <span className={styles.pointText}>{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <main className={styles.formPane}>
        <div className={styles.formInner}>
          <div className={styles.heading}>
            <h1 className={styles.title}>{copy.heading}</h1>
            <p className={styles.sub}>{copy.sub}</p>
          </div>
          <Tabs
            value={mode}
            onValueChange={(value) =>
              setMode(value === 'sign-up' ? 'sign-up' : 'sign-in')
            }
          >
            <TabsList aria-label="Account">
              <TabsTrigger value="sign-in" disabled={requestPending}>
                Sign in
              </TabsTrigger>
              <TabsTrigger value="sign-up" disabled={requestPending}>
                Create account
              </TabsTrigger>
            </TabsList>
            <TabsContent value={mode}>
              <AuthForm key={mode} mode={mode} />
            </TabsContent>
          </Tabs>
        </div>
      </main>
    </div>
  );
}
