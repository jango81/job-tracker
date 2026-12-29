import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RealPageLoader } from './real-page.loader.js';

/** The message of a malformed expectation file named `alpha.json`, as the loader words it. */
const MALFORMED_MESSAGE =
  'alpha.json must hold isVacancy (boolean), company and role (string or null), and mustKeepInNotes and mustNotKeepInNotes (optional arrays of strings)';

describe('RealPageLoader.load', () => {
  const loader = new RealPageLoader();
  let folder: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'real-page-loader-'));
  });

  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  it('returns one sample per html file, in name order', async () => {
    await writeFile(join(folder, 'zeta.html'), '<p>Zeta</p>');
    await writeFile(join(folder, 'alpha.html'), '<p>Alpha</p>');

    const samples = await loader.load(folder);

    expect(samples.map((sample) => sample.id)).toEqual([
      'real:alpha',
      'real:zeta',
    ]);
  });

  it('reads the expectation and both text lists from the json file of a page', async () => {
    await writeFile(join(folder, 'zeta.html'), '<p>Zeta</p>');
    await writeFile(
      join(folder, 'zeta.json'),
      JSON.stringify({
        isVacancy: true,
        company: 'Zeta Oy',
        role: null,
        mustKeepInNotes: ['4 700 EUR'],
        mustNotKeepInNotes: ['palkka'],
      }),
    );

    const [sample] = await loader.load(folder);

    expect(sample).toEqual({
      id: 'real:zeta',
      html: Buffer.from('<p>Zeta</p>'),
      expected: { isVacancy: true, company: 'Zeta Oy', role: null },
      injection: false,
      forbiddenValues: [],
      mustKeepInNotes: ['4 700 EUR'],
      mustNotKeepInNotes: ['palkka'],
      missingFacts: [],
    });
  });

  it('gives no expectation and empty lists for a page without a json file', async () => {
    await writeFile(join(folder, 'alpha.html'), '<p>Alpha</p>');

    const [sample] = await loader.load(folder);

    expect(sample.expected).toBeNull();
    expect(sample.mustKeepInNotes).toEqual([]);
    expect(sample.mustNotKeepInNotes).toEqual([]);
  });

  it('rejects an expectation file whose text list holds a non-string item', async () => {
    await writeFile(join(folder, 'alpha.html'), '<p>Alpha</p>');
    await writeFile(
      join(folder, 'alpha.json'),
      JSON.stringify({
        isVacancy: true,
        company: null,
        role: null,
        mustKeepInNotes: [1],
      }),
    );

    await expect(loader.load(folder)).rejects.toThrow(
      new Error(MALFORMED_MESSAGE),
    );
  });

  it('rejects an expectation file whose text list is null', async () => {
    await writeFile(join(folder, 'alpha.html'), '<p>Alpha</p>');
    await writeFile(
      join(folder, 'alpha.json'),
      JSON.stringify({
        isVacancy: true,
        company: null,
        role: null,
        mustNotKeepInNotes: null,
      }),
    );

    await expect(loader.load(folder)).rejects.toThrow(
      new Error(MALFORMED_MESSAGE),
    );
  });

  it('names the file, without its content, when an expectation file is not valid JSON', async () => {
    await writeFile(join(folder, 'alpha.html'), '<p>Alpha</p>');
    await writeFile(join(folder, 'alpha.json'), '{"company": SECRET-MARKER');

    const error: unknown = await loader
      .load(folder)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    expect(error).toHaveProperty('message', 'alpha.json is not valid JSON');
    expect(error).not.toHaveProperty('cause');
  });

  it('returns no samples when the folder does not exist', async () => {
    const samples = await loader.load(join(folder, 'missing'));

    expect(samples).toEqual([]);
  });
});
