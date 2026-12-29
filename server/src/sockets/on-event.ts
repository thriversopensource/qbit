import type { ZodType } from 'zod';
import { HttpError } from '../utils/http-error.js';
import { logger } from '../utils/logger.js';
import type { QbitSocket } from './socket.types.js';

const fail = (code: string, message: string) => ({ ok: false as const, error: { code, message } });

/**
 * Registers a handler that is rate limited, validated and always acknowledged:
 * { ok: true, ...result } or { ok: false, error: { code, message } }.
 */
export function onEvent<T>(
  socket: QbitSocket,
  event: string,
  schema: ZodType<T>,
  handler: (payload: T) => Promise<object | void>,
): void {
  const respond = async (payload: unknown) => {
    if (!socket.data.limiter.take()) return fail('RATE_LIMITED', 'Slow down');
    const parsed = schema.safeParse(payload);
    if (!parsed.success) return fail('VALIDATION', 'Invalid request');
    try {
      return { ok: true as const, ...(await handler(parsed.data)) };
    } catch (err) {
      if (err instanceof HttpError) return fail(err.code, err.message);
      logger.error({ err, event }, 'socket handler failed');
      return fail('INTERNAL', 'Something went wrong');
    }
  };

  socket.on(event, (...args: unknown[]) => {
    const ack = typeof args.at(-1) === 'function' ? (args.pop() as (response: object) => void) : () => {};
    void respond(args[0]).then(ack);
  });
}

export function requireRoom(socket: QbitSocket): string {
  if (!socket.data.roomCode) throw new HttpError(403, 'NOT_JOINED', 'Join the room first');
  return socket.data.roomCode;
}
