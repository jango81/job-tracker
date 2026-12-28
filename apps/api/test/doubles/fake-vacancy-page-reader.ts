import { VacancyPageReader } from '@/vacancy-extraction/page/vacancy-page-reader.js';
import type { VacancyPage } from '@/vacancy-extraction/interfaces/vacancy-page.interface.js';
import { buildVacancyPage } from '../builders/vacancy-page.builder.js';
import { HANG } from './fake-llm-client.js';

/** One reply of the fake page reader: a page, an error to throw, or `HANG`. */
export type FakePageReply = VacancyPage | Error | typeof HANG;

/**
 * A `VacancyPageReader` double that answers with one configured reply and records every link
 * it was asked for. `cancelledReads` counts reads that were stopped by their signal.
 */
export class FakeVacancyPageReader extends VacancyPageReader {
  /** Links asked for so far, in order. */
  readonly reads: string[] = [];

  /** Reads that ended because their signal aborted. */
  cancelledReads = 0;

  private reply: FakePageReply = buildVacancyPage();

  /** @param reply - What every following read answers with. */
  respondWith(reply: FakePageReply): void {
    this.reply = reply;
  }

  /** Back to the default page, with no recorded reads. */
  reset(): void {
    this.reply = buildVacancyPage();
    this.reads.length = 0;
    this.cancelledReads = 0;
  }

  /** {@inheritDoc VacancyPageReader.read} */
  async read(url: string, signal: AbortSignal): Promise<VacancyPage> {
    this.reads.push(url);
    if (this.reply === HANG) {
      return this.waitForAbort(signal);
    }
    if (this.reply instanceof Error) {
      throw this.reply;
    }
    return this.reply;
  }

  /** Never answers; rejects with the caller's abort reason and counts the cancellation. */
  private waitForAbort(signal: AbortSignal): Promise<never> {
    return new Promise((_resolve, reject) => {
      signal.addEventListener(
        'abort',
        () => {
          this.cancelledReads += 1;
          reject(signal.reason);
        },
        { once: true },
      );
    });
  }
}
