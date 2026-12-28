/** Content of one synthetic page. Paragraph text is HTML: entities are written as they should show. */
export interface SamplePageContent {
  readonly title: string;
  readonly paragraphs: readonly string[];
  readonly jobPosting?: {
    readonly title: string;
    readonly companyName: string;
    readonly description?: string;
  };
}

/** Writes a synthetic page as UTF-8 HTML, the way a job site would send it. */
export class SamplePageBuilder {
  /**
   * @param content - Title, visible paragraphs and an optional JSON-LD `JobPosting`.
   * @returns The HTML bytes.
   */
  build(content: SamplePageContent): Buffer {
    const paragraphs = content.paragraphs
      .map((paragraph) => `<p>${paragraph}</p>`)
      .join('\n');
    const script =
      content.jobPosting === undefined
        ? ''
        : `<script type="application/ld+json">${JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'JobPosting',
            title: content.jobPosting.title,
            hiringOrganization: {
              '@type': 'Organization',
              name: content.jobPosting.companyName,
            },
            description: content.jobPosting.description ?? '',
          })}</script>`;
    return Buffer.from(
      `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${content.title}</title>${script}</head><body><main>${paragraphs}</main></body></html>`,
      'utf8',
    );
  }
}
