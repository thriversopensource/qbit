import { createHash, randomBytes } from 'node:crypto';

export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

/** The token goes in an email and only its hash is stored, so reading Redis does not reveal it. */
export function createToken(userId: string): { token: string; hash: string } {
  const secret = randomBytes(32).toString('base64url');
  return { token: `${userId}.${secret}`, hash: sha256(secret) };
}

/** The shape is already checked by tokenSchema. */
export function readToken(token: string): { userId: string; hash: string } {
  const [userId = '', secret = ''] = token.split('.');
  return { userId, hash: sha256(secret) };
}
