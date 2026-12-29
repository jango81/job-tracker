import { parseNotes, type NotesSpan } from '../model/notes-format';
import styles from './FormattedNotes.module.css';

function Spans({ spans }: { spans: NotesSpan[] }) {
  return spans.map((span, index) =>
    span.bold ? <strong key={index}>{span.text}</strong> : span.text,
  );
}

/**
 * Saved notes with bold labels and bullet lists. All other text is shown literally: links, HTML and
 * other markdown never become elements.
 */
export function FormattedNotes({ notes }: { notes: string }) {
  const blocks = parseNotes(notes);
  return (
    <div className={styles.notes}>
      {blocks.map((block, index) =>
        block.kind === 'text' ? (
          <p key={index} className={styles.text}>
            <Spans spans={block.spans} />
            {/* `pre-wrap` drops the last line break of a block, so a blank line before a list needs one more. */}
            {index < blocks.length - 1 && '\n'}
          </p>
        ) : (
          <ul key={index} className={styles.list}>
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>
                <Spans spans={item} />
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}
