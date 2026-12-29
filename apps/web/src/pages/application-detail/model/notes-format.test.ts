import { describe, expect, it } from 'vitest';
import { parseNotes, type NotesBlock, type NotesSpan } from './notes-format';

const TARGET = `**Locations:** Mikkeli, Espoo, Oulu
**Employment:** Full-time, permanent
**Published:** 28.12.2026 · **Deadline:** 6.1.2027

**Requirements**
- At least three years of Java development
- QA knowledge

**Tech:** Java, Quarkus

**Tasks**
- Designing backend services

**Offer:** training`;

function plain(text: string): NotesSpan {
  return { text, bold: false };
}

function bold(text: string): NotesSpan {
  return { text, bold: true };
}

/** The blocks written back with their markers. */
function write(blocks: NotesBlock[]): string {
  const line = (spans: NotesSpan[]) =>
    spans.map((span) => (span.bold ? `**${span.text}**` : span.text)).join('');
  return blocks
    .map((block) =>
      block.kind === 'text'
        ? line(block.spans)
        : block.items.map((item) => `- ${line(item)}`).join('\n'),
    )
    .join('\n');
}

describe('parseNotes', () => {
  it('splits labelled lines and lists into blocks', () => {
    expect(parseNotes(TARGET)).toStrictEqual([
      {
        kind: 'text',
        spans: [
          bold('Locations:'),
          plain(' Mikkeli, Espoo, Oulu\n'),
          bold('Employment:'),
          plain(' Full-time, permanent\n'),
          bold('Published:'),
          plain(' 28.12.2026 · '),
          bold('Deadline:'),
          plain(' 6.1.2027\n\n'),
          bold('Requirements'),
        ],
      },
      {
        kind: 'list',
        items: [
          [plain('At least three years of Java development')],
          [plain('QA knowledge')],
        ],
      },
      {
        kind: 'text',
        spans: [
          plain('\n'),
          bold('Tech:'),
          plain(' Java, Quarkus\n\n'),
          bold('Tasks'),
        ],
      },
      { kind: 'list', items: [[plain('Designing backend services')]] },
      {
        kind: 'text',
        spans: [plain('\n'), bold('Offer:'), plain(' training')],
      },
    ]);
  });

  it.each([
    '* item',
    '  - x',
    '-',
    '- ',
    '-x',
    '---',
    '2 ** 3 ** 4',
    'src/**/test/**/x',
    '**/test/**',
    '**kwargs, **options',
    'an unpaired ** marker',
    '**unpaired',
    '**two\nlines**',
    '****',
    '***x***',
    '# Heading',
    '1. first',
    '[x](https://evil)',
    'evil.example',
    '<b>x</b> &amp; \\n',
  ])('keeps %j as literal text', (notes) => {
    expect(parseNotes(notes)).toStrictEqual([
      { kind: 'text', spans: [plain(notes)] },
    ]);
  });

  it('finds bold inside a list item', () => {
    expect(parseNotes('- **Java:** 3 years')).toStrictEqual([
      { kind: 'list', items: [[bold('Java:'), plain(' 3 years')]] },
    ]);
  });

  it('finds bold in parentheses and of one letter', () => {
    expect(parseNotes('(**must**) **A**')).toStrictEqual([
      {
        kind: 'text',
        spans: [plain('('), bold('must'), plain(') '), bold('A')],
      },
    ]);
  });

  it('keeps blank lines before, between and after lists', () => {
    expect(parseNotes('\n- a\n\n- b\n')).toStrictEqual([
      { kind: 'text', spans: [] },
      { kind: 'list', items: [[plain('a')]] },
      { kind: 'text', spans: [] },
      { kind: 'list', items: [[plain('b')]] },
      { kind: 'text', spans: [] },
    ]);
  });

  it.each(['\r\n', '\r'])('reads %j as a line break', (lineBreak) => {
    expect(parseNotes(['one', '- a', '- b'].join(lineBreak))).toStrictEqual(
      parseNotes('one\n- a\n- b'),
    );
  });

  it.each([
    TARGET,
    '',
    '\n\n',
    '\n- a\n\n\n- b\n\n',
    '  spaces \t kept  \n   - nested\n- item  with   spaces ',
    '- **a** **b**\n-\n- - c\n* d',
    '**a**b **c** ** d ** **e',
    '😀 **É:** ü\n- **1**',
  ])('loses nothing of %j', (notes) => {
    expect(write(parseNotes(notes))).toBe(notes);
  });

  it.each([
    ['unclosed markers', '**a '],
    ['asterisks', '*'],
    ['letters after one marker', 'a'],
  ])('stays fast on 10000 characters of %s', (_name, part) => {
    const notes = `**${part.repeat(10_000)}`.slice(0, 10_000);

    const start = performance.now();
    const blocks = parseNotes(notes);

    expect(performance.now() - start).toBeLessThan(500);
    expect(write(blocks)).toBe(notes);
  });
});
