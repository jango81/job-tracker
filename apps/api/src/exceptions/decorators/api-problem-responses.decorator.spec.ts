import 'reflect-metadata';
import { ApiProblemResponses } from './api-problem-responses.decorator.js';

/** Metadata key under which `@nestjs/swagger` stores `@ApiResponse` data. */
const API_RESPONSE_METADATA = 'swagger/apiResponse';

class Fixture {
  @ApiProblemResponses(400, 404)
  handler(): void {}
}

describe('ApiProblemResponses', () => {
  const responses: Record<string, { description: string; content: object }> =
    Reflect.getMetadata(
      API_RESPONSE_METADATA,
      Object.getOwnPropertyDescriptor(Fixture.prototype, 'handler')?.value,
    );

  it('documents every given status with the problem+json media type', () => {
    expect(Object.keys(responses)).toEqual(['400', '404']);
    expect(Object.keys(responses['400'].content)).toEqual([
      'application/problem+json',
    ]);
  });

  it('describes a status with the catalog titles', () => {
    expect(responses['404'].description).toBe(
      'Application not found / Resource not found',
    );
  });
});
