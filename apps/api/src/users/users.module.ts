import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './entities/user.entity.js';
import { UserMapper } from './mappers/user.mapper.js';
import { UsersService } from './users.service.js';

/** User accounts: the `users` table, lookups and the public user DTO. */
@Module({
  imports: [TypeOrmModule.forFeature([User])],
  providers: [UsersService, UserMapper],
  exports: [UsersService, UserMapper],
})
export class UsersModule {}
