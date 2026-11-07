import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { DatabaseModule } from '@/database/database.module.js';
import { ProblemDetailsFilter } from './problem-details.filter.js';
import { ProblemDetailsMapper } from './problem-details.mapper.js';
import { ValidationExceptionFactory } from './validation-exception-factory.js';

/**
 * Registers the global filter that turns every error into an RFC 9457 problem document
 * and the factory that builds validation errors for the `ValidationPipe`.
 */
@Module({
  imports: [DatabaseModule],
  providers: [
    ProblemDetailsMapper,
    ProblemDetailsFilter,
    ValidationExceptionFactory,
    { provide: APP_FILTER, useExisting: ProblemDetailsFilter },
  ],
  exports: [ProblemDetailsFilter, ValidationExceptionFactory],
})
export class ExceptionsModule {}
