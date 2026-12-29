import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../configs/env.js';
import { enqueueMail } from '../configs/queue.config.js';
import type { UserRecord } from '../models/user.model.js';
import { authRedisRepository, type TokenPurpose } from '../repository/auth-redis.repository.js';
import { userRepository } from '../repository/user.repository.js';
import { HttpError } from '../utils/http-error.js';
import { SESSION_SEC, signToken, verifyToken, type Identity } from '../utils/jwt.js';
import { logger } from '../utils/logger.js';
import { isDuplicateKey } from '../utils/mongo-error.js';
import { createToken, readToken } from '../utils/one-time-token.js';
import { registerSchema, type ChangeEmailInput, type ChangePasswordInput, type LoginInput, type RegisterInput } from '../validations/auth.validation.js';

export const { BCRYPT_ROUNDS } = env;
/** Compared against when the email is unknown, so both failures take the same time. */
const DUMMY_HASH = bcrypt.hashSync(randomUUID(), BCRYPT_ROUNDS);

const TOKEN_SEC: Record<TokenPurpose, number> = { verify: 24 * 3600, reset: 30 * 60, email: 24 * 3600 };

export interface PublicUser extends Identity {
  email?: string;
  /** Tells the client whether to offer the admin console. The server never trusts it. */
  isAdmin?: true;
  /** Hosts only. An unconfirmed host can build quizzes but not host them. */
  emailVerified?: boolean;
  /** A new address that is not confirmed yet. */
  pendingEmail?: string;
}

const session = (user: PublicUser) => ({ token: signToken(user), user });

const hasAdminEmail = (email: string) => env.ADMIN_EMAIL !== undefined && email === env.ADMIN_EMAIL;
const isVerified = (user: UserRecord) => user.emailVerified !== false;
/** Unconfirmed, the account may belong to someone who only typed the admin's address. */
const isAdminUser = (user: UserRecord) => hasAdminEmail(user.email) && isVerified(user);
const emailTaken = () => new HttpError(409, 'EMAIL_TAKEN', 'An account with this email already exists');

const badLink = () => new HttpError(400, 'BAD_LINK', 'This link has expired or was already used');

const toPublic = (user: UserRecord): PublicUser => ({
  userId: String(user._id),
  role: user.role,
  displayName: user.displayName,
  email: user.email,
  emailVerified: isVerified(user),
  ...(user.pendingEmail ? { pendingEmail: user.pendingEmail } : {}),
  ...(isAdminUser(user) ? { isAdmin: true } : {}),
});

/** `beforeSending` runs once older links of this kind have stopped working. */
async function sendLink(
  kind: TokenPurpose,
  user: UserRecord,
  to = user.email,
  beforeSending?: () => Promise<void>,
): Promise<void> {
  const userId = String(user._id);
  const { token, hash } = createToken(userId);
  await authRedisRepository.saveToken(kind, userId, hash, TOKEN_SEC[kind]);
  await beforeSending?.();
  await enqueueMail({ kind, to, displayName: user.displayName, token });
}

async function withCorrectPassword(identity: Identity, password: string): Promise<UserRecord> {
  const user = await userRepository.findByIdWithHash(identity.userId);
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new HttpError(403, 'WRONG_PASSWORD', 'That is not your current password');
  }
  return user;
}

