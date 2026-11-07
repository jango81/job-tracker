import { applyDecorators } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';
import { ProblemDetailsDto } from '../dto/problem-details.dto.js';
import { ERROR_TYPES } from '../error-types.js';
import { PROBLEM_CONTENT_TYPE } from '../exceptions.constants.js';

/**
 * Documents the error responses of an endpoint. Every status is described with the
 * shared `ProblemDetailsDto` schema and the `application/problem+json` media type; the
 * description is made of the catalog titles for that status.
 *
 * @param statuses - HTTP statuses the endpoint can return, for example `400, 401, 404`.
 */
export function ApiProblemResponses(
  ...statuses: number[]
): MethodDecorator & ClassDecorator {
  return applyDecorators(
    ApiExtraModels(ProblemDetailsDto),
    ...statuses.map((status) =>
      ApiResponse({
        status,
        description:
          Object.values(ERROR_TYPES)
            .filter((info) => info.status === status)
            .map((info) => info.title)
            .join(' / ') || 'Error',
        content: {
          [PROBLEM_CONTENT_TYPE]: {
            schema: { $ref: getSchemaPath(ProblemDetailsDto) },
          },
        },
      }),
    ),
  );
}
