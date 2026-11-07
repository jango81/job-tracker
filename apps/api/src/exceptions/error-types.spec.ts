import { ErrorType } from './enums/error-type.enum.js';
import { ERROR_TYPES } from './error-types.js';

describe('ERROR_TYPES', () => {
  it.each(Object.values(ErrorType))(
    'has an entry with a valid status and a title for %s',
    (type) => {
      const info = ERROR_TYPES[type];

      expect(info.status).toBeGreaterThanOrEqual(400);
      expect(info.status).toBeLessThan(600);
      expect(info.title.length).toBeGreaterThan(0);
    },
  );
});
