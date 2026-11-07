import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmailNormalizer } from '@/common/utils/email-normalizer.js';
import { DatabaseModule } from '@/database/database.module.js';
import { User } from './entities/user.entity.js';
import { UserMapper } from './mappers/user.mapper.js';
import { UsersService } from './users.service.js';

/** User accounts: the `users` table, lookups and the public user DTO. */
@Module({
  imports: [TypeOrmModule.forFeature([User]), DatabaseModule],
  providers: [UsersService, UserMapper, EmailNormalizer],
  exports: [UsersService, UserMapper],
})
export class UsersModule {}
