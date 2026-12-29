import type { RequestHandler, Response } from 'express';
import type { Role } from '../models/user.model.js';
import { authService } from '../service/auth.service.js';
import { HttpError } from '../utils/http-error.js';
import type { Identity } from '../utils/jwt.js';

export const requireAuth: RequestHandler = async (req, res, next) => {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  const user = scheme === 'Bearer' && token ? await authService.authenticate(token) : null;
  if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue');
  res.locals['user'] = user;
  next();
};

export function requireRole(role: Role): RequestHandler {
  return (_req, res, next) => {
    if (currentUser(res).role !== role) throw new HttpError(403, 'FORBIDDEN', `Only a ${role} can do this`);
    next();
  };
}

/** Looked up on every call, so changing ADMIN_EMAIL takes effect even for tokens already issued. */
export const requireAdmin: RequestHandler = async (_req, res, next) => {
  if (!(await authService.isAdmin(currentUser(res)))) {
    throw new HttpError(403, 'FORBIDDEN', 'Only the admin can do this');
  }
  next();
};

export const requireVerifiedEmail: RequestHandler = async (_req, res, next) => {
  await authService.requireVerified(currentUser(res));
  next();
};

/** Only valid behind requireAuth. */
export function currentUser(res: Response): Identity {
  return res.locals['user'] as Identity;
}
