import {
  AUTOFILL_MESSAGES,
  UNAVAILABLE_TODAY_TEXT,
  UNAVAILABLE_TODAY_TITLE,
} from '../model/autofill-copy';
import type { VacancyAutofill } from '../model/use-vacancy-autofill';
import { AutofillLoading } from './AutofillLoading';
import { AutofillMessageBlock } from './AutofillMessageBlock';
import { AutofillNotice } from './AutofillNotice';

export interface AutofillStatusProps {
  autofill: VacancyAutofill;
  /** "Try again" of a message. */
  onRetry: () => void;
  onUndo: () => void;
}

/** The block under the link field: waiting, why nothing came, or what was filled in. */
export function AutofillStatus({
  autofill,
  onRetry,
  onUndo,
}: AutofillStatusProps) {
  const { loading, unavailableToday, message, notice } = autofill;

  if (loading) return <AutofillLoading />;
  return (
    <>
      {unavailableToday ? (
        <AutofillMessageBlock
          icon="unavailableToday"
          title={UNAVAILABLE_TODAY_TITLE}
          text={UNAVAILABLE_TODAY_TEXT}
        />
      ) : message ? (
        <AutofillMessageBlock
          icon={message.kind}
          title={AUTOFILL_MESSAGES[message.kind].title}
          text={AUTOFILL_MESSAGES[message.kind].text}
          free={message.free}
          onRetry={onRetry}
        />
      ) : null}
      {notice ? <AutofillNotice text={notice} onUndo={onUndo} /> : null}
    </>
  );
}
