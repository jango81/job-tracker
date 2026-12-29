import { VACANCY_EXTRACTION_LIMITS } from '../vacancy-extraction.constants.js';
import type { VacancyListFactKey } from '../vacancy-fact-keys.constants.js';

/**
 * The list fields of one notes draft, with the rules that decide which items are shown. A
 * technology that a shown requirement names is not shown. The naming is computed once, in the
 * constructor, from the first requirements that can be shown. Removing items never changes it:
 * a requirement past the item limit cannot hide a technology, even after the items before it are
 * removed.
 */
export class ListValues {
  private readonly namedBy: ReadonlyMap<string, ReadonlySet<string>>;

  /**
   * @param items - The items of every list, already cleaned and without repeats. The object
   * changes this map when items are removed.
   */
  constructor(
    private readonly items: Map<VacancyListFactKey, readonly string[]>,
  ) {
    this.namedBy = this.namedTechnologies();
  }

  /** Items that the notes show: the visible items, at most the item limit. */
  shown(key: VacancyListFactKey): readonly string[] {
    return this.visible(key).slice(0, VACANCY_EXTRACTION_LIMITS.maxNotesItems);
  }

  /**
   * Takes the last shown item out of a list. The item is removed by its value, because hidden
   * items can follow it. The caller ensures that one exists.
   */
  removeLastShown(key: VacancyListFactKey): void {
    const shown = this.shown(key);
    const last = shown[shown.length - 1];
    this.items.set(
      key,
      this.itemsOf(key).filter((item) => item !== last),
    );
  }

  /** True when a list has more visible items than the notes can show. */
  overflowsItemLimit(): boolean {
    return [...this.items.keys()].some(
      (key) =>
        this.visible(key).length > VACANCY_EXTRACTION_LIMITS.maxNotesItems,
    );
  }

  /** Items that are not left out, without the item limit. */
  private visible(key: VacancyListFactKey): readonly string[] {
    if (key !== 'tech') {
      return this.itemsOf(key);
    }
    const shownRequirements = new Set(this.shown('requirements'));
    return this.itemsOf('tech').filter(
      (technology) => !this.isNamedByAny(technology, shownRequirements),
    );
  }

  private itemsOf(key: VacancyListFactKey): readonly string[] {
    return this.items.get(key) ?? [];
  }

  /**
   * For each technology, the requirements that name it as a whole word. Only the requirements
   * that the notes can show are read: the first items of the requirement list, up to the item
   * limit. A requirement past that limit cannot hide a technology.
   *
   * @returns Technology to the set of naming requirements; technologies that no requirement
   * names are left out of the map.
   */
  private namedTechnologies(): ReadonlyMap<string, ReadonlySet<string>> {
    const requirements = this.itemsOf('requirements').slice(
      0,
      VACANCY_EXTRACTION_LIMITS.maxNotesItems,
    );
    const namedBy = new Map<string, ReadonlySet<string>>();
    for (const technology of this.itemsOf('tech')) {
      const pattern = this.technologyPattern(technology);
      const named = requirements.filter((requirement) =>
        pattern.test(requirement),
      );
      if (named.length > 0) {
        namedBy.set(technology, new Set(named));
      }
    }
    return namedBy;
  }

  /**
   * The regular expression of a technology: the name as a whole word, with the same letter case.
   * A neighbouring letter, digit, `#`, `+`, `-` or `&` means another name, and so does `.` before
   * a letter: `C` is not named by `C#`, `C++`, `Objective-C` or `R&D`, `Java` is not named by
   * `JavaScript`, `Node` is not named by `Node.js`, and `.NET` is not named by `ASP.NET`. `Go` is
   * not named by "to go on call", because the case differs.
   *
   * Known limit: `React` is named by "React Native", which is another technology, so `React` is
   * left out while that requirement is shown. A duplicate is better than a lost fact, so this is
   * accepted. The name is escaped before it enters the pattern.
   */
  private technologyPattern(technology: string): RegExp {
    const escaped = technology.replace(/[\\^$.*+?()[\]{}|/]/gu, '\\$&');
    return new RegExp(
      `(?<![\\p{L}\\p{N}#+&-])${escaped}(?![\\p{L}\\p{N}#+&-]|\\.\\p{L})`,
      'u',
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
