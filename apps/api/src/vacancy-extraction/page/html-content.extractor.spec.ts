import { buildPageImage } from '../../../test/builders/vacancy-page.builder.js';
import type { PageImage } from '../interfaces/page-image.interface.js';
import { HiddenElementDetector } from './hidden-element.detector.js';
import { HtmlContentExtractor } from './html-content.extractor.js';

describe('HtmlContentExtractor.extract images', () => {
  const extractor = new HtmlContentExtractor(new HiddenElementDetector());

  function images(html: string): readonly PageImage[] {
    return extractor.extract(html).images;
  }

  it('reads and trims the four attributes', () => {
    const html =
      '<img data-src=" /a.png " src="/b.png" alt=" Acme " title="  " width="1">';

    expect(images(html)).toEqual([
      { dataSrc: '/a.png', src: '/b.png', alt: 'Acme', title: null },
    ]);
  });

  it.each([
    '<img hidden src="/a.png">',
    '<img aria-hidden="true" src="/a.png">',
    '<img style="display:none" src="/a.png">',
    '<div hidden><img src="/a.png"></div>',
    '<template><img src="/a.png"></template>',
    '<noscript><img src="/a.png"></noscript>',
    '<svg><img src="/a.png"></svg>',
  ])('leaves out the image of %s', (html) => {
    expect(images(html)).toEqual([]);
  });

  it('continues after a hidden image', () => {
    expect(images('<img hidden src="/a.png"><img src="/b.png">')).toEqual([
      buildPageImage({ src: '/b.png' }),
    ]);
  });

  it.each([
    { label: 'no source', attributes: 'alt="Acme"' },
    { label: 'a blank source', attributes: 'src="  "' },
    { label: 'a data URL', attributes: 'src="DATA:image/png;base64,AA"' },
    { label: 'a too long source', attributes: `src="/${'a'.repeat(2_048)}"` },
  ])('does not keep an image with $label', ({ attributes }) => {
    expect(images(`<img ${attributes}>`)).toEqual([]);
  });

  it('keeps a source of the longest length, and the other source of a data URL', () => {
    const longest = `/${'a'.repeat(2_047)}`;
    const html = `<img data-src="${longest}" src="data:image/gif;base64,AA">`;

    expect(images(html)).toEqual([buildPageImage({ dataSrc: longest })]);
  });

  it('cuts long texts', () => {
    const long = 'a'.repeat(1_000);

    const [image] = images(`<img src="/a" alt="${long}" title="${long}">`);

    expect(image).toMatchObject({
      alt: 'a'.repeat(300),
      title: 'a'.repeat(300),
    });
  });

  it('keeps the first 300 usable images of a page with 20,000', () => {
    const tags = Array.from(
      { length: 20_000 },
      (_, index) => `<img><img src="/${index}.png">`,
    ).join('');

    const found = images(tags);

    expect(found).toHaveLength(300);
    expect(found[299]).toEqual(buildPageImage({ src: '/299.png' }));
  });
});
