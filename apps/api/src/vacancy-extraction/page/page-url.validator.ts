import { Inject, Injectable } from '@nestjs/common';
import { isIP } from 'node:net';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import type { PageLoaderOptions } from './interfaces/page-loader-options.interface.js';
import { PAGE_LOADER_OPTIONS } from './page.constants.js';
import { PublicAddressPolicy } from './public-address.policy.js';

/** Default port of every protocol the loader speaks. */
const DEFAULT_PORTS: ReadonlyMap<string, number> = new Map([
  ['http:', 80],
  ['https:', 443],
]);

/** Checks everything about a URL that can be checked without the network. */
@Injectable()
export class PageUrlValidator {
  constructor(
    private readonly policy: PublicAddressPolicy,
    @Inject(PAGE_LOADER_OPTIONS)
    private readonly options: PageLoaderOptions,
  ) {}

  /**
   * Parses and checks a URL: `http` or `https`, no credentials, a limited length, an
   * allowed port and, for a literal IP host, a public address. Parsing also turns decimal,
   * hex, octal and short IPv4 notations into the standard form before the check.
   *
   * @param input - Untrusted URL.
   * @param base - Current URL, to resolve a relative redirect target.
   * @returns The parsed URL.
   * @throws PageLoadError when a rule is broken.
   */
  validate(input: string, base?: URL): URL {
    // Parsing a long host can take long, so the raw input is limited first.
    if (input.length > this.options.maxUrlLength) {
      throw new PageLoadError(PageFailureReason.URL_TOO_LONG);
    }
    const url = URL.parse(input, base?.href);
    const defaultPort = DEFAULT_PORTS.get(url?.protocol ?? '');
    if (
      url === null ||
      defaultPort === undefined ||
      url.username !== '' ||
      url.password !== ''
    ) {
      throw new PageLoadError(PageFailureReason.INVALID_URL);
    }
    // Checked again after parsing, which can triple the length. The path of a redirect target is
    // chosen by the server, and the work of matching robots.txt rules grows with it.
    if (url.href.length > this.options.maxUrlLength) {
      throw new PageLoadError(PageFailureReason.URL_TOO_LONG);
    }
    const port = url.port === '' ? defaultPort : Number(url.port);
    if (!this.options.allowedPorts.includes(port)) {
      throw new PageLoadError(PageFailureReason.FORBIDDEN_PORT);
    }
    // `node:net` skips the guarded lookup for a literal IP, so it is checked here.
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (isIP(host) !== 0 && !this.policy.isAllowed(host)) {
      throw new PageLoadError(PageFailureReason.FORBIDDEN_ADDRESS);
    }
    return url;
  }
}
