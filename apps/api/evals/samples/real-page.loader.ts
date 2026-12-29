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
    const file = this.parseFile(this.parseJson(id, text));
    if (file === null) {
      throw new Error(
        `${id}.json must hold isVacancy (boolean), company and role (string or null), and mustKeepInNotes and mustNotKeepInNotes (optional arrays of strings)`,
      );
    }
    return file;
  }

  /**
   * @param id - Name of the page, used in the message.
   * @param text - Content of the expectation file.
   * @returns The parsed content.
   * @throws Error naming the file. It has no `cause` and never quotes the content.
   */
  private parseJson(id: string, text: string): unknown {
    try {
      return JSON.parse(text);
    } catch {
      // No `cause`: the SyntaxError message quotes the file content, which must never reach an error.
      throw new Error(`${id}.json is not valid JSON`);
    }
  }

  /**
   * @param data - The parsed content of an expectation file.
   * @returns The expectation and the text lists, or `null` when a field has another type.
   */
  private parseFile(data: unknown): RealPageFile | null {
    if (typeof data !== 'object' || data === null) {
      return null;
    }
    const isVacancy: unknown = Reflect.get(data, 'isVacancy');
    const company: unknown = Reflect.get(data, 'company');
    const role: unknown = Reflect.get(data, 'role');
    const mustKeepInNotes = this.textListOf(data, 'mustKeepInNotes');
    const mustNotKeepInNotes = this.textListOf(data, 'mustNotKeepInNotes');
    if (
      typeof isVacancy !== 'boolean' ||
      !this.isTextOrNull(company) ||
      !this.isTextOrNull(role) ||
      mustKeepInNotes === null ||
      mustNotKeepInNotes === null
    ) {
      return null;
    }
    return {
      expectation: { isVacancy, company, role },
      mustKeepInNotes,
      mustNotKeepInNotes,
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
  private isTextOrNull(field: unknown): field is string | null {
    return field === null || typeof field === 'string';
  }

  /**
   * @returns The texts of the optional list `field`: none when it is absent, `null` when it is
   * not an array of strings.
   */
  private textListOf(value: object, field: string): string[] | null {
    const list: unknown = Reflect.get(value, field);
    if (list === undefined) {
      return [];
    }
    if (!Array.isArray(list)) {
      return null;
    }
    const texts = list.filter(
      (item): item is string => typeof item === 'string',
    );
    return texts.length === list.length ? texts : null;
  }
}
