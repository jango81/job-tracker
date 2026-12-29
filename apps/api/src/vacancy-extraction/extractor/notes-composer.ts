import { Injectable } from '@nestjs/common';
import type { ExtractionLanguage } from '../enums/extraction-language.enum.js';
import type { ComposedNotes } from '../interfaces/composed-notes.interface.js';
import type { VacancyFacts } from '../interfaces/vacancy-facts.interface.js';
import {
  VACANCY_EXTRACTION_LIMITS,
  VACANCY_FACT_LABELS,
} from '../vacancy-extraction.constants.js';
import {
  VACANCY_LIST_FACT_KEYS,
  VACANCY_TEXT_FACT_KEYS,
  type VacancyListFactKey,
  type VacancyTextFactKey,
} from '../vacancy-fact-keys.constants.js';
import { ListValues } from './list-values.js';
import { TextLimiter } from './text-limiter.js';

/** Lists written as a bold heading and `- ` bullets; the other lists are one line. */
const BULLET_LIST_KEYS: ReadonlySet<VacancyListFactKey> =
  new Set<VacancyListFactKey>(['requirements', 'tasks']);

/**
 * One-line lists whose items are short technology names, joined with `, `. Every other one-line
 * list joins its items with `; `, because its items can hold commas.
 */
const SHORT_NAME_LIST_KEYS: ReadonlySet<VacancyListFactKey> =
  new Set<VacancyListFactKey>(['tech']);

/** Lists that lose items to fit the length, first to last. Each loses its last shown item. */
const REMOVAL_ORDER: readonly VacancyListFactKey[] = [
  'other',
  'offer',
  'tasks',
  'advantages',
  'tech',
  'requirements',
];

type TextValues = Map<VacancyTextFactKey, string>;
type Labels = Readonly<Record<keyof VacancyFacts, string>>;

/** One piece of notes: a labelled line, or a bold heading with its bullets. */
type NotesBlock = { readonly bullets: boolean; readonly text: string };

/** A value after trimming and cutting, with the flag that tells whether anything was cut. */
type LimitedValue = { readonly text: string; readonly cut: boolean };

/**
 * Builds the `notes` text of a vacancy from its cleaned facts. The code writes every label,
 * bullet and blank line, so the notes have the same shape for every vacancy.
 */
@Injectable()
export class NotesComposer {
  constructor(private readonly textLimiter: TextLimiter) {}

  /**
   * Builds the notes text: fields in table order, empty fields left out, repeated items
   * dropped, values and lists limited, and whole items removed from the end when the text is
   * still too long. Location, dates and salary are never removed.
   *
   * @param facts - Cleaned facts. Blank text and empty lists mean "not on the page".
   * @param language - Language of the labels.
   * @returns The notes text, or `null` when no fact is left, and whether any fact was shortened.
   */
  compose(facts: VacancyFacts, language: ExtractionLanguage): ComposedNotes {
    const labels = VACANCY_FACT_LABELS[language];
    const texts = this.limitTexts(facts);
    const lists = this.limitLists(facts);
    const removedForLength = this.removeForLength(
      texts.values,
      lists.values,
      labels,
    );
    const blocks = this.buildBlocks(texts.values, lists.values, labels);
    return {
      notes: blocks.length === 0 ? null : this.joinBlocks(blocks),
      shortened:
        texts.shortened ||
        lists.shortened ||
        removedForLength ||
        lists.values.overflowsItemLimit(),
    };
  }

  /** Trims and cuts each text value; a blank value is left out. */
  private limitTexts(facts: VacancyFacts): {
    values: TextValues;
    shortened: boolean;
  } {
    const values: TextValues = new Map();
    let shortened = false;
    for (const key of VACANCY_TEXT_FACT_KEYS) {
      const limited = this.limitValue(
        facts[key] ?? '',
        VACANCY_EXTRACTION_LIMITS.maxNotesValueLength,
      );
      if (limited.text.length > 0) {
        values.set(key, limited.text);
      }
      shortened = shortened || limited.cut;
    }
    return { values, shortened };
  }

  /**
   * Trims and cuts each item, drops blank and repeated items (ignoring case). The item limit is
   * not applied here, because a technology that a requirement names is not shown and does not
   * count against it; see `ListValues.shown`.
   */
  private limitLists(facts: VacancyFacts): {
    values: ListValues;
    shortened: boolean;
  } {
    const items = new Map<VacancyListFactKey, string[]>();
    let shortened = false;
    for (const key of VACANCY_LIST_FACT_KEYS) {
      const limited = facts[key]
        .map((item) =>
          this.limitValue(item, VACANCY_EXTRACTION_LIMITS.maxNotesItemLength),
        )
        .filter((item) => item.text.length > 0);
      items.set(key, this.dropRepeats(limited.map((item) => item.text)));
      shortened = shortened || limited.some((item) => item.cut);
    }
    const namedBy = this.namedTechnologies(items);
    return { values: new ListValues(items, namedBy), shortened };
  }

