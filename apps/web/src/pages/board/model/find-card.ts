import type { ApplicationStatus, BoardCard } from '@/entities/application';

/** The card with `id` and the stage it is in, or `null` when no stage has that card. */
export function findCard(
  stages: readonly { status: ApplicationStatus; cards: readonly BoardCard[] }[],
  id: string,
): { card: BoardCard; status: ApplicationStatus } | null {
  for (const stage of stages) {
    const card = stage.cards.find((candidate) => candidate.id === id);
    if (card) return { card, status: stage.status };
  }
  return null;
}
