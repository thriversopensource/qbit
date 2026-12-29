import jwt, { type SignOptions } from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../configs/env.js';
import { ROLES } from '../models/user.model.js';

const identitySchema = z.object({
  sub: z.string().min(1),
  role: z.enum(ROLES),
  displayName: z.string().min(1),
  iat: z.number(),
});

export interface Identity {
  userId: string;
  role: (typeof ROLES)[number];
  displayName: string;
}

export function signToken(user: Identity): string {
  return jwt.sign({ role: user.role, displayName: user.displayName }, env.JWT_SECRET, {
    subject: user.userId,
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN as NonNullable<SignOptions['expiresIn']>,
  });
}

/** How long a session lasts, in seconds. The format is checked in env.ts. */
export const SESSION_SEC =
  Number.parseInt(env.JWT_EXPIRES_IN, 10) * { s: 1, m: 60, h: 3600, d: 86_400 }[env.JWT_EXPIRES_IN.slice(-1) as 's']!;

/** Returns null for anything that is not a valid, unexpired Qbit token. */
export function verifyToken(token: string): { identity: Identity; issuedAt: number } | null {
  try {
    const claims = identitySchema.parse(jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }));
    return {
      identity: { userId: claims.sub, role: claims.role, displayName: claims.displayName },
      issuedAt: claims.iat,
    };
  } catch {
    return null;
  }
}
