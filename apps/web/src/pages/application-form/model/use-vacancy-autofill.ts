import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import {
  applicationKeys,
  type ExtractionAvailability,
  type ExtractionQuota,
  extractVacancy,
  useExtractionAvailability,
} from '@/entities/application';
import {
  ContractError,
  ProblemDetailsError,
  toErrorLogContext,
} from '@/shared/api';
import { logger } from '@/shared/lib';
import {
  applicationFormSchema,
  type ApplicationFormValues,
} from './application-form.schema';
import {
  AUTOFILL_MESSAGES,
  CANCELLED_ANNOUNCEMENT,
  failureAnnouncement,
  INVALID_LINK_MESSAGE,
  STARTED_ANNOUNCEMENT,
  UNAVAILABLE_TODAY_TEXT,
  UNAVAILABLE_TODAY_TITLE,
  UNDONE_ANNOUNCEMENT,
} from './autofill-copy';
import {
  applyDraft,
  type AutofillField,
  type AutofillSnapshot,
  type FieldMarks,
  type FieldValues,
  NO_MARKS,
  noticeText,
  undoDraft,
  withNotesShortened,
} from './autofill-draft';
import { type AutofillMessageKind, classifyFailure } from './autofill-failure';
import { quotaText } from './quota-text';

export interface AutofillMessage {
  kind: AutofillMessageKind;
  /** Show "This didn't use an autofill.": the refetched counter did not go down. */
  free: boolean;
}

interface Options {
  form: UseFormReturn<ApplicationFormValues>;
  /** Only the create form offers autofill. */
  enabled: boolean;
}

function linkProblem(link: string): string | undefined {
  const result = applicationFormSchema.shape.vacancyUrl.safeParse(link);
  return result.success ? undefined : result.error.issues[0]?.message;
}

/** The used-up quota a `429` of the daily limit stands for: its wait runs until the reset. */
function limitFrom(error: unknown): ExtractionQuota | null {
  const wait =
    error instanceof ProblemDetailsError
      ? error.problem.retryAfterSeconds
      : undefined;
  if (wait === undefined) return null;
  const resetsAt = new Date(Date.now() + wait * 1000).toISOString();
  return { limit: 0, remaining: 0, resetsAt };
}

/**
 * The autofill of the create form: it asks the API for a draft of the vacancy behind the link and
 * puts it into the fields the user has not typed in. Nothing is saved here. An answer is used only
 * while its request is still the current one: a link change, Cancel, a save and leaving the form
 * all abort it.
 */
