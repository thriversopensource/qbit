import type { Request, RequestHandler, Response } from 'express';
import { env } from '../configs/env.js';
import { authRedisRepository } from '../repository/auth-redis.repository.js';
import { HttpError } from '../utils/http-error.js';
import { sha256 } from '../utils/one-time-token.js';
import { currentUser } from './auth.middleware.js';

type KeyOf = (req: Request, res: Response) => string;

export const byIp: KeyOf = (req) =>
  (env.CLIENT_IP_HEADER && req.get(env.CLIENT_IP_HEADER)) || (req.ip ?? 'unknown');
/** Only valid behind validateBody. */
export const byEmail: KeyOf = (req) => sha256(req.body.email);
export const byIpAndEmail: KeyOf = (req, res) => `${byIp(req, res)}:${byEmail(req, res)}`;
/** Only valid behind requireAuth. */
export const byUser: KeyOf = (_req, res) => currentUser(res).userId;

const MINUTE = 60;
export const HOUR = 60 * MINUTE;
export const QUARTER_HOUR = 15 * MINUTE;

/** Counted in Redis, so the limit holds across API nodes. */
export function rateLimit(name: string, max: number, windowSec: number, keyOf: KeyOf): RequestHandler {
  return async (req, res, next) => {
    const hits = await authRedisRepository.hitLimit(name, keyOf(req, res), windowSec);
    if (hits > max) {
      const wait = windowSec >= HOUR ? 'an hour' : `${Math.ceil(windowSec / MINUTE)} minutes`;
      res.set('Retry-After', String(windowSec));
      throw new HttpError(429, 'TOO_MANY_ATTEMPTS', `Too many attempts. Try again in ${wait}.`);
    }
    next();
  };
}
