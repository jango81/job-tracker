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
    const fitted = this.fit(texts.values, lists.values, labels);
    return {
      // The text is empty only when no block is left, because every block has a label or a bullet.
      notes: fitted.notes === '' ? null : fitted.notes,
      shortened:
        texts.shortened ||
        lists.shortened ||
        fitted.removed ||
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
    const items = new Map<VacancyListFactKey, readonly string[]>();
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
    return { values: new ListValues(items), shortened };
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
   * item of its own. The text is rebuilt after each removal, and the last built text is returned,
   * so nothing is built twice.
   *
   * @param texts - Text values; not changed.
   * @param lists - Lists; the removed items are taken out of them.
   * @param labels - Labels of the language.
   * @returns The notes text, empty when no block is left, and whether at least one item was
   * removed.
   */
  private fit(
    texts: TextValues,
    lists: ListValues,
    labels: Labels,
  ): { notes: string; removed: boolean } {
    let notes = this.joinBlocks(this.buildBlocks(texts, lists, labels));
    let removed = false;
    while (notes.length > VACANCY_EXTRACTION_LIMITS.maxNotesLength) {
      const key = REMOVAL_ORDER.find(
        (listKey) => lists.shown(listKey).length > 0,
      );
      if (key === undefined) {
        break;
      }
      lists.removeLastShown(key);
      removed = true;
      notes = this.joinBlocks(this.buildBlocks(texts, lists, labels));
    }
    return { notes, removed };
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
   * with `; `, except technology names, which are joined with `, `. Technology names are short,
   * while the items of every other one-line list can hold commas.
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
    const separator = key === 'tech' ? ', ' : '; ';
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