export function useVacancyAutofill({ form, enabled }: Options) {
  const queryClient = useQueryClient();
  const availability = useExtractionAvailability({ enabled });
  const extraction = useMutation({
    mutationFn: ({ url, signal }: { url: string; signal: AbortSignal }) =>
      extractVacancy(url, signal),
    retry: false,
    // Offline, the request must fail and say so instead of waiting for the network.
    networkMode: 'always',
  });
  const current = useRef<{ url: string; controller: AbortController } | null>(
    null,
  );
  const snapshot = useRef<AutofillSnapshot | null>(null);
  const marksRef = useRef<FieldMarks>(NO_MARKS);
  const [marks, setMarkState] = useState<FieldMarks>(NO_MARKS);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [message, setMessage] = useState<AutofillMessage | null>(null);
  const [linkError, setLinkError] = useState<string>();
  // The daily limit as a `429` told it, for when the availability cannot be read after it. It
  // counts only until something newer is read into the cache.
  const [limit, setLimit] = useState<{
    quota: ExtractionQuota | null;
    readAt: number;
  }>();
  const [announcement, setAnnouncement] = useState('');

  // Read in the async answer, so a field filled after the first submit is validated again.
  const { isSubmitted } = form.formState;
  const submitted = useRef(isSubmitted);
  useEffect(() => {
    submitted.current = isSubmitted;
  }, [isSubmitted]);

  // Leaving the form drops the request. Forgetting it makes its rejection stale, so it is neither
  // handled as a failure nor followed by a read.
  useEffect(
    () => () => {
      current.current?.controller.abort();
      current.current = null;
    },
    [],
  );

  const on =
    enabled &&
    availability.data !== undefined &&
    availability.data.status !== 'disabled';
  // A counter from before a failed read may be out of date, so it is not shown.
  const quota = !on
    ? null
    : availability.isError
      ? limit?.readAt === availability.dataUpdatedAt
        ? limit.quota
        : null
      : (availability.data?.quota ?? null);
  const unavailableToday =
    on && availability.data?.status === 'unavailable-today';
  const exhausted = !unavailableToday && quota?.remaining === 0;

  function setMarks(next: FieldMarks) {
    marksRef.current = next;
    setMarkState(next);
  }

  function write(changes: Partial<FieldValues>) {
    for (const [field, value] of Object.entries(changes)) {
      // Like typed text: dirty, and validated again once the form was submitted.
      form.setValue(field as AutofillField, value, {
        shouldDirty: true,
        shouldValidate: submitted.current,
      });
    }
  }

  function writeLogo(logoKey: string | null) {
    form.setValue('logoKey', logoKey, { shouldDirty: true });
  }

  async function refetchAvailability(): Promise<
    ExtractionAvailability | undefined
  > {
    const result = await availability.refetch();
    return result.isError ? undefined : result.data;
  }

  /** Aborts the running request and leaves every field as it is. */
  function cancel() {
    if (!current.current) return;
    current.current.controller.abort();
    current.current = null;
    setLoading(false);
    setAnnouncement(CANCELLED_ANNOUNCEMENT);
    void refetchAvailability();
  }

  async function run() {
    if (!on || current.current) return;
    const url = form.getValues('vacancyUrl').trim();
    if (url === '') {
      form.setFocus('vacancyUrl');
      return;
    }
    // Once the reset time has passed, the counter on screen is out of date.
    const resetPassed =
      exhausted && !!quota && Date.parse(quota.resetsAt) <= Date.now();
    if (unavailableToday || (exhausted && !resetPassed)) return;
    const problem = linkProblem(url);
    setLinkError(problem);
    if (problem) return;

    const controller = new AbortController();
    const request = { url, controller };
    current.current = request;
    let remainingBefore = quota?.remaining;
    const isStale = () =>
      current.current !== request ||
      form.getValues('vacancyUrl').trim() !== url;
    const finish = () => {
      current.current = null;
      setLoading(false);
    };
    setLoading(true);
    setMessage(null);
    setAnnouncement(STARTED_ANNOUNCEMENT);

    if (resetPassed) {
      const fresh = await refetchAvailability();
      if (isStale()) return;
      remainingBefore = fresh?.quota?.remaining;
      if (fresh?.status !== 'available' || !remainingBefore) {
        finish();
        explainNoRun(fresh);
        return;
      }
    }

    let draft;
    try {
      draft = await extraction.mutateAsync({ url, signal: controller.signal });
    } catch (error: unknown) {
      if (isStale()) return;
      await fail(error, remainingBefore, isStale, finish);
      return;
    }
    if (isStale()) return;

    // A read that is still running would overwrite the newer quota.
    await queryClient.cancelQueries({
      queryKey: applicationKeys.extractionAvailability(),
    });
    queryClient.setQueryData<ExtractionAvailability>(
      applicationKeys.extractionAvailability(),
      (old) => old && { ...old, quota: draft.quota },
    );
    if (isStale()) return;

    const values: FieldValues = {
      company: form.getValues('company'),
      role: form.getValues('role'),
      notes: form.getValues('notes'),
    };
    const logoKey = form.getValues('logoKey');
    const applied = applyDraft(values, marksRef.current, draft, logoKey);
    snapshot.current = { values, marks: marksRef.current, logoKey };
    write(applied.changes);
    writeLogo(applied.logoKey);
    setMarks(applied.marks);
    setNotice(applied.notice);
    setAnnouncement(`Autofill finished. ${applied.notice}`);
    finish();
  }

  /** Says why nothing was sent after the reset time: what the fresh availability shows. */
  function explainNoRun(fresh: ExtractionAvailability | undefined) {
    if (!fresh) {
      setMessage({ kind: 'failed', free: false });
      setAnnouncement(failureAnnouncement('failed', false));
    } else if (fresh.status === 'unavailable-today') {
      setAnnouncement(`${UNAVAILABLE_TODAY_TITLE}. ${UNAVAILABLE_TODAY_TEXT}`);
    } else if (fresh.status === 'available' && fresh.quota) {
      setAnnouncement(quotaText(0, fresh.quota));
    } else {
      setAnnouncement('');
    }
  }

  async function fail(
    error: unknown,
    remainingBefore: number | undefined,
    isStale: () => boolean,
    finish: () => void,
  ) {
    // A contract break is already logged by the parser.
    if (!(error instanceof ContractError)) {
      logger.warn('vacancy extraction failed', toErrorLogContext(error));
    }
    let failure = classifyFailure(error, undefined, new Date());
    const refetched = refetchAvailability();
    // These do not depend on the availability, so they are shown without waiting for it.
    const known =
      failure.kind === 'offline' ||
      failure.kind === 'noSingleAd' ||
      failure.kind === 'invalidLink' ||
      failure.kind === 'ignored';
    let after: ExtractionAvailability | undefined;
    if (!known) {
      after = await refetched;
      if (isStale()) return;
      failure = classifyFailure(error, after, new Date());
    }
    finish();

    switch (failure.kind) {
      case 'ignored':
        return;
      case 'invalidLink':
        setLinkError(INVALID_LINK_MESSAGE);
        setAnnouncement('');
        return;
      case 'dailyLimit': {
        const reached = after?.quota ?? limitFrom(error);
        const state = queryClient.getQueryState(
          applicationKeys.extractionAvailability(),
        );
        setLimit({ quota: reached, readAt: state?.dataUpdatedAt ?? 0 });
        setAnnouncement(reached ? quotaText(0, reached) : '');
        return;
      }
      case 'unavailableToday':
        setAnnouncement(
          `${UNAVAILABLE_TODAY_TITLE}. ${UNAVAILABLE_TODAY_TEXT}`,
        );
        return;
      default: {
        const remainingAfter = after?.quota?.remaining;
        const free =
          AUTOFILL_MESSAGES[failure.kind].mayBeFree &&
          remainingBefore !== undefined &&
          remainingAfter !== undefined &&
          remainingAfter >= remainingBefore;
        setMessage({ kind: failure.kind, free });
        setAnnouncement(failureAnnouncement(failure.kind, free));
      }
    }
  }

  return {
    on,
    loading,
    notice,
    message,
    marks: on ? marks : NO_MARKS,
    linkError,
    announcement,
    quota,
    unavailableToday,
    exhausted,
    run: () => void run(),
    cancel,
    /** The user edited the link: the answer would be for the old one. */
    onLinkChange() {
      const request = current.current;
      if (request && form.getValues('vacancyUrl').trim() !== request.url) {
        cancel();
      }
      setLinkError(undefined);
      setMessage(null);
    },
    /** The link error is shown once the user leaves the field, not while typing. */
    onLinkBlur() {
      const link = form.getValues('vacancyUrl').trim();
      if (on && link !== '') setLinkError(linkProblem(link));
    },
    /** Any edit removes the tag and "Not found"; an offered value stays. */
    onFieldEdit(field: AutofillField) {
      const { suggestion, shortened } = marksRef.current[field];
      setMarks({
        ...marksRef.current,
        [field]: { suggestion, ...(shortened && { shortened }) },
      });
    },
    takeSuggestion(field: AutofillField) {
      const { suggestion, shortened } = marksRef.current[field];
      if (suggestion === undefined || !snapshot.current) return;
      // Undo must bring back the text as it is now, not as it was when the result arrived.
      const { values, marks: before } = snapshot.current;
      snapshot.current = {
        ...snapshot.current,
        values: { ...values, [field]: form.getValues(field) },
        marks: {
          ...before,
          [field]: { suggestion, ...(shortened && { shortened }) },
        },
      };
      write({ [field]: suggestion });
      setMarks({ ...marksRef.current, [field]: { tagged: true } });
      // After an Undo there is no notice, and this change needs one with Undo. Taken shortened
      // Notes bring the sentence back, once, to a notice that has it or not.
      const base = notice ?? noticeText([field], [], []);
      setNotice(shortened ? withNotesShortened(base) : base);
      // The focused field is read out with its value, so nothing else is announced.
      form.setFocus(field);
    },
    keepMine(field: AutofillField) {
      setMarks({ ...marksRef.current, [field]: {} });
      form.setFocus(field);
    },
    undo() {
      if (!snapshot.current) return;
      const undone = undoDraft(marksRef.current, snapshot.current);
      write(undone.changes);
      writeLogo(undone.logoKey);
      setMarks(undone.marks);
      setNotice(null);
      setAnnouncement(UNDONE_ANNOUNCEMENT);
    },
    /** Removes the logo, in both modes. Undo of an earlier result brings none back. */
    removeLogo() {
      if (snapshot.current) {
        snapshot.current = { ...snapshot.current, logoKey: null };
      }
      writeLogo(null);
      // The button leaves with the preview, so the focus moves to a field.
      form.setFocus('company');
    },
  };
}

export type VacancyAutofill = ReturnType<typeof useVacancyAutofill>;
