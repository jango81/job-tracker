import { api, parseResponse } from '@/shared/api';
import { boardSchema, type Board } from './board.schema';

/** The whole board of the signed-in user, or a `ContractError` / `ProblemDetailsError`. */
export async function fetchBoard(signal?: AbortSignal): Promise<Board> {
  const res = await api.get('/board', { signal });
  return parseResponse(boardSchema, res.data, 'GET /board');
}
