import { writeFile } from 'node:fs/promises';
import { redis } from '../configs/redis.config.js';
import { logger } from './logger.js';

/** The compose healthcheck reads this file: the worker has no HTTP port to probe. */
const HEARTBEAT_FILE = '/tmp/worker-heartbeat';

export async function startHeartbeat(): Promise<void> {
  const beat = async () => {
    await redis.ping();
    await writeFile(HEARTBEAT_FILE, String(Math.floor(Date.now() / 1000)));
  };
  await beat();
  setInterval(() => {
    beat().catch((err: unknown) => logger.error({ err }, 'heartbeat failed'));
  }, 10_000);
}
