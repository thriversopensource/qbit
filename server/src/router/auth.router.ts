import { Router } from 'express';
import * as auth from '../controller/auth.controller.js';
import { requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import {
  byEmail,
  byIp,
  byIpAndEmail,
  byUser,
  HOUR,
  QUARTER_HOUR,
  rateLimit,
} from '../middlewares/rate-limit.middleware.js';
import { validateBody } from '../middlewares/validate.middleware.js';
import {
  changeEmailSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  guestSchema,
  loginSchema,
  registerSchema,
  renameSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '../validations/auth.validation.js';

export const authRouter = Router();

authRouter.post('/register', validateBody(registerSchema), rateLimit('register', 30, HOUR, byIp), auth.register);
authRouter.post(
  '/login',
  validateBody(loginSchema),
  rateLimit('login-ip', 60, QUARTER_HOUR, byIp),
  // Per address and email, so a stranger's wrong guesses do not lock the real host out.
  rateLimit('login', 10, QUARTER_HOUR, byIpAndEmail),
  auth.login,
);
// High, because a whole lecture hall can join from one address.
authRouter.post('/guest', validateBody(guestSchema), rateLimit('guest', 1000, 60, byIp), auth.guest);
authRouter.get('/me', requireAuth, auth.me);
authRouter.patch('/me', requireAuth, requireRole('host'), validateBody(renameSchema), auth.rename);
authRouter.post(
  '/me/email',
  requireAuth,
  requireRole('host'),
  validateBody(changeEmailSchema),
  rateLimit('change-email', 10, HOUR, byUser),
  auth.requestEmailChange,
);
authRouter.post(
  '/me/password',
  requireAuth,
  requireRole('host'),
  validateBody(changePasswordSchema),
  rateLimit('change-password', 10, HOUR, byUser),
  auth.changePassword,
);

authRouter.post(
  '/verify-email',
  validateBody(verifyEmailSchema),
  rateLimit('token', 60, QUARTER_HOUR, byIp),
  auth.verifyEmail,
);
authRouter.post(
  '/verify-email/resend',
  requireAuth,
  requireRole('host'),
  rateLimit('resend', 5, HOUR, byUser),
  auth.resendVerification,
);
authRouter.post(
  '/forgot-password',
  validateBody(forgotPasswordSchema),
  rateLimit('forgot-ip', 20, HOUR, byIp),
  rateLimit('forgot', 5, HOUR, byEmail),
  auth.forgotPassword,
);
authRouter.post(
  '/reset-password',
  validateBody(resetPasswordSchema),
  rateLimit('token', 60, QUARTER_HOUR, byIp),
  auth.resetPassword,
);
authRouter.post(
  '/confirm-new-email',
  validateBody(verifyEmailSchema),
  rateLimit('token', 60, QUARTER_HOUR, byIp),
  auth.confirmEmailChange,
);
