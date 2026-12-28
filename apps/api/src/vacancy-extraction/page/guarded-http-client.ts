import { Inject, Injectable } from '@nestjs/common';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import { GuardedLookup } from './guarded-lookup.js';
import { HttpExchange } from './http-exchange.js';
import type { GuardedRequest } from './interfaces/guarded-request.interface.js';
import type { GuardedResponse } from './interfaces/guarded-response.interface.js';
import type { HttpExchangeResult } from './interfaces/http-exchange-result.interface.js';
import type { PageLoaderOptions } from './interfaces/page-loader-options.interface.js';
import { PageUrlValidator } from './page-url.validator.js';
import { PAGE_LOADER_OPTIONS } from './page.constants.js';

/**
 * HTTP client for URLs given by users. It sends plain GET requests to public addresses
 * only: every URL, redirect target and resolved address is checked, so a link cannot
 * reach the internal network. Any server-side fetch of a user's link must go through it.
 */
@Injectable()
export class GuardedHttpClient {
  constructor(
    private readonly urls: PageUrlValidator,
    private readonly guardedLookup: GuardedLookup,
    @Inject(PAGE_LOADER_OPTIONS)
    private readonly options: PageLoaderOptions,
  ) {}

  /**
   * Loads a URL, following redirects by hand so each target is checked like the first URL.
   *
   * @param request - URL, accepted content and the signal that limits the time.
   * @returns The final 2xx response.
   * @throws PageLoadError when a check fails, the server cannot be reached or the
   * response is refused.
   * @throws The abort reason of the signal, unchanged, when it is aborted.
   * @throws Whatever `beforeRequest` rejects with, unchanged.
   */
  async get(request: GuardedRequest): Promise<GuardedResponse> {
    request.signal.throwIfAborted();
    let url = this.urls.validate(request.url);
    for (let redirects = 0; ; redirects += 1) {
      const result = await this.send(url, request);
      if (result.kind === 'response') {
        return result.response;
      }
      if (redirects === this.options.maxRedirects) {
        throw new PageLoadError(PageFailureReason.TOO_MANY_REDIRECTS);
      }
      url = this.urls.validate(result.location, url);
    }
  }

  private async send(
    url: URL,
    {
      accept,
      allowedContentTypes,
      maxBodyBytes = this.options.maxBodyBytes,
      signal,
      beforeRequest,
    }: GuardedRequest,
  ): Promise<HttpExchangeResult> {
    // A copy: `URL` is mutable and the checked one must not change.
    await beforeRequest?.(new URL(url));
    return await new HttpExchange({
      url,
      lookup: this.guardedLookup.forRequest(signal),
      accept,
      allowedContentTypes,
      maxBodyBytes,
      signal,
    }).run();
  }
}
