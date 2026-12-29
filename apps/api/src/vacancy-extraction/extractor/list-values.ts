import { VACANCY_EXTRACTION_LIMITS } from '../vacancy-extraction.constants.js';
import { VACANCY_LIST_FACT_KEYS } from '../vacancy-fact-keys.constants.js';

/** Key of one list field of the facts. */
export type ListKey = (typeof VACANCY_LIST_FACT_KEYS)[number];

/**
 * The list fields of one notes draft, with the rules that decide which items are shown. A
 * technology that a shown requirement names is not shown. The naming is computed once, from
 * the first requirements that can be shown, so each rebuild of the notes only compares sets.
 */
export class ListValues {
  private readonly items: Map<ListKey, string[]>;

  /**
   * @param items - The items of every list, already cleaned and without repeats.
   * @param namedBy - For each technology, the requirements that name it. Only requirements that
   * can be shown take part; a requirement past the item limit cannot hide a technology.
   */
  constructor(
    items: ReadonlyMap<ListKey, readonly string[]>,
    private readonly namedBy: ReadonlyMap<string, ReadonlySet<string>>,
  ) {
    this.items = new Map([...items].map(([key, values]) => [key, [...values]]));
  }

  /** The items of a list as they are kept, before the rules of shown items. */
  get(key: ListKey): readonly string[] {
    return this.items.get(key) ?? [];
  }

  /** Replaces the items of a list. */
  set(key: ListKey, values: readonly string[]): void {
    this.items.set(key, [...values]);
  }

  /** Items that the notes show: the visible items, at most the item limit. */
  shown(key: ListKey): readonly string[] {
    return this.visible(key).slice(0, VACANCY_EXTRACTION_LIMITS.maxNotesItems);
  }

  /** Items that are not left out, without the item limit. */
  visible(key: ListKey): readonly string[] {
    if (key !== 'tech') {
      return this.get(key);
    }
    const shownRequirements = new Set(this.shown('requirements'));
    return this.get('tech').filter(
      (technology) => !this.isNamedByAny(technology, shownRequirements),
    );
  }

  /** Takes the last shown item out of a list. The caller ensures that one exists. */
  removeLastShown(key: ListKey): void {
    const shown = this.shown(key);
    const last = shown[shown.length - 1];
    this.set(
      key,
      this.get(key).filter((item) => item !== last),
    );
  }

  /** True when a list has more visible items than the notes can show. */
  overflowsItemLimit(): boolean {
    return VACANCY_LIST_FACT_KEYS.some(
      (key) =>
        this.visible(key).length > VACANCY_EXTRACTION_LIMITS.maxNotesItems,
    );
  }

  /** True when a shown requirement names the technology. */
  private isNamedByAny(
    technology: string,
    shownRequirements: ReadonlySet<string>,
  ): boolean {
    const requirements = this.namedBy.get(technology);
    if (requirements === undefined) {
      return false;
    }
    return [...requirements].some((requirement) =>
      shownRequirements.has(requirement),
    );
  }
}