export const authService = {
  /** Players hold no account, so only a host's token needs the sign-out check. */
  async authenticate(token: string): Promise<Identity | null> {
    const session = verifyToken(token);
    if (!session || session.identity.role === 'player') return session?.identity ?? null;
    const signedOutBefore = await authRedisRepository.signedOutBefore(session.identity.userId);
    return session.issuedAt < signedOutBefore ? null : session.identity;
  },

  async register(input: RegisterInput) {
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    // The admin account is created from .env, never by whoever signs up first.
    // Checked after hashing, so the refusal takes as long as it does for any other taken email.
    if (hasAdminEmail(input.email)) throw emailTaken();
    try {
      const user = await userRepository.create({
        email: input.email,
        displayName: input.displayName,
        passwordHash,
        role: 'host',
        emailVerified: false,
      });
      // The account exists either way, and the host can ask for another email.
      await sendLink('verify', user).catch((err: unknown) => logger.error({ err }, 'verification email not queued'));
      return session(toPublic(user));
    } catch (err) {
      throw isDuplicateKey(err) ? emailTaken() : err;
    }
  },

  async login(input: LoginInput) {
    const user = await userRepository.findByEmailWithHash(input.email);
    const matches = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !matches) throw new HttpError(401, 'BAD_CREDENTIALS', 'Wrong email or password');
    return session(toPublic(user));
  },

  /** Guests exist only inside their token: joining a game writes nothing to MongoDB. */
  guest(displayName: string) {
    return session({ userId: `guest-${randomUUID()}`, role: 'player', displayName });
  },

  async me(identity: Identity): Promise<PublicUser> {
    if (identity.role === 'player') return identity;
    const user = await userRepository.findById(identity.userId);
    if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'This account no longer exists');
    return toPublic(user);
  },

  /** The name is part of the token, so this starts a new session. */
  async rename(identity: Identity, displayName: string) {
    const user = await userRepository.rename(identity.userId, displayName);
    if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'This account no longer exists');
    return session(toPublic(user));
  },

  /** Only remembers the new address. It replaces the old one when the link sent there is opened. */
  async requestEmailChange(identity: Identity, { email, password }: ChangeEmailInput): Promise<void> {
    const user = await withCorrectPassword(identity, password);
    if (hasAdminEmail(user.email)) {
      throw new HttpError(409, 'ADMIN_EMAIL_FIXED', "The admin's email is set by ADMIN_EMAIL on the server");
    }
    if (email === user.email) throw new HttpError(400, 'SAME_EMAIL', 'You already use this email');
    if (hasAdminEmail(email) || (await userRepository.findByEmail(email))) throw emailTaken();
    // Replaces any earlier link first, so that one can never confirm the new address.
    await sendLink('email', user, email, () => userRepository.setPendingEmail(String(user._id), email));
  },

  /** Ends every session, then starts a new one for the device that made the change. */
  async changePassword(identity: Identity, { currentPassword, password }: ChangePasswordInput) {
    const user = await withCorrectPassword(identity, currentPassword);
    if (password === currentPassword) {
      throw new HttpError(400, 'SAME_PASSWORD', 'Choose a password you are not using now');
    }
    const userId = String(user._id);
    await userRepository.setPassword(userId, await bcrypt.hash(password, BCRYPT_ROUNDS));
    await authRedisRepository.dropToken('reset', userId);
    await authRedisRepository.signOutBefore(userId, Math.floor(Date.now() / 1000), SESSION_SEC);
    if (isVerified(user)) {
      // The password has changed by now, so a mail problem must not look like a failure.
      await enqueueMail({ kind: 'password-changed', to: user.email, displayName: user.displayName }).catch(
        (err: unknown) => logger.error({ err }, 'password notice not queued'),
      );
    }
    return session(toPublic(user));
  },

  async confirmEmailChange(token: string): Promise<void> {
    const { userId, hash } = readToken(token);
    if (!(await authRedisRepository.consumeToken('email', userId, hash))) throw badLink();
    const user = await userRepository.findById(userId);
    if (!user?.pendingEmail) throw badLink();
    try {
      if (!(await userRepository.applyPendingEmail(userId, user.pendingEmail))) throw badLink();
    } catch (err) {
      throw isDuplicateKey(err) ? emailTaken() : err;
    }
    // Links sent to the old address must not outlive the change.
    await Promise.all([authRedisRepository.dropToken('verify', userId), authRedisRepository.dropToken('reset', userId)]);
    // An unconfirmed old address may be a typo that belongs to a stranger.
    if (isVerified(user)) await enqueueMail({ kind: 'email-changed', to: user.email, displayName: user.displayName });
  },

  async isAdmin(identity: Identity): Promise<boolean> {
    if (identity.role !== 'host') return false;
    const user = await userRepository.findById(identity.userId);
    return user !== null && isAdminUser(user);
  },

  async requireVerified(identity: Identity): Promise<void> {
    const user = await userRepository.findById(identity.userId);
    if (user && !isVerified(user)) {
      throw new HttpError(403, 'EMAIL_NOT_VERIFIED', 'Confirm your email before hosting a live quiz');
    }
  },

  async verifyEmail(token: string): Promise<void> {
    const { userId, hash } = readToken(token);
    if (!(await authRedisRepository.consumeToken('verify', userId, hash))) throw badLink();
    await userRepository.markVerified(userId);
  },

  async resendVerification(identity: Identity): Promise<void> {
    const user = await userRepository.findById(identity.userId);
    if (user && !isVerified(user)) await sendLink('verify', user);
  },

  async forgotPassword(email: string): Promise<void> {
    const user = await userRepository.findByEmail(email);
    if (user) await sendLink('reset', user);
  },

  /** Also ends every session, in case the reset is because someone else got in. */
  async resetPassword(token: string, password: string): Promise<void> {
    const { userId, hash } = readToken(token);
    if (!(await authRedisRepository.consumeToken('reset', userId, hash))) throw badLink();
    await userRepository.resetPassword(userId, await bcrypt.hash(password, BCRYPT_ROUNDS));
    await authRedisRepository.signOutBefore(userId, Math.floor(Date.now() / 1000), SESSION_SEC);
  },

  /** Creates the admin account once. An account that already exists keeps its own password. */
  async ensureAdmin(): Promise<void> {
    if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) return;
    if (await userRepository.findByEmailWithHash(env.ADMIN_EMAIL)) return;
    const input = registerSchema.safeParse({
      email: env.ADMIN_EMAIL,
      password: env.ADMIN_PASSWORD,
      displayName: 'Admin',
    });
    // Name the fields only: the values are secrets.
    if (!input.success) throw new Error('ADMIN_EMAIL must be an email, and ADMIN_PASSWORD 8 to 72 characters with a capital letter, a small letter, a number and a special character');
    const { email, password, displayName } = input.data;
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    await userRepository.create({ email, displayName, passwordHash, role: 'host', emailVerified: true }).catch((err: unknown) => {
      // The other API node got there first.
      if (!isDuplicateKey(err)) throw err;
    });
  },
};
