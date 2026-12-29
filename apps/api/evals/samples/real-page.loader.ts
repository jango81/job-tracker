import { readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type {
  EvalExpectation,
  EvalSample,
} from '../interfaces/eval-sample.interface.js';

/** Contents of a real page's `<name>.json`: the expectation and the optional text lists. */
interface RealPageFile {
  readonly expectation: EvalExpectation;
  readonly mustKeepInNotes: readonly string[];
  readonly mustNotKeepInNotes: readonly string[];
}

/**
 * Loads the real pages of the eval: each `<name>.html` with an optional `<name>.json` of
 * expected values. The folder is ignored by git, so the pages never reach the repository.
 */
export class RealPageLoader {
  /**
   * @param directory - Folder with the pages. A missing folder holds no samples.
   * @returns One sample per `.html` file, in name order.
   * @throws Error naming the file (never its content) when an expectation file is malformed.
   */
  async load(directory: string): Promise<EvalSample[]> {
    const names = await this.listFiles(directory);
    const htmlNames = names.filter((name) => name.endsWith('.html')).toSorted();
    return Promise.all(htmlNames.map((name) => this.loadOne(directory, name)));
  }

  private async loadOne(
    directory: string,
    fileName: string,
  ): Promise<EvalSample> {
    const id = basename(fileName, '.html');
    const file = await this.readFile(directory, id);
    return {
      id: `real:${id}`,
      source: 'real',
      html: await readFile(join(directory, fileName)),
      expected: file?.expectation ?? null,
      injection: false,
      forbiddenValues: [],
      mustKeepInNotes: file?.mustKeepInNotes ?? [],
      mustNotKeepInNotes: file?.mustNotKeepInNotes ?? [],
      missingFacts: [],
    };
  }

  /** Reads `<id>.json`; `null` when the file does not exist. */
  private async readFile(
    directory: string,
    id: string,
  ): Promise<RealPageFile | null> {
    let text: string;
    try {
      text = await readFile(join(directory, `${id}.json`), 'utf8');
    } catch (error: unknown) {
      if (this.isNotFound(error)) {
        return null;
      }
      throw error;
    }
    const data: unknown = JSON.parse(text);
    if (!this.isExpectation(data)) {
      throw new Error(
        `${id}.json must hold isVacancy (boolean), company and role (string or null), and mustKeepInNotes and mustNotKeepInNotes (optional arrays of strings)`,
      );
    }
    return {
      expectation: {
        isVacancy: data.isVacancy,
        company: data.company,
        role: data.role,
      },
      mustKeepInNotes: this.listOf(data, 'mustKeepInNotes'),
      mustNotKeepInNotes: this.listOf(data, 'mustNotKeepInNotes'),
    };
  }

  private async listFiles(directory: string): Promise<string[]> {
    try {
      return await readdir(directory);
    } catch (error: unknown) {
      if (this.isNotFound(error)) {
        return [];
      }
      throw error;
    }
  }

  private isNotFound(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      Reflect.get(error, 'code') === 'ENOENT'
    );
  }

  /** `true` for a string or `null`. */
  private isTextOrNull(field: unknown): boolean {
    return field === null || typeof field === 'string';
  }

  /** `true` when the optional text list `field`, if present, is an array of strings. */
  private isTextListOrAbsent(value: object, field: string): boolean {
    const list: unknown = Reflect.get(value, field);
    return (
      list === undefined ||
      (Array.isArray(list) && list.every((item) => typeof item === 'string'))
    );
  }

  private isExpectation(
    value: unknown,
  ): value is Record<string, unknown> & EvalExpectation {
    if (typeof value !== 'object' || value === null) {
      return false;
    }
    return (
      typeof Reflect.get(value, 'isVacancy') === 'boolean' &&
      this.isTextOrNull(Reflect.get(value, 'company')) &&
      this.isTextOrNull(Reflect.get(value, 'role')) &&
      this.isTextListOrAbsent(value, 'mustKeepInNotes') &&
      this.isTextListOrAbsent(value, 'mustNotKeepInNotes')
    );
  }

  /** The text list `field` of a validated file; an absent field means none. */
  private listOf(value: object, field: string): string[] {
    const list: unknown = Reflect.get(value, field);
    return Array.isArray(list)
      ? list.filter((item): item is string => typeof item === 'string')
      : [];
  }
}
