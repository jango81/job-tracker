import { Injectable } from '@nestjs/common';
import { UserResponseDto } from '../dto/user-response.dto.js';
import type { User } from '../entities/user.entity.js';

/** Maps the internal `User` entity to its public DTO. */
@Injectable()
export class UserMapper {
  /**
   * Copies only the public fields, so a new entity column never leaks by accident.
   *
   * @param user - The stored user.
   * @returns The DTO sent to the client; it never contains the password hash.
   */
  toResponse(user: User): UserResponseDto {
    const dto = new UserResponseDto();
    dto.id = user.id;
    dto.email = user.email;
    dto.createdAt = user.createdAt;
    return dto;
  }
}
