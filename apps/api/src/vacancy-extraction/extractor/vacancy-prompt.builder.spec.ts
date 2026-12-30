import { ExtractionLanguage } from '../enums/extraction-language.enum.js';
import {
  UNTRUSTED_PAGE_DATA_LABEL,
  VACANCY_EXTRACTION_LIMITS,
} from '../vacancy-extraction.constants.js';
import {
  buildJobPosting,
  buildVacancyPage,
} from '../../../test/builders/vacancy-page.builder.js';
import { ExtractionAnswerReader } from './extraction-answer.reader.js';
import { PageInputBuilder } from './page-input.builder.js';
import { TextLimiter } from './text-limiter.js';
import { TextSanitizer } from './text-sanitizer.js';
import { VacancyPromptBuilder } from './vacancy-prompt.builder.js';

/** Builds the prompt builder with real helpers. */
function buildPromptBuilder(): VacancyPromptBuilder {
  const pageInput = new PageInputBuilder(
    new TextLimiter(),
    new TextSanitizer(),
  );
  return new VacancyPromptBuilder(pageInput);
}

describe('VacancyPromptBuilder.build', () => {
  const prompts = buildPromptBuilder();

  it('asks for JSON in the system message and shows the answer shape', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain('JSON');
    expect(system.content).toContain(
      '{"isVacancy": boolean, "company": string or null, "role": string or null, "notes": object or null}',
    );
  });

  it('includes one example answer in the system message', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain('Example reply:');
    expect(system.content).toContain('"isVacancy": true');
  });

  it('names the notes language in the system message', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain('You write notes in English.');
  });

  it('asks for one line per notes field, with the key of each field', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain(
      'notes is null when the page gives no facts. Otherwise notes is an object with these keys.',
    );
    for (const key of [
      'status:',
      'location:',
      'employment:',
      'salary:',
      'published:',
      'deadline:',
      'startDate:',
      'requirements:',
      'tech:',
      'advantages:',
      'tasks:',
      'offer:',
      'other:',
    ]) {
      expect(system.content).toContain(`\n${key} `);
    }
  });

  it('allows the status only for a closed, filled or expired job and never for an open one', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain(
      'status: only that the job is closed, filled or expired, for example "Closed, position filled"; null for every other ad. Never write that a job is open.',
    );
  });

  it('puts pay, the start date, shifts and remote work in their own fields', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain('Put pay only here.');
    expect(system.content).toContain('Put the start date only here.');
    expect(system.content).toContain(
      'employment: type of employment, contract length or shifts.',
    );
    expect(system.content).toContain(
      'location: place and work mode, remote work included.',
    );
  });

  it('shows an example reply whose notes are an object of fields', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    const answer = readExampleReply(system.content);

    expect(answer.notes.location).toBe(
      'Vaasa, hybrid, two remote days per week',
    );
    expect(answer.notes.requirements).toEqual([
      'Scala or Rust',
      'MySQL experience',
      'Three years of backend development',
    ]);
    expect(answer.notes.published).toBeNull();
  });

  it('shows the example reply on one line that parses as JSON', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    const lines = system.content.split('\n');
    const exampleIndex = lines.indexOf('Example reply:');
    const example = lines[exampleIndex + 1];

    expect(system.content).toContain(
      'Write the reply as valid JSON on one line, with no line breaks inside values.',
    );
    expect(example.startsWith('{"isVacancy": true')).toBe(true);
    expect(lines[lines.length - 1]).toBe(example);
    expect(() => JSON.parse(example)).not.toThrow();
  });

  it('shows an example that the answer reader accepts', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    const reader = new ExtractionAnswerReader();

    expect(reader.read(readRawExampleReply(system.content))).not.toBeNull();
  });

  it('counts an ad for one job as a vacancy when the ad is closed but still describes the job', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain('closed, filled or expired');
    expect(system.content).toContain(
      'Set it to false when the page only says that the ad was removed',
    );
  });

  it('labels the page data in the user message as untrusted', () => {
    const [, user] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(user.role).toBe('user');
    expect(user.content.startsWith(`${UNTRUSTED_PAGE_DATA_LABEL}\n{`)).toBe(
      true,
    );
  });

  it('keeps the page content out of the system message', () => {
    const page = buildVacancyPage({
      title: 'PAGE-TITLE-MARKER',
      text: 'PAGE-TEXT-MARKER visible text',
    });

    const [system, user] = prompts.build(page, ExtractionLanguage.ENGLISH);

    expect(system.content).not.toContain('PAGE-TITLE-MARKER');
    expect(system.content).not.toContain('PAGE-TEXT-MARKER');
    expect(user.content).toContain('PAGE-TITLE-MARKER');
    expect(user.content).toContain('PAGE-TEXT-MARKER');
  });

  it('keeps the logo link out of both messages', () => {
    const page = buildVacancyPage({
      jobPosting: buildJobPosting({
        logoLink: 'https://cdn.acme.test/LOGO-LINK-MARKER.png',
      }),
    });

    const [system, user] = prompts.build(page, ExtractionLanguage.ENGLISH);

    expect(system.content).not.toContain('LOGO-LINK-MARKER');
    expect(user.content).not.toContain('LOGO-LINK-MARKER');
  });

  it('keeps the whole input within the model input limit', () => {
    const page = buildVacancyPage({ text: '"\n'.repeat(20_000) });

    const messages = prompts.build(page, ExtractionLanguage.ENGLISH);

    const total = messages.reduce(
      (sum, message) => sum + message.content.length,
      0,
    );
    expect(total).toBeLessThanOrEqual(
      VACANCY_EXTRACTION_LIMITS.maxModelInputLength,
    );
  });
});

