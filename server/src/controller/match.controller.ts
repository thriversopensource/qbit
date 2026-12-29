import type { RequestHandler } from 'express';
import { currentUser } from '../middlewares/auth.middleware.js';
import { matchService } from '../service/match.service.js';
import { historyQuerySchema } from '../validations/match.validation.js';

export const listMatches: RequestHandler = async (req, res) => {
  const { before } = historyQuerySchema.parse(req.query);
  res.json(await matchService.list(currentUser(res).userId, before));
};

export const getMatch: RequestHandler<{ roomCode: string }> = async (req, res) => {
  res.json(await matchService.get(currentUser(res), req.params.roomCode));
};
