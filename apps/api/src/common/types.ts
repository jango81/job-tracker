import type { LoggerService } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { LOG_LEVELS, NODE_ENVIRONMENTS } from './constants.js';

/** One of the supported runtime environments. */
export type NodeEnvironment = (typeof NODE_ENVIRONMENTS)[number];

/** One of the pino log levels. */
export type LogLevel = (typeof LOG_LEVELS)[number];

/** The only part of the Redis client the health check needs. */
export type RedisPingClient = Pick<Redis, 'ping'>;

/**
 * The only part of the TypeORM `DataSource` the health check needs. Declared as a
 * plain signature (not `Pick<DataSource, 'query'>`) so test stubs need no casts;
 * `DataSource` satisfies it.
 */
export interface DatabaseQueryClient {
  query(sql: string): Promise<unknown>;
}

/** The log methods the TypeORM logger adapter writes to. */
export type TypeOrmLogSink = Pick<LoggerService, 'error' | 'warn' | 'log'>;
