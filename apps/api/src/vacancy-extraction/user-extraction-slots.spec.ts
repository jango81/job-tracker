import { UserExtractionSlots } from './user-extraction-slots.js';

const USER_ID = 'user-1';
const OTHER_USER_ID = 'user-2';

describe('UserExtractionSlots', () => {
  let slots: UserExtractionSlots;

  beforeEach(() => {
    slots = new UserExtractionSlots();
  });

  it('gives a slot to a user who has none running', () => {
    expect(slots.acquire(USER_ID)).not.toBeNull();
  });

  it('refuses a second slot for the same user while the first is held', () => {
    slots.acquire(USER_ID);

    expect(slots.acquire(USER_ID)).toBeNull();
  });

  it('gives the slot to the next request once the held one is released', () => {
    slots.acquire(USER_ID)?.release();

    expect(slots.acquire(USER_ID)).not.toBeNull();
  });

  it('does not affect other users', () => {
    slots.acquire(USER_ID);

    expect(slots.acquire(OTHER_USER_ID)).not.toBeNull();
  });

  it('does not free a slot twice, so a late release cannot free a newer claim', () => {
    const first = slots.acquire(USER_ID);
    first?.release();
    const second = slots.acquire(USER_ID);

    first?.release();

    expect(slots.acquire(USER_ID)).toBeNull();
    expect(second).not.toBeNull();
  });
});
