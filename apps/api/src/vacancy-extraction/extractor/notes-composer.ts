import { Injectable } from '@nestjs/common';
import type { ExtractionLanguage } from '../enums/extraction-language.enum.js';
import type { ComposedNotes } from '../interfaces/composed-notes.interface.js';
import type { VacancyFacts } from '../interfaces/vacancy-facts.interface.js';
import {
  VACANCY_EXTRACTION_LIMITS,
  VACANCY_FACT_LABELS,
} from '../vacancy-extraction.constants.js';
import { TextLimiter } from './text-limiter.js';

/** Text fields, in the order the notes write them. */
const TEXT_KEYS = [
  'status',
  'location',
  'employment',
  'salary',
  'published',
  'deadline',
  'startDate',
] as const;

/** List fields, in the order the notes write them. */
const LIST_KEYS = [
  'requirements',
  'tech',
  'advantages',
  'tasks',
  'offer',
  'other',
] as const;

/** Lists written as a bold heading and `- ` bullets; the other lists are one line. */
const BULLET_LIST_KEYS: ReadonlySet<ListKey> = new Set<ListKey>([
  'requirements',
  'tasks',
]);

/** Lists that lose items to fit the length, first to last. Each loses its last shown item. */
const REMOVAL_ORDER: readonly ListKey[] = [
  'other',
  'offer',
  'tasks',
  'advantages',
  'tech',
  'requirements',
];

type TextKey = (typeof TEXT_KEYS)[number];
type ListKey = (typeof LIST_KEYS)[number];
type TextValues = Map<TextKey, string>;
type ListValues = Map<ListKey, string[]>;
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
      shortened: texts.shortened || lists.shortened || removedForLength,
    };
  }

  /** Trims and cuts each text value; a blank value is left out. */
  private limitTexts(facts: VacancyFacts): {
    values: TextValues;
    shortened: boolean;
  } {
    const values: TextValues = new Map();
    let shortened = false;
    for (const key of TEXT_KEYS) {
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

  /** Trims and cuts each item, drops blank and repeated items (ignoring case), keeps the first items only. */
  private limitLists(facts: VacancyFacts): {
    values: ListValues;
    shortened: boolean;
  } {
    const values: ListValues = new Map();
    let shortened = false;
    for (const key of LIST_KEYS) {
      const limited = facts[key]
        .map((item) =>
          this.limitValue(item, VACANCY_EXTRACTION_LIMITS.maxNotesItemLength),
        )
        .filter((item) => item.text.length > 0);
      const unique = this.dropRepeats(limited.map((item) => item.text));
      values.set(key, unique.slice(0, VACANCY_EXTRACTION_LIMITS.maxNotesItems));
      shortened =
        shortened ||
        limited.some((item) => item.cut) ||
        unique.length > VACANCY_EXTRACTION_LIMITS.maxNotesItems;
    }
    return { values, shortened };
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
   * Removes the last shown item of the first list in REMOVAL_ORDER that still has one, until the
   * text fits. A removed requirement can show a technology again, which then counts as a shown
   * item of its own. The text is rebuilt per removal; at most 90 items exist, so this is cheap.
   *
   * @param texts - Text values; not changed.
   * @param lists - Lists; the removed items are taken out of this map.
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
        (listKey) => this.shownItems(listKey, lists).length > 0,
      );
      if (key === undefined) {
        break;
      }
      this.removeLastShownItem(key, lists);
      removed = true;
    }
    return removed;
  }

  /** Takes the last shown item out of a list. The caller ensures that one exists. */
  private removeLastShownItem(key: ListKey, lists: ListValues): void {
    const shown = this.shownItems(key, lists);
    const last = shown[shown.length - 1];
    lists.set(
      key,
      (lists.get(key) ?? []).filter((item) => item !== last),
    );
  }

  /**
   * Items of a list that the notes show. A technology that a requirement names as a whole word
   * is not shown while that requirement is in the list.
   */
  private shownItems(key: ListKey, lists: ListValues): readonly string[] {
    const items = lists.get(key) ?? [];
    if (key !== 'tech') {
      return items;
    }
    const requirements = lists.get('requirements') ?? [];
    return items.filter(
      (technology) =>
        !requirements.some((requirement) =>
          this.namesTechnology(requirement, technology),
        ),
    );
  }

  /**
   * True when the requirement names the technology as a whole word, ignoring case. `C` is not
   * named by `C#` or `C++`, `Java` is not named by `JavaScript`, `Node` is not named by `Node.js`,
   * and `.NET` is not named by `ASP.NET`. The name is escaped before it enters the pattern.
   */
  private namesTechnology(requirement: string, technology: string): boolean {
    const escaped = technology.replace(/[\\^$.*+?()[\]{}|/]/gu, '\\$&');
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}#+]|\\.\\p{L})`,
      'iu',
    );
    return pattern.test(requirement);
  }

  /** Builds the blocks of the notes in order: the shown text fields, then the shown lists. */
  private buildBlocks(
    texts: TextValues,
    lists: ListValues,
    labels: Labels,
  ): NotesBlock[] {
    const textBlocks = TEXT_KEYS.flatMap((key): NotesBlock[] => {
      const value = texts.get(key);
      return value === undefined
        ? []
        : [{ bullets: false, text: `**${labels[key]}:** ${value}` }];
    });
    const listBlocks = LIST_KEYS.flatMap((key): NotesBlock[] => {
      const items = this.shownItems(key, lists);
      return items.length === 0 ? [] : [this.listBlock(key, items, labels)];
    });
    return [...textBlocks, ...listBlocks];
  }

  /** A list as a bullet block, or as one labelled line with the items joined by ", ". */
  private listBlock(
    key: ListKey,
    items: readonly string[],
    labels: Labels,
  ): NotesBlock {
    if (BULLET_LIST_KEYS.has(key)) {
      const bullets = items.map((item) => `- ${item}`).join('\n');
      return { bullets: true, text: `**${labels[key]}**\n${bullets}` };
    }
    return { bullets: false, text: `**${labels[key]}:** ${items.join(', ')}` };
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
