import { api } from '@/shared/api';
import type { CardMove } from '../model/card-move';

/**
 * Puts the application at its final place on the board. The request states the target, not a
 * delta, so sending it again is safe. The answer is not read: the board is loaded again instead.
 */
export async function moveApplication(
  id: string,
  { status, position }: CardMove,
): Promise<void> {
  await api.patch(`/applications/${id}/move`, { status, position });
}
