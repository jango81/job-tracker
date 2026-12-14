import { Fragment } from 'react';
import type { TextSegment } from '../../model/mobile-search/highlight-match';
import styles from './HighlightedText.module.css';

export interface HighlightedTextProps {
  segments: readonly TextSegment[];
}

/** Draws text with its matches in a `mark`. The text is React text, never HTML. */
export function HighlightedText({ segments }: HighlightedTextProps) {
  return segments.map((segment, index) =>
    segment.marked ? (
      <mark key={index} className={styles.mark}>
        {segment.text}
      </mark>
    ) : (
      <Fragment key={index}>{segment.text}</Fragment>
    ),
  );
}
