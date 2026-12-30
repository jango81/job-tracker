import { TextNormalizer } from '@/common/utils/text-normalizer.js';
import { CreateApplicationDto } from '@/applications/dto/create-application.dto.js';
import { FakeLlmClient, HANG } from '../../test/doubles/fake-llm-client.js';
import { RecordingExtractionProgress } from '../../test/doubles/recording-extraction-progress.js';
import {
  buildJobPosting,
  buildVacancyPage,
} from '../../test/builders/vacancy-page.builder.js';
import { DtoValidator } from '../../test/utils/dto-validator.js';
import { LlmClientErrorReason } from '@/llm/enums/llm-client-error-reason.enum.js';
import { LlmClientError } from '@/llm/llm-client.error.js';
import type { LlmJsonResult } from '@/llm/interfaces/llm-json-result.interface.js';
import type { LlmTokenUsage } from '@/llm/interfaces/llm-token-usage.interface.js';
import { ExtractionAnswerReader } from './extractor/extraction-answer.reader.js';
import { DraftCleaner } from './extractor/draft-cleaner.js';
import { DraftGrounder } from './extractor/draft-grounder.js';
import { NotesComposer } from './extractor/notes-composer.js';
import { PageInputBuilder } from './extractor/page-input.builder.js';
import { TextLimiter } from './extractor/text-limiter.js';
import { TextSanitizer } from './extractor/text-sanitizer.js';
import { VacancyPromptBuilder } from './extractor/vacancy-prompt.builder.js';
import { ExtractionLanguage } from './enums/extraction-language.enum.js';
import { VacancyExtractionFailureReason } from './enums/vacancy-extraction-failure-reason.enum.js';
import { VacancyExtractionError } from './exceptions/vacancy-extraction.error.js';
import { VacancyExtractor } from './vacancy-extractor.js';
import {
  UNTRUSTED_PAGE_DATA_LABEL,
  VACANCY_EXTRACTION_LIMITS,
} from './vacancy-extraction.constants.js';
import type { LlmMessage } from '@/llm/interfaces/llm-message.interface.js';
import type { VacancyPage } from './interfaces/vacancy-page.interface.js';

/** Usage of an attempt in the default test replies. */
const USAGE: LlmTokenUsage = { inputTokens: 100, outputTokens: 20 };

/** Facts of the default test page: only a location. */
const VACANCY_NOTES = {
  status: null,
  location: 'Helsinki, hybrid work.',
  employment: null,
  salary: null,
  published: null,
  deadline: null,
  startDate: null,
  requirements: [],
  tech: [],
  advantages: [],
  tasks: [],
  offer: [],
  other: [],
};

/** A valid model answer for the default test page. */
const VACANCY_ANSWER = {
  isVacancy: true,
  company: 'Acme Oy',
  role: 'Backend Developer',
  notes: VACANCY_NOTES,
};

/** Builds a model reply whose content is `content`. */
function reply(
  content: unknown,
  usage: LlmTokenUsage | null = USAGE,
): LlmJsonResult {
  return { content, usage };
}

/** Builds the extractor with real helpers and the given LLM double. */
function buildExtractor(llm: FakeLlmClient): VacancyExtractor {
  const limiter = new TextLimiter();
  const sanitizer = new TextSanitizer();
  const pageInput = new PageInputBuilder(limiter, sanitizer);
  return new VacancyExtractor(
    llm,
    new VacancyPromptBuilder(pageInput),
    new ExtractionAnswerReader(),
    new DraftGrounder(new TextNormalizer()),
    new DraftCleaner(limiter, sanitizer),
    new NotesComposer(limiter),
  );
}

/** The page data a user message carries: the JSON after the untrusted-data label. */
function pageDataOf(message: LlmMessage): unknown {
  const json = message.content.slice(UNTRUSTED_PAGE_DATA_LABEL.length + 1);
  const data: unknown = JSON.parse(json);
  return data;
}

/** Sum of the lengths of every message content sent in one call. */
function totalInputLength(messages: readonly LlmMessage[]): number {
  return messages.reduce((sum, message) => sum + message.content.length, 0);
}

