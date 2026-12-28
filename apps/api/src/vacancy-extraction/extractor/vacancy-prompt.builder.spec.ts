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

    expect(system.content).toContain(
      'plain text in English, at most 800 characters',
    );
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