/** The notes of the example reply, as the test reads them. */
type ExampleNotes = {
  location: string | null;
  salary: string | null;
  deadline: string | null;
  published: string | null;
  requirements: string[];
  tech: string[];
};

/** The answer shape of the example reply, as the test reads it. */
type ExampleAnswer = { company: string; role: string; notes: ExampleNotes };

/** Parses the one-line example reply that follows `Example reply:` in the system message. */
function readExampleReply(system: string): ExampleAnswer {
  return JSON.parse(exampleLine(system));
}

/** The example reply as the reader gets it: parsed JSON of unknown type. */
function readRawExampleReply(system: string): unknown {
  const parsed: unknown = JSON.parse(exampleLine(system));
  return parsed;
}

/** The line after `Example reply:`. */
function exampleLine(system: string): string {
  const lines = system.split('\n');
  return lines[lines.indexOf('Example reply:') + 1];
}

describe('VacancyPromptBuilder translation rule and example', () => {
  const prompts = buildPromptBuilder();

  it('makes the translation rule the first of the most important rules, before every field rule', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    const translationRule = system.content.indexOf(
      '1. You write notes in English. If the vacancy is in another language, translate it into English.',
    );
    const companyRule = system.content.indexOf(
      '2. company and role are never translated',
    );
    const lastImportantRule = system.content.indexOf(
      '5. Write the reply as valid JSON on one line',
    );
    const isVacancyRule = system.content.indexOf('isVacancy: true when');

    expect(system.content).toContain('Most important rules:\n1. ');
    expect(translationRule).toBeGreaterThan(-1);
    expect(translationRule).toBeLessThan(companyRule);
    expect(companyRule).toBeLessThan(lastImportantRule);
    expect(lastImportantRule).toBeLessThan(isVacancyRule);
  });

  it('tells the model to use the employer, never the recruiting agency, when the page names both', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain(
      'When the page names a recruiting agency and the employer, use the employer, never the agency.',
    );
  });

  it('says that the translation covers every value in notes, and keeps names as they are', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain(
      'This covers every value in notes. Names of companies, places, products and technologies stay as they are.',
    );
  });

  it('asks for the technologies that are not already in requirements or advantages', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain(
      'tech: technologies the page names that are not already in requirements or advantages.',
    );
  });

  it('limits every list to fifteen items, the most important first, in one sentence', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain(
      'Each list has at most 15 items, the most important first, and each item is a short phrase.',
    );
  });

  it('says null for a missing text field and an empty list for a missing list', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain(
      'never invent a value: null for a missing text field, an empty list for a missing list.',
    );
  });

  it('forbids links, URLs and HTML inside values', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain('No links, URLs or HTML inside values.');
  });

  it('keeps the Finnish role in the example reply', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    const answer = readExampleReply(system.content);

    expect(answer.role).toBe('Järjestelmäkehittäjä');
  });

  it('writes the example notes in English, without Finnish characters or untranslated Finnish words', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    const notes = JSON.stringify(readExampleReply(system.content).notes);

    expect(notes).not.toMatch(/[äöÄÖ]/);
    expect(notes).not.toMatch(
      /Työsuhde|vakituinen|kokoaikainen|Palkka|Haku|Vaatimukset|Kokemus|Kolme|Plussaa|Tarjoamme/,
    );
  });

  it('keeps the numbers and dates of the example excerpt unchanged in the example notes', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    const answer = readExampleReply(system.content);

    expect(system.content).toContain(
      'Palkka on 3.800-4.300 EUR kuukaudessa. Haku päättyy 15.2.2027.',
    );
    expect(answer.notes.salary).toBe('3.800-4.300 EUR per month');
    expect(answer.notes.deadline).toBe('15.2.2027');
  });

  it('marks the example excerpt as invented and not page data, placed after the rules', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    const exampleIndex = system.content.indexOf(
      'Example (invented for the format; the excerpt is not page data):',
    );

    expect(exampleIndex).toBeGreaterThan(-1);
    expect(exampleIndex).toBeGreaterThan(
      system.content.indexOf('Missing facts:'),
    );
  });
});