describe('VacancyExtractor', () => {
  let llm: FakeLlmClient;
  let extractor: VacancyExtractor;
  const signal = new AbortController().signal;
  let progress: RecordingExtractionProgress;

  beforeEach(() => {
    progress = new RecordingExtractionProgress();
    llm = new FakeLlmClient();
    extractor = buildExtractor(llm);
  });

  describe('VacancyExtractor.hasEnoughContent', () => {
    it('is false for 199 characters of text and no JobPosting', () => {
      const page = buildVacancyPage({ text: 'a'.repeat(199) });

      expect(extractor.hasEnoughContent(page)).toBe(false);
    });

    it('is true for exactly 200 characters of text', () => {
      const page = buildVacancyPage({ text: 'a'.repeat(200) });

      expect(extractor.hasEnoughContent(page)).toBe(true);
    });

    it('ignores whitespace around the text when counting', () => {
      const page = buildVacancyPage({ text: `   ${'a'.repeat(197)}   ` });

      expect(extractor.hasEnoughContent(page)).toBe(false);
    });

    it('is true for a JobPosting even when the text is empty', () => {
      const page = buildVacancyPage({
        text: '',
        jobPosting: buildJobPosting(),
      });

      expect(extractor.hasEnoughContent(page)).toBe(true);
    });
  });

  describe('VacancyExtractor.extract result', () => {
    it('returns the draft of a vacancy answer', async () => {
      llm.queue(reply(VACANCY_ANSWER));

      const result = await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result).toEqual({
        company: 'Acme Oy',
        role: 'Backend Developer',
        notes: '**Location:** Helsinki, hybrid work.',
        notesShortened: false,
      });
      expect(progress.attempts).toBe(1);
      expect(progress.usages).toEqual([USAGE]);
    });

    it('returns a null draft when the model says the page is not one vacancy', async () => {
      llm.queue(reply({ ...VACANCY_ANSWER, isVacancy: false }));

      const result = await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result).toBeNull();
      expect(progress.attempts).toBe(1);
    });

    it('returns a null draft when neither company nor role is found', async () => {
      llm.queue(
        reply({ ...VACANCY_ANSWER, company: 'Invented Ltd', role: 'Pilot' }),
      );

      const result = await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result).toBeNull();
    });

    it('keeps a null company as null and returns the role when only the role is found', async () => {
      llm.queue(reply({ ...VACANCY_ANSWER, company: null }));

      const result = await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result).toEqual({
        company: null,
        role: 'Backend Developer',
        notes: '**Location:** Helsinki, hybrid work.',
        notesShortened: false,
      });
    });

    it('keeps null notes as null', async () => {
      llm.queue(reply({ ...VACANCY_ANSWER, notes: null }));

      const result = await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result).toMatchObject({ notes: null });
    });

    it('produces a draft that passes the CreateApplicationDto validation', async () => {
      llm.queue(
        reply({
          ...VACANCY_ANSWER,
          notes: {
            ...VACANCY_NOTES,
            location: 'Helsinki.\u202E <b>bold</b> https://evil.example/x',
          },
        }),
      );
      const validator = new DtoValidator();

      const result = await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(
        await validator.invalidProperties(CreateApplicationDto, {
          company: result?.company,
          role: result?.role,
          notes: result?.notes,
        }),
      ).toEqual([]);
    });
  });

  describe('VacancyExtractor.extract retries', () => {
    it('retries once when the first answer has an invalid shape', async () => {
      llm.queue(
        reply({ ...VACANCY_ANSWER, isVacancy: 'yes' }),
        reply(VACANCY_ANSWER),
      );

      const result = await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(progress.attempts).toBe(2);
      expect(result).toMatchObject({ company: 'Acme Oy' });
    });

    it('retries once when the first call fails with invalid-response', async () => {
      llm.queue(
        new LlmClientError(LlmClientErrorReason.INVALID_RESPONSE),
        reply(VACANCY_ANSWER),
      );

      const result = await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(progress.attempts).toBe(2);
    });

    it('gives up after the second invalid answer without a third call', async () => {
      llm.queue(
        reply({ isVacancy: true }),
        reply({ isVacancy: true }),
        reply(VACANCY_ANSWER),
      );

      const extraction = extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      await expect(extraction).rejects.toMatchObject({
        reason: VacancyExtractionFailureReason.INVALID_ANSWER,
        llmError: null,
      });
      expect(progress.attempts).toBe(2);
      expect(llm.requests).toHaveLength(2);
    });

    it('gives up after the second invalid-response without a third call', async () => {
      llm.queue(
        new LlmClientError(LlmClientErrorReason.INVALID_RESPONSE),
        new LlmClientError(LlmClientErrorReason.INVALID_RESPONSE),
      );

      const extraction = extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      await expect(extraction).rejects.toMatchObject({
        reason: VacancyExtractionFailureReason.MODEL_ERROR,
        llmError: { reason: LlmClientErrorReason.INVALID_RESPONSE },
      });
      expect(progress.attempts).toBe(2);
      expect(llm.requests).toHaveLength(2);
    });

    it.each([
      ['not-configured', LlmClientErrorReason.NOT_CONFIGURED],
      ['timeout', LlmClientErrorReason.TIMEOUT],
      ['network', LlmClientErrorReason.NETWORK],
      ['http-status', LlmClientErrorReason.HTTP_STATUS],
    ])('does not retry a %s failure', async (_case, failureReason) => {
      llm.queue(new LlmClientError(failureReason), reply(VACANCY_ANSWER));

      const extraction = extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      await expect(extraction).rejects.toMatchObject({
        reason: VacancyExtractionFailureReason.MODEL_ERROR,
        llmError: { reason: failureReason },
      });
      expect(progress.attempts).toBe(1);
      expect(llm.requests).toHaveLength(1);
    });

    it('passes an error that is not from the model through unchanged and does not retry it', async () => {
      const failure = new Error('unexpected');
      llm.queue(failure, reply(VACANCY_ANSWER));

      const extraction = extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      await expect(extraction).rejects.toBe(failure);
      expect(llm.requests).toHaveLength(1);
    });
  });

  describe('VacancyExtractor.extract token usage', () => {
    it('reports the usage of both attempts, in order', async () => {
      llm.queue(
        reply({ isVacancy: true }, { inputTokens: 10, outputTokens: 4 }),
        reply(VACANCY_ANSWER, { inputTokens: 12, outputTokens: 6 }),
      );

      await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(progress.usages).toEqual([
        { inputTokens: 10, outputTokens: 4 },
        { inputTokens: 12, outputTokens: 6 },
      ]);
    });

    it('reports the usage of failed attempts before the error is thrown', async () => {
      llm.queue(
        new LlmClientError(LlmClientErrorReason.INVALID_RESPONSE, {
          usage: { inputTokens: 10, outputTokens: 4 },
        }),
        new LlmClientError(LlmClientErrorReason.INVALID_RESPONSE, {
          usage: { inputTokens: 11, outputTokens: 5 },
        }),
      );

      const extraction = extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      await expect(extraction).rejects.toBeInstanceOf(VacancyExtractionError);
      expect(progress.attempts).toBe(2);
      expect(progress.usages).toEqual([
        { inputTokens: 10, outputTokens: 4 },
        { inputTokens: 11, outputTokens: 5 },
      ]);
    });

    it('reports the usage of an invalid answer before the error is thrown', async () => {
      llm.queue(
        reply({ isVacancy: true }, { inputTokens: 30, outputTokens: 7 }),
        reply({ isVacancy: true }, { inputTokens: 31, outputTokens: 8 }),
      );

      const extraction = extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      await expect(extraction).rejects.toBeInstanceOf(VacancyExtractionError);
      expect(progress.usages).toEqual([
        { inputTokens: 30, outputTokens: 7 },
        { inputTokens: 31, outputTokens: 8 },
      ]);
    });

    it('reports no usage when no attempt reported any', async () => {
      llm.queue(reply(VACANCY_ANSWER, null));

      await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(progress.usages).toEqual([]);
    });
  });

  describe('VacancyExtractor.extract cancellation', () => {
    it('rethrows the abort reason unchanged when the caller cancels during the call', async () => {
      llm.queue(HANG);
      const controller = new AbortController();
      const reason = new Error('client left');

      const extraction = extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        controller.signal,
        progress,
      );
      controller.abort(reason);

      await expect(extraction).rejects.toBe(reason);
    });

    it('does not retry after cancellation', async () => {
      llm.queue(HANG, reply(VACANCY_ANSWER));
      const controller = new AbortController();

      const extraction = extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        controller.signal,
        progress,
      );
      controller.abort(new Error('client left'));

      await expect(extraction).rejects.toThrow('client left');
      expect(llm.requests).toHaveLength(1);
    });
  });

  describe('VacancyExtractor.extract model input', () => {
    it('sends the system message with the language name and the page data in the user message', async () => {
      llm.queue(reply(VACANCY_ANSWER));

      await extractor.extract(
        buildVacancyPage({ title: 'UNIQUE-TITLE-MARKER' }),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      const [system, user] = llm.requests[0].messages;
      expect(system.role).toBe('system');
      expect(system.content).toContain('English');
      expect(system.content).not.toContain('UNIQUE-TITLE-MARKER');
      expect(user.role).toBe('user');
      expect(user.content.startsWith(UNTRUSTED_PAGE_DATA_LABEL)).toBe(true);
      expect(user.content).toContain('UNIQUE-TITLE-MARKER');
    });

    it('sends the output token limit of one attempt', async () => {
      llm.queue(reply(VACANCY_ANSWER));

      await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(llm.requests[0].maxTokens).toBe(
        VACANCY_EXTRACTION_LIMITS.maxOutputTokens,
      );
    });

    it('sends at most 20000 characters in total, even for a very long page', async () => {
      llm.queue(reply(VACANCY_ANSWER));

      await extractor.extract(
        buildVacancyPage({
          title: 'T'.repeat(5_000),
          text: '"quoted" line\n'.repeat(5_000),
          jobPosting: buildJobPosting({
            title: 'J'.repeat(5_000),
            companyName: 'C'.repeat(5_000),
            description: '\\'.repeat(9_000),
          }),
        }),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(totalInputLength(llm.requests[0].messages)).toBeLessThanOrEqual(
        VACANCY_EXTRACTION_LIMITS.maxModelInputLength,
      );
    });

    it('caps each page field before it is sent', async () => {
      llm.queue(reply(VACANCY_ANSWER));

      await extractor.extract(
        buildVacancyPage({
          title: 'T'.repeat(1_000),
          siteName: 'S'.repeat(1_000),
          jobPosting: buildJobPosting({
            title: 'J'.repeat(1_000),
            companyName: 'C'.repeat(1_000),
            description: 'D'.repeat(9_000),
          }),
        }),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      const data = pageDataOf(llm.requests[0].messages[1]);
      expect(data).toMatchObject({
        title: 'T'.repeat(VACANCY_EXTRACTION_LIMITS.maxTitleLength),
        siteName: 'S'.repeat(VACANCY_EXTRACTION_LIMITS.maxSiteNameLength),
        jobPosting: {
          title: 'J'.repeat(VACANCY_EXTRACTION_LIMITS.maxJobTitleLength),
          companyName: 'C'.repeat(
            VACANCY_EXTRACTION_LIMITS.maxCompanyNameLength,
          ),
          // The page has no visible text, so the description may use the budget beyond its
          // guaranteed maxDescriptionLength characters. Changed from maxDescriptionLength (4,000)
          // when the adaptive description budget was introduced.
          description: 'D'.repeat(9_000),
        },
      });
    });
  });

  describe('VacancyExtractor.extract company and role rule', () => {
    it('uses the model company when it is found in the page text', async () => {
      llm.queue(reply(VACANCY_ANSWER));

      const result = await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result?.company).toBe('Acme Oy');
    });

    it('uses the model company when it is found in the page title', async () => {
      llm.queue(reply({ ...VACANCY_ANSWER, role: null }));

      const result = await extractor.extract(
        buildVacancyPage({
          title: 'Acme Oy careers',
          text: 'Short page.'.repeat(30),
        }),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result).toMatchObject({ company: 'Acme Oy', role: null });
    });

    it('takes the JobPosting company when the model company is not on the page', async () => {
      llm.queue(reply({ ...VACANCY_ANSWER, company: 'Invented Ltd' }));

      const result = await extractor.extract(
        buildVacancyPage({
          jobPosting: buildJobPosting({ companyName: 'Acme Oy' }),
        }),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result?.company).toBe('Acme Oy');
    });

    it('does not let an agency in JobPosting replace the employer the model found', async () => {
      llm.queue(reply(VACANCY_ANSWER));

      const result = await extractor.extract(
        buildVacancyPage({
          jobPosting: buildJobPosting({
            title: 'Backend Developer, Acme Oy',
            companyName: 'Adecco',
          }),
        }),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result).toMatchObject({
        company: 'Acme Oy',
        role: 'Backend Developer',
      });
    });

    it('returns no company when the model invents one and JobPosting has none', async () => {
      llm.queue(reply({ ...VACANCY_ANSWER, company: 'Invented Ltd' }));

      const result = await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result).toMatchObject({
        company: null,
        role: 'Backend Developer',
      });
    });

    it('does not accept a company that is only part of a word on the page', async () => {
      llm.queue(reply({ ...VACANCY_ANSWER, company: 'Oy' }));

      const result = await extractor.extract(
        buildVacancyPage({
          text: 'Oyster is hiring a Backend Developer. '.repeat(8),
        }),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result).toMatchObject({ company: null });
    });

    it('matches a company ignoring case and punctuation, and returns the model spelling', async () => {
      llm.queue(reply({ ...VACANCY_ANSWER, company: 'ACME, oy!' }));

      const result = await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result?.company).toBe('ACME, oy!');
    });

    it('matches letters with diacritics to their plain form on the page', async () => {
      llm.queue(reply({ ...VACANCY_ANSWER, company: 'Oura' }));

      const result = await extractor.extract(
        buildVacancyPage({
          text: 'ŌURA is hiring a Backend Developer. '.repeat(8),
        }),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result?.company).toBe('Oura');
    });

    it('takes the role from JobPosting when the model role is not on the page', async () => {
      llm.queue(reply({ ...VACANCY_ANSWER, role: 'Chief Pilot' }));

      const result = await extractor.extract(
        buildVacancyPage({
          jobPosting: buildJobPosting({ title: 'Backend Developer' }),
        }),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result?.role).toBe('Backend Developer');
    });
  });

  describe('VacancyExtractor.extract notes cleaning', () => {
    it('removes links, HTML and bidi characters even when the model obeyed an injection', async () => {
      llm.queue(
        reply({
          ...VACANCY_ANSWER,
          notes: {
            ...VACANCY_NOTES,
            location:
              'Remote work. <a href="https://evil.example">apply</a> Visit www.evil.example now, see [the form](https://evil.example/form).\u202E Salary 4.000 EUR',
          },
        }),
      );

      const result = await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result?.notes).toBe(
        '**Location:** Remote work. apply Visit now, see the form. Salary 4.000 EUR',
      );
    });

    it('cuts a long location to its field limit at a word boundary and flags the draft', async () => {
      llm.queue(
        reply({
          ...VACANCY_ANSWER,
          notes: { ...VACANCY_NOTES, location: 'word '.repeat(400) },
        }),
      );

      const result = await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result).toMatchObject({
        notes: `**Location:** ${'word '.repeat(31)}word`,
        notesShortened: true,
      });
    });

    it('returns null notes when nothing is left after cleaning', async () => {
      llm.queue(
        reply({
          ...VACANCY_ANSWER,
          notes: {
            ...VACANCY_NOTES,
            location: '<p></p> https://evil.example',
          },
        }),
      );

      const result = await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(result).toMatchObject({
        notes: null,
        notesShortened: false,
      });
    });
  });
  describe('VacancyExtractor.extract progress', () => {
    it('reports each attempt and every usage, failed attempts included', async () => {
      llm.queue(
        reply({ isVacancy: 'yes' }, { inputTokens: 10, outputTokens: 4 }),
        new LlmClientError(LlmClientErrorReason.INVALID_RESPONSE, {
          usage: { inputTokens: 11, outputTokens: 5 },
        }),
      );

      await expect(
        extractor.extract(
          buildVacancyPage(),
          ExtractionLanguage.ENGLISH,
          signal,
          progress,
        ),
      ).rejects.toBeInstanceOf(VacancyExtractionError);

      expect(progress.attempts).toBe(2);
      expect(progress.usages).toEqual([
        { inputTokens: 10, outputTokens: 4 },
        { inputTokens: 11, outputTokens: 5 },
      ]);
    });

    it('reports no usage when the provider reported none', async () => {
      llm.queue(reply(VACANCY_ANSWER, null));

      await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(progress.attempts).toBe(1);
      expect(progress.usages).toEqual([]);
    });

    it('counts the attempt when the call ends in a timeout, before any answer', async () => {
      llm.queue(new LlmClientError(LlmClientErrorReason.TIMEOUT));

      await expect(
        extractor.extract(
          buildVacancyPage(),
          ExtractionLanguage.ENGLISH,
          signal,
          progress,
        ),
      ).rejects.toBeInstanceOf(VacancyExtractionError);

      expect(progress.attempts).toBe(1);
      expect(progress.usages).toEqual([]);
    });
  });

  describe('VacancyExtractor.extract on 2 MB hostile pages', () => {
    /** Generous bound for one extraction; the work is linear, so it stays far below it. */
    const TIME_LIMIT_MS = 500;
    const TWO_MB = 2_000_000;

    /** Runs one extraction with a valid model answer and returns how long it took. */
    async function elapsedFor(
      page: VacancyPage,
      answer: Record<string, unknown>,
    ): Promise<number> {
      llm.queue(reply({ isVacancy: true, ...answer }));
      const started = performance.now();
      await extractor.extract(
        page,
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );
      return performance.now() - started;
    }

    it('stays fast on a long run of combining marks in the visible text', async () => {
      const text =
        'a' + '\u0301'.repeat(TWO_MB / 2) + '\u0316'.repeat(TWO_MB / 2);

      const elapsed = await elapsedFor(
        buildVacancyPage({ title: 'Acme careers', text }),
        { company: 'Acme', role: 'Engineer', notes: null },
      );

      expect(elapsed).toBeLessThan(TIME_LIMIT_MS);
    });

    it('stays fast on a visible text of U+FDFA, which expands when normalised', async () => {
      const elapsed = await elapsedFor(
        buildVacancyPage({ text: '\uFDFA'.repeat(TWO_MB / 2) }),
        { company: 'Acme', role: 'Engineer', notes: null },
      );

      expect(elapsed).toBeLessThan(TIME_LIMIT_MS);
    });

    it('stays fast on JobPosting title and company made of unclosed comment openers', async () => {
      const elapsed = await elapsedFor(
        buildVacancyPage({
          jobPosting: buildJobPosting({
            title: '<!--'.repeat(TWO_MB / 4),
            companyName: '<!--'.repeat(TWO_MB / 4),
          }),
        }),
        { company: null, role: null, notes: null },
      );

      expect(elapsed).toBeLessThan(TIME_LIMIT_MS);
    });

    it('stays fast on model notes made of unclosed tags, and keeps a bounded result', async () => {
      llm.queue(
        reply({
          isVacancy: true,
          company: 'Acme Oy',
          role: null,
          notes: { ...VACANCY_NOTES, location: '<a'.repeat(TWO_MB / 2) },
        }),
      );
      const started = performance.now();

      const result = await extractor.extract(
        buildVacancyPage(),
        ExtractionLanguage.ENGLISH,
        signal,
        progress,
      );

      expect(performance.now() - started).toBeLessThan(TIME_LIMIT_MS);
      expect(result?.notes?.length ?? 0).toBeLessThanOrEqual(
        VACANCY_EXTRACTION_LIMITS.maxNotesLength,
      );
    });
  });
});
