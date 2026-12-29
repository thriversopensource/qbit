import { roomRedisRepository } from '../repository/room-redis.repository.js';
import { logger } from './logger.js';

/**
 * Coalesces bursts into at most one run per window for each room, and always runs once after the
 * last call. The Redis gate extends the limit across API nodes: a node that loses the gate waits
 * another window, then reads fresh numbers.
 */
export function createRoomThrottle(name: string, windowMs: number, run: (code: string) => Promise<void>) {
  const pending = new Set<string>();

  const schedule = (code: string) => {
    if (pending.has(code)) return;
    pending.add(code);
    setTimeout(() => {
      pending.delete(code);
      roomRedisRepository
        .openGate(code, name, windowMs)
        .then((open) => (open ? run(code) : schedule(code)))
        .catch((err: unknown) => logger.error({ err, code }, 'throttled broadcast failed'));
    }, windowMs);
  };
  return schedule;
}
