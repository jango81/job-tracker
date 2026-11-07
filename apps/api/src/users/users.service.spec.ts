import type { Repository } from 'typeorm';
import { EmailNormalizer } from '@/common/utils/email-normalizer.js';
import { PostgresErrorInspector } from '@/database/postgres-error-inspector.js';
import {
  buildUser,
  USER_EMAIL,
  USER_ID,
} from '../../test/builders/user.builder.js';
import type { User } from './entities/user.entity.js';
import { UsersService } from './users.service.js';

describe('UsersService', () => {
  let findOneBy: ReturnType<typeof vi.fn<Repository<User>['findOneBy']>>;
  let service: UsersService;

  beforeEach(() => {
    findOneBy = vi.fn<Repository<User>['findOneBy']>().mockResolvedValue(null);
    service = new UsersService(
      { findOneBy },
      new EmailNormalizer(),
      new PostgresErrorInspector(),
    );
  });

  describe('findById', () => {
    it('returns the user with the given id', async () => {
      const user = buildUser();
      findOneBy.mockResolvedValue(user);

      const found = await service.findById(USER_ID);

      expect(found).toBe(user);
      expect(findOneBy).toHaveBeenCalledWith({ id: USER_ID });
    });

    it('returns null when no user has the id', async () => {
      const found = await service.findById(USER_ID);

      expect(found).toBeNull();
    });
  });

  describe('findByEmail', () => {
    it('looks the user up by the trimmed lowercase email', async () => {
      const user = buildUser();
      findOneBy.mockResolvedValue(user);

      const found = await service.findByEmail('  Jane.Doe@Example.COM ');

      expect(found).toBe(user);
      expect(findOneBy).toHaveBeenCalledWith({ email: USER_EMAIL });
    });

    it('returns null when no account uses the email', async () => {
      const found = await service.findByEmail(USER_EMAIL);

      expect(found).toBeNull();
    });
  });
});
