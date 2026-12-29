import { redis } from '../configs/redis.config.js';
import { defineLua } from '../utils/lua.js';

export type TokenPurpose = 'verify' | 'reset' | 'email';

const keys = {
  token: (purpose: TokenPurpose, userId: string) => `auth:${purpose}:${userId}`,
  signedOut: (userId: string) => `auth:signed-out:${userId}`,
  limit: (name: string, id: string) => `auth:limit:${name}:${id}`,
};

const lua = {
  consumeToken: defineLua(redis, 'consume-token', 1),
  hitLimit: defineLua(redis, 'hit-limit', 1),
};

export const authRedisRepository = {
  /** One token per purpose and user: a newer email replaces the older one. */
  saveToken: async (purpose: TokenPurpose, userId: string, hash: string, ttlSec: number): Promise<void> => {
    await redis.set(keys.token(purpose, userId), hash, 'EX', ttlSec);
  },

  consumeToken: async (purpose: TokenPurpose, userId: string, hash: string): Promise<boolean> =>
    (await lua.consumeToken(keys.token(purpose, userId), hash)) === 1,

  /** Links already sent for this purpose stop working. */
  dropToken: async (purpose: TokenPurpose, userId: string): Promise<void> => {
    await redis.del(keys.token(purpose, userId));
  },

  /** Sessions issued before `atSec` stop working. Kept only as long as such a session could last. */
  signOutBefore: async (userId: string, atSec: number, ttlSec: number): Promise<void> => {
    await redis.set(keys.signedOut(userId), atSec, 'EX', ttlSec);
  },

  signedOutBefore: async (userId: string): Promise<number> => Number((await redis.get(keys.signedOut(userId))) ?? 0),

  /** Counts one attempt and returns how many there were in the current window. */
  hitLimit: async (name: string, id: string, windowSec: number): Promise<number> =>
    Number(await lua.hitLimit(keys.limit(name, id), windowSec)),
};
