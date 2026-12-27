import {
  SEARCH_SCOPE_LABELS,
  SEARCH_SCOPES,
  type SearchScope,
  type SearchScopeCounts,
} from '../../model/mobile-search/search-scope';
import styles from './ScopeSwitch.module.css';

export interface ScopeSwitchProps {
  scope: SearchScope;
  counts: SearchScopeCounts;
  onPick: (scope: SearchScope) => void;
}

/**
 * The All / Applications / Contacts switch of the layer. Each option is a toggle button with
 * `aria-pressed`, so the choice is read by name and state; its count follows the name.
 */
export function ScopeSwitch({ scope, counts, onPick }: ScopeSwitchProps) {
  return (
    <div role="group" aria-label="Search in" className={styles.group}>
      {SEARCH_SCOPES.map((item) => {
        const count = counts[item];
        return (
          <button
            key={item}
            type="button"
            className={styles.option}
            aria-pressed={scope === item}
            onClick={() => {
              onPick(item);
            }}
          >
            {SEARCH_SCOPE_LABELS[item]}
            {count === undefined ? null : (
              <>
                {' '}
                <span className={styles.count}>{count}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
