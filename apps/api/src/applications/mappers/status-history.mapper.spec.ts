import {
  buildStatusHistoryEntry,
  STATUS_HISTORY_CHANGED_AT,
  STATUS_HISTORY_ENTRY_ID,
} from '../../../test/builders/status-history.builder.js';
import { StatusHistoryEntryResponseDto } from '../dto/status-history-entry-response.dto.js';
import { StatusHistoryResponseDto } from '../dto/status-history-response.dto.js';
import { ApplicationStatus } from '../enums/application-status.enum.js';
import { StatusHistoryMapper } from './status-history.mapper.js';

describe('StatusHistoryMapper.toResponse', () => {
  const mapper = new StatusHistoryMapper();

  it('returns a StatusHistoryResponseDto of StatusHistoryEntryResponseDto items', () => {
    const response = mapper.toResponse([buildStatusHistoryEntry()]);

    expect(response).toBeInstanceOf(StatusHistoryResponseDto);
    expect(response.items[0]).toBeInstanceOf(StatusHistoryEntryResponseDto);
  });

  it('copies every public field and nothing else', () => {
    const entry = buildStatusHistoryEntry({
      fromStatus: ApplicationStatus.SCREENING,
      toStatus: ApplicationStatus.INTERVIEW,
    });

    const response = mapper.toResponse([entry]);

    expect(Object.keys(response.items[0]).toSorted()).toEqual([
      'changedAt',
      'fromStatus',
      'id',
      'toStatus',
    ]);
    expect(response.items[0]).toEqual({
      id: STATUS_HISTORY_ENTRY_ID,
      fromStatus: ApplicationStatus.SCREENING,
      toStatus: ApplicationStatus.INTERVIEW,
      changedAt: STATUS_HISTORY_CHANGED_AT,
    });
  });

  it('keeps a null fromStatus of the first entry', () => {
    const entry = buildStatusHistoryEntry({ fromStatus: null });

    const response = mapper.toResponse([entry]);

    expect(response.items[0].fromStatus).toBeNull();
  });

  it('keeps the order of the entries', () => {
    const first = buildStatusHistoryEntry({
      id: '11111111-1111-4111-8111-111111111111',
    });
    const second = buildStatusHistoryEntry({
      id: '22222222-2222-4222-8222-222222222222',
    });

    const response = mapper.toResponse([first, second]);

    expect(response.items.map(({ id }) => id)).toEqual([first.id, second.id]);
  });

  it('returns an empty list when there are no entries', () => {
    const response = mapper.toResponse([]);

    expect(response.items).toEqual([]);
  });
});
