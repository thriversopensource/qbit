import { Router } from 'express';
import * as match from '../controller/match.controller.js';
import { requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { validateParams } from '../middlewares/validate.middleware.js';
import { roomCodeParamSchema } from '../validations/room.validation.js';

export const matchRouter = Router();

matchRouter.use(requireAuth);
matchRouter.get('/', requireRole('host'), match.listMatches);
matchRouter.get('/:roomCode', validateParams(roomCodeParamSchema), match.getMatch);
