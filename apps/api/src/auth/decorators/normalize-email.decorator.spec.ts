import { plainToInstance } from 'class-transformer';
import { NormalizeEmail } from './normalize-email.decorator.js';

class EmailFixture {
  @NormalizeEmail()
  email: unknown;
}

describe('NormalizeEmail', () => {
  it('trims and lowercases a string email', () => {
    const fixture = plainToInstance(EmailFixture, {
      email: ' Jane.Doe@Example.COM ',
    });

    expect(fixture.email).toBe('jane.doe@example.com');
  });

  it('leaves a non-string value unchanged for the validators to reject', () => {
    const fixture = plainToInstance(EmailFixture, { email: 42 });

    expect(fixture.email).toBe(42);
  });
});
