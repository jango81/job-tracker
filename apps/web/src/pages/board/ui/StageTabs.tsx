import { type RefObject, useCallback, useId, useRef, useState } from 'react';
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  type ApplicationStatus,
  StageDot,
} from '@/entities/application';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui';
import {
  describeStageMatches,
  type FilteredColumn,
  stagesWithMatches,
} from '../model/filter-board';
import { horizontalScrollTo } from '../model/tab-scroll';
import type { SwipeDirection } from '../model/stage-swipe';
import { useStageSwipe } from '../model/use-stage-swipe';
import type { CardMoveStates } from '@/features/move-application';
import { EmptyBoard } from './EmptyBoard';
import { StageCards } from './StageCards';
import styles from './StageTabs.module.css';

export interface StageTabsProps {
  /** The stages in status order: the unfiltered count and the cards that pass the filters. */
  columns: readonly FilteredColumn[];
  /** The stage whose panel is shown. */
  stage: ApplicationStatus;
  onStageChange: (stage: ApplicationStatus) => void;
  /** True when the board holds no application: the start panel replaces the empty stage. */
  empty: boolean;
  /** The current time, for the next-step labels of the cards. */
  now: Date;
  /** What to show on the cards that are being saved or were just put back, by card id. */
  moveStates: CardMoveStates;
  /** Opens the stage picker of a card, from its `Move` button. */
  onMoveClick: (id: string) => void;
  /** Gets the selected tab, so the board can return the focus to it after a move from the picker. */
  selectedTabRef: RefObject<HTMLButtonElement | null>;
}

/** A slide of the panel: the stage it moved to and the swipe direction that brought it there. */
interface Slide {
  stage: ApplicationStatus;
  direction: SwipeDirection;
}

/**
 * The mobile board: one tab per stage with its count, and one panel with the cards of the selected
 * stage. The panel is the only one rendered, so the tabs do not point at a missing panel for the
 * unselected stages.
 */
export function StageTabs({
  columns,
  stage,
  onStageChange,
  empty,
  now,
  moveStates,
  onMoveClick,
  selectedTabRef,
}: StageTabsProps) {
  const selected = columns.find((column) => column.status === stage);
  const panelId = useId();
  // The slide of the last swipe, with the stage it moved to. It plays only for that stage.
  const [slide, setSlide] = useState<Slide | null>(null);
  // A stage change that is not a swipe or a tab tap (a URL navigation, such as Back) drops the
  // slide, so a stale one cannot replay when that stage comes back. The swipe sets the slide and the
  // stage in one event, so both are in the same render and the slide is kept.
  if (slide !== null && slide.stage !== stage) {
    setSlide(null);
  }
  const slideDirection = slide?.direction;
  // A swipe on the panel moves to the neighbour stage, through the same change as a tab.
  const contentRef = useRef<HTMLDivElement>(null);
  const swipe = useStageSwipe({
    stage,
    onSwipe: (next, direction) => {
      setSlide({ stage: next, direction });
      onStageChange(next);
    },
    contentRef,
  });

  // Scrolls the row so the selected tab shows. It runs when the selected tab mounts: on the first
  // render and on every change of the stage. Only the row scrolls sideways, never the page.
  const revealSelected = useCallback((tab: HTMLButtonElement | null) => {
    if (tab === null || tab.parentElement === null) return;
    const list = tab.parentElement;
    list.scrollLeft = horizontalScrollTo(list, tab);
  }, []);
  // The selected tab is also kept in the ref the board owns, for the focus after the stage picker.
  const attachSelectedTab = useCallback(
    (tab: HTMLButtonElement | null) => {
      selectedTabRef.current = tab;
      revealSelected(tab);
    },
    [selectedTabRef, revealSelected],
  );

  return (
    <Tabs
      className={styles.root}
      value={stage}
      onValueChange={(value) => {
        // The trigger values are the statuses; anything else is ignored.
        const next = APPLICATION_STATUSES.find((status) => status === value);
        if (next === undefined) return;
        // A tab tap does not slide the panel: only a swipe does.
        setSlide(null);
        onStageChange(next);
      }}
    >
      <TabsList variant="pills" aria-label="Stages" className={styles.tabs}>
        {columns.map((column) => {
          const label = APPLICATION_STATUS_LABELS[column.status];
          const applications =
            column.count === 1 ? 'application' : 'applications';
          return (
            <TabsTrigger
              key={column.status}
              value={column.status}
              ref={column.status === stage ? attachSelectedTab : undefined}
              // The name carries the count, as the filter chips do.
              aria-label={`${label} ${column.count} ${applications}`}
              // Only the selected tab has a panel to point at; the others name none.
              aria-controls={column.status === stage ? panelId : undefined}
            >
              <StageDot status={column.status} />
              <span>{label}</span>
              <span className={styles.count}>{column.count}</span>
            </TabsTrigger>
          );
        })}
      </TabsList>
      {selected !== undefined ? (
        <TabsContent
          id={panelId}
          value={stage}
          className={styles.panel}
          {...swipe}
        >
          {/* Keyed by the stage, so a new stage mounts here and plays its slide; the panel keeps its element. */}
          <div
            key={stage}
            ref={contentRef}
            className={styles.slide}
            data-slide={slideDirection}
          >
            {empty ? (
              <EmptyBoard />
            ) : (
              <StageCards
                status={selected.status}
                count={selected.count}
                cards={selected.cards}
                now={now}
                moveStates={moveStates}
                onMoveClick={onMoveClick}
                emptyHint="Use Move on a card to bring it here."
                matchesElsewhere={describeStageMatches(
                  stagesWithMatches(columns, stage),
                )}
              />
            )}
          </div>
        </TabsContent>
      ) : null}
    </Tabs>
  );
}
