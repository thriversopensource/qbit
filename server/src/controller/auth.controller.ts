import type { RequestHandler } from 'express';
import { currentUser } from '../middlewares/auth.middleware.js';
import { authService } from '../service/auth.service.js';
import { logger } from '../utils/logger.js';

export const register: RequestHandler = async (req, res) => {
  res.status(201).json(await authService.register(req.body));
};

export const login: RequestHandler = async (req, res) => {
  res.json(await authService.login(req.body));
};

export const guest: RequestHandler = (req, res) => {
  res.status(201).json(authService.guest(req.body.displayName));
};

export const me: RequestHandler = async (_req, res) => {
  res.json(await authService.me(currentUser(res)));
};

export const rename: RequestHandler = async (req, res) => {
  res.json(await authService.rename(currentUser(res), req.body.displayName));
};

export const requestEmailChange: RequestHandler = async (req, res) => {
  await authService.requestEmailChange(currentUser(res), req.body);
  res.status(204).end();
};

export const changePassword: RequestHandler = async (req, res) => {
  res.json(await authService.changePassword(currentUser(res), req.body));
};

export const confirmEmailChange: RequestHandler = async (req, res) => {
  await authService.confirmEmailChange(req.body.token);
  res.status(204).end();
};

export const verifyEmail: RequestHandler = async (req, res) => {
  await authService.verifyEmail(req.body.token);
  res.status(204).end();
};

export const resendVerification: RequestHandler = async (_req, res) => {
  await authService.resendVerification(currentUser(res));
  res.status(204).end();
};

/** Answers before looking the email up, so neither the reply nor its timing says whether it exists. */
export const forgotPassword: RequestHandler = (req, res) => {
  res.status(204).end();
  authService.forgotPassword(req.body.email).catch((err: unknown) => logger.error({ err }, 'forgot password failed'));
};

export const resetPassword: RequestHandler = async (req, res) => {
  await authService.resetPassword(req.body.token, req.body.password);
  res.status(204).end();
};
