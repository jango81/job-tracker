import { Injectable } from '@nestjs/common';
import { Parser } from 'htmlparser2';

/** Part of a page where browsers look for a `<meta>` encoding. */
const META_SEARCH_BYTES = 1024;
const DEFAULT_ENCODING = 'utf-8';

/** Turns the bytes of a page into text, finding the encoding the way browsers do. */
@Injectable()
export class PageDecoder {
  /**
   * Uses the first of: byte order mark, `charset` of the header, `<meta>` in the first
   * 1024 bytes, UTF-8. An unknown encoding falls back to UTF-8. It never throws: bytes
   * that are invalid in the encoding become replacement characters.
   *
   * @param body - Raw page.
   * @param contentType - Raw `Content-Type` header.
   * @returns The text without a byte order mark.
   */
  decode(body: Buffer, contentType: string | undefined): string {
    const label =
      this.readByteOrderMark(body) ??
      this.readCharset(contentType) ??
      this.readMeta(body) ??
      DEFAULT_ENCODING;
    return this.createDecoder(label).decode(body);
  }

  private createDecoder(label: string): TextDecoder {
    try {
      return new TextDecoder(label);
    } catch {
      return new TextDecoder(DEFAULT_ENCODING);
    }
  }

  private readByteOrderMark(body: Buffer): string | undefined {
    const start = body.toString('hex', 0, 3);
    if (start === 'efbbbf') {
      return 'utf-8';
    }
    if (start.startsWith('feff')) {
      return 'utf-16be';
    }
    return start.startsWith('fffe') ? 'utf-16le' : undefined;
  }

  private readCharset(contentType: string | undefined): string | undefined {
    return /charset\s*=\s*["']?([^\s"';]+)/i.exec(contentType ?? '')?.[1];
  }

  private readMeta(body: Buffer): string | undefined {
    let label: string | undefined;
    const parser = new Parser({
      onopentag: (name, attributes) => {
        if (name === 'meta') {
          label ??= this.readMetaCharset(attributes);
        }
      },
    });
    parser.write(body.toString('latin1', 0, META_SEARCH_BYTES));
    parser.end();
    // The tag was readable as ASCII, so the page cannot really be UTF-16.
    return label?.toLowerCase().startsWith('utf-16') ? undefined : label;
  }

  private readMetaCharset(
    attributes: Record<string, string>,
  ): string | undefined {
    if (attributes['charset'] !== undefined) {
      return attributes['charset'].trim();
    }
    return attributes['http-equiv']?.trim().toLowerCase() === 'content-type'
      ? this.readCharset(attributes['content'])
      : undefined;
  }
}
