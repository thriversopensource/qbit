import { Redis } from 'ioredis';
import { logger } from '../utils/logger.js';
import { env } from './env.js';

/** BullMQ and the Streams adapter block on their connections, so each consumer gets its own. */
export function createRedis(name: string): Redis {
  const client = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  client.on('error', (err: Error) => logger.error({ client: name, err: err.message }, 'redis error'));
  return client;
}

/** Shared connection for ordinary, non-blocking commands. */
export const redis = createRedis('main');
