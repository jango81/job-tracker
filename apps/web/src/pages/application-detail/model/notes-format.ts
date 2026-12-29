/** A run of text in one weight. */
export interface NotesSpan {
  text: string;
  bold: boolean;
}

/** Lines of text, joined with `\n`, or neighbouring list items without their `- ` markers. */
export type NotesBlock =
  { kind: 'text'; spans: NotesSpan[] } | { kind: 'list'; items: NotesSpan[][] };

const LINE_BREAK = /\r\n|\r|\n/;
const LIST_MARKER = /^- (?=\S)/;

/**
 * `**label**` inside one line. The marker must open at the start of a word and close at the end of one,
 * so `2 ** 3 ** 4`, `src/**` and `**kwargs, **options` stay literal. No `*` is allowed inside, which
 * also keeps the match linear.
 */
const BOLD =
  /(?<![^\s(])\*\*(?=[\p{L}\p{N}])([^*\n]*[^*\s])\*\*(?![\p{L}\p{N}*])/gu;

function toSpans(text: string): NotesSpan[] {
  const spans: NotesSpan[] = [];
  let end = 0;
  for (const match of text.matchAll(BOLD)) {
    if (match.index > end) {
      spans.push({ text: text.slice(end, match.index), bold: false });
    }
    spans.push({ text: match[1] ?? '', bold: true });
    end = match.index + match[0].length;
  }
  if (end < text.length) {
    spans.push({ text: text.slice(end), bold: false });
  }
  return spans;
}

/**
 * Splits notes into text and lists. Only `**label**` and lines that start with `- ` are markup;
 * everything else, links and HTML included, stays literal text. Nothing is lost: the blocks written
 * back with their markers, one per line, give the original text with `\n` line endings.
 */
export function parseNotes(notes: string): NotesBlock[] {
  const blocks: NotesBlock[] = [];
  let textLines: string[] = [];

  function flushText() {
    if (textLines.length === 0) return;
    blocks.push({ kind: 'text', spans: toSpans(textLines.join('\n')) });
    textLines = [];
  }

  for (const line of notes.split(LINE_BREAK)) {
    if (!LIST_MARKER.test(line)) {
      textLines.push(line);
      continue;
    }
    flushText();
    const item = toSpans(line.replace(LIST_MARKER, ''));
    const last = blocks.at(-1);
    if (last?.kind === 'list') {
      last.items.push(item);
    } else {
      blocks.push({ kind: 'list', items: [item] });
    }
  }
  flushText();
  return blocks;
}
