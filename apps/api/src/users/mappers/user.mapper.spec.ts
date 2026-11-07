import {
  buildUser,
  USER_CREATED_AT,
  USER_EMAIL,
  USER_ID,
} from '../../../test/builders/user.builder.js';
import { UserResponseDto } from '../dto/user-response.dto.js';
import { UserMapper } from './user.mapper.js';

describe('UserMapper.toResponse', () => {
  const mapper = new UserMapper();

  it('returns a UserResponseDto with only the public fields', () => {
    const dto = mapper.toResponse(buildUser());

    expect(dto).toStrictEqual(
      Object.assign(new UserResponseDto(), {
        id: USER_ID,
        email: USER_EMAIL,
        createdAt: USER_CREATED_AT,
      }),
    );
  });

  it('never includes the password hash', () => {
    const dto = mapper.toResponse(buildUser());

    expect(JSON.stringify(dto)).not.toContain('argon2id');
  });
});
