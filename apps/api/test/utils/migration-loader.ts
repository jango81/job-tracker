import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { MigrationInterface } from 'typeorm';

/** A migration class as TypeORM expects it in the `migrations` option. */
export type MigrationClass = new () => MigrationInterface;

/** Directory of the TypeORM migrations, as TypeScript sources. */
const MIGRATIONS_DIRECTORY = join(
  import.meta.dirname,
  '..',
  '..',
  'src',
  'database',
  'migrations',
);

/**
 * Loads the migration classes from their TypeScript sources. The production options
 * point at compiled `.js` files, which do not exist while Vitest runs the sources.
 */
export class MigrationLoader {
  /** Imports every migration file and returns its exported classes, in file order. */
  async load(): Promise<MigrationClass[]> {
    const files = (await readdir(MIGRATIONS_DIRECTORY))
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
      .toSorted();
    const modules = await Promise.all(
      files.map((file) => this.importModule(join(MIGRATIONS_DIRECTORY, file))),
    );
    return modules.flatMap((module) =>
      Object.values(module).filter(
        (value): value is MigrationClass => typeof value === 'function',
      ),
    );
  }

  /** Imports one module by path and returns its exports. */
  private async importModule(path: string): Promise<object> {
    const module: unknown = await import(pathToFileURL(path).href);
    if (typeof module !== 'object' || module === null) {
      throw new Error(`Migration module ${path} has no exports`);
    }
    return module;
  }
}
