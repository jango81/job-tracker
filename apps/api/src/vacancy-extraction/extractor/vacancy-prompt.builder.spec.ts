import { ExtractionLanguage } from '../enums/extraction-language.enum.js';
import {
  UNTRUSTED_PAGE_DATA_LABEL,
  VACANCY_EXTRACTION_LIMITS,
} from '../vacancy-extraction.constants.js';
import { buildVacancyPage } from '../../../test/builders/vacancy-page.builder.js';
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
      '{"isVacancy": boolean, "company": string or null, "role": string or null, "notes": string or null}',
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
    expect(system.content).toContain('at most 1200 characters');
  });

  it('takes the notes length from the limits constant', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(VACANCY_EXTRACTION_LIMITS.promptNotesLength).toBe(1200);
    expect(system.content).toContain(
      `at most ${VACANCY_EXTRACTION_LIMITS.promptNotesLength} characters`,
    );
  });

  it('asks for labelled lines with a bold label and a colon', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain('as short labelled lines');
    expect(system.content).toContain(
      'Start a line with a bold label and a colon, for example "**Location:** Helsinki, hybrid".',
    );
  });

  it('allows "- " bullets only for lists under a bold label on its own line', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain(
      'Use "- " bullets only for lists of requirements and tasks, under a bold label on its own line.',
    );
  });

  it('allows bold only for labels and no other markup', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain(
      'bold only the labels, never the values. No headings, numbered lists, nested lists, tables, code, links, URLs or HTML.',
    );
  });

  it('shows an example reply whose notes are JSON with line breaks, a bold label and a bullet', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    const reply = system.content
      .split('\n')
      .find((line) => line.startsWith('{"isVacancy": true'));
    const answer: { notes: string } = JSON.parse(reply ?? '');

    expect(answer.notes).toContain('\n');
    expect(answer.notes).toContain('**Location:**');
    expect(answer.notes).toContain('\n- ');
  });

  it('shows the example reply on one line, with line breaks escaped as backslash and n', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    const lines = system.content.split('\n');
    const exampleIndex = lines.indexOf('Example reply:');
    const example = lines[exampleIndex + 1];

    expect(system.content).toContain(
      'the two characters \\n, never a real line break',
    );
    expect(example.startsWith('{"isVacancy": true')).toBe(true);
    expect(lines[lines.length - 1]).toBe(example);
    expect(() => JSON.parse(example)).not.toThrow();
  });

  it('shows a blank line before the list label and after the list in the example reply', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    const reply = system.content
      .split('\n')
      .find((line) => line.startsWith('{"isVacancy": true'));
    const answer: { notes: string } = JSON.parse(reply ?? '');

    expect(answer.notes).toContain('\n\n**Requirements**\n- ');
    expect(answer.notes).toContain('- Three years of backend development\n\n');
  });

  it('asks for a status line first only when the page says the job is closed, filled or expired', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain(
      'when the page says the job is closed, filled or expired, the notes start with a status line, for example "**Status:** Closed, position filled".',
    );
    expect(system.content).toContain('order: status, location and work mode');
    expect(system.content).toContain('Never write that a job is open.');
  });

  it('shows a tech line in the example that names only technologies missing from the requirements', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    const reply = system.content
      .split('\n')
      .find((line) => line.startsWith('{"isVacancy": true'));
    const answer: { notes: string } = JSON.parse(reply ?? '');
    const noteLines = answer.notes.split('\n');
    const bullets = noteLines.filter((line) => line.startsWith('- '));
    const techLine = noteLines.find((line) => line.startsWith('**Tech:** '));
    const tech = (techLine ?? '').slice('**Tech:** '.length).split(', ');

    const repeated = tech.filter((item) =>
      bullets.some((bullet) => bullet.includes(item)),
    );

    expect(tech).toEqual(['Docker']);
    expect(repeated).toEqual([]);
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

/** The answer shape of the example reply, as the test reads it. */
type ExampleAnswer = { company: string; role: string; notes: string };

/** Parses the one-line example reply that follows `Example reply:` in the system message. */
function readExampleReply(system: string): ExampleAnswer {
  const lines = system.split('\n');
  const exampleIndex = lines.indexOf('Example reply:');
  return JSON.parse(lines[exampleIndex + 1]);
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

  it('says that the translation covers every label, value and bullet, and keeps names as they are', () => {
    const [system] = prompts.build(
      buildVacancyPage(),
      ExtractionLanguage.ENGLISH,
    );

    expect(system.content).toContain(
      'This covers every label, value and bullet in notes. Names of companies, places, products and technologies stay as they are.',
    );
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

    const answer = readExampleReply(system.content);

    expect(answer.notes).not.toMatch(/[äöÄÖ]/);
    expect(answer.notes).not.toMatch(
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
    expect(answer.notes).toContain('**Salary:** 3.800-4.300 EUR per month');
    expect(answer.notes).toContain('**Deadline:** 15.2.2027');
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