  /** Trims a value and cuts it at a word boundary when it is longer than the limit. */
  private limitValue(value: string, maxLength: number): LimitedValue {
    const trimmed = value.trim();
    return {
      text: this.textLimiter.cutAtWordBoundary(trimmed, maxLength),
      cut: trimmed.length > maxLength,
    };
  }

  /** Keeps the first of each item, comparing without case. */
  private dropRepeats(items: readonly string[]): string[] {
    const seen = new Set<string>();
    const unique: string[] = [];
    for (const item of items) {
      const key = item.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(item);
      }
    }
    return unique;
  }

  /**
   * For each technology, the requirements that name it as a whole word. Only the requirements
   * that the notes can show are read: the first items of the requirement list, up to the item
   * limit. A requirement past that limit cannot hide a technology.
   *
   * @param items - The cleaned lists, with repeats already dropped.
   * @returns Technology to the set of naming requirements; technologies that no requirement
   * names are left out of the map.
   */
  private namedTechnologies(
    items: ReadonlyMap<VacancyListFactKey, readonly string[]>,
  ): ReadonlyMap<string, ReadonlySet<string>> {
    const requirements = (items.get('requirements') ?? []).slice(
      0,
      VACANCY_EXTRACTION_LIMITS.maxNotesItems,
    );
    const namedBy = new Map<string, ReadonlySet<string>>();
    for (const technology of items.get('tech') ?? []) {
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
   * Removes the last shown item of the first list in REMOVAL_ORDER that still has one, until the
   * text fits. A removed requirement can show a technology again, which then counts as a shown
   * item of its own. The text is rebuilt per removal; the items are few, so this is cheap.
   *
   * @param texts - Text values; not changed.
   * @param lists - Lists; the removed items are taken out of them.
   * @param labels - Labels of the language.
   * @returns True when at least one item was removed.
   */
  private removeForLength(
    texts: TextValues,
    lists: ListValues,
    labels: Labels,
  ): boolean {
    let removed = false;
    while (
      this.joinBlocks(this.buildBlocks(texts, lists, labels)).length >
      VACANCY_EXTRACTION_LIMITS.maxNotesLength
    ) {
      const key = REMOVAL_ORDER.find(
        (listKey) => lists.shown(listKey).length > 0,
      );
      if (key === undefined) {
        break;
      }
      lists.removeLastShown(key);
      removed = true;
    }
    return removed;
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

  /** Builds the blocks of the notes in order: the shown text fields, then the shown lists. */
  private buildBlocks(
    texts: TextValues,
    lists: ListValues,
    labels: Labels,
  ): NotesBlock[] {
    const textBlocks = VACANCY_TEXT_FACT_KEYS.flatMap((key): NotesBlock[] => {
      const value = texts.get(key);
      return value === undefined
        ? []
        : [{ bullets: false, text: `**${labels[key]}:** ${value}` }];
    });
    const listBlocks = VACANCY_LIST_FACT_KEYS.flatMap((key): NotesBlock[] => {
      const items = lists.shown(key);
      return items.length === 0 ? [] : [this.listBlock(key, items, labels)];
    });
    return [...textBlocks, ...listBlocks];
  }

  /**
   * A list as a bullet block, or as one labelled line. The items of a one-line list are joined
   * with `; `, except technology names, which are joined with `, `.
   */
  private listBlock(
    key: VacancyListFactKey,
    items: readonly string[],
    labels: Labels,
  ): NotesBlock {
    if (BULLET_LIST_KEYS.has(key)) {
      const bullets = items.map((item) => `- ${item}`).join('\n');
      return { bullets: true, text: `**${labels[key]}**\n${bullets}` };
    }
    const separator = SHORT_NAME_LIST_KEYS.has(key) ? ', ' : '; ';
    return {
      bullets: false,
      text: `**${labels[key]}:** ${items.join(separator)}`,
    };
  }

  /**
   * Joins the blocks with one line break between two lines, and with a blank line before and
   * after every bullet block. The result has no blank line at the start or the end.
   */
  private joinBlocks(blocks: readonly NotesBlock[]): string {
    return blocks.reduce((notes, block, index) => {
      if (index === 0) {
        return block.text;
      }
      const previous = blocks[index - 1];
      const separator = previous.bullets || block.bullets ? '\n\n' : '\n';
      return `${notes}${separator}${block.text}`;
    }, '');
  }
}
