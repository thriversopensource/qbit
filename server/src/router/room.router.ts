import { Router } from 'express';
import { createRoom } from '../controller/room.controller.js';
import { requireAuth, requireRole, requireVerifiedEmail } from '../middlewares/auth.middleware.js';
import { validateBody } from '../middlewares/validate.middleware.js';
import { createRoomSchema } from '../validations/room.validation.js';

export const roomRouter = Router();

roomRouter.post(
  '/',
  requireAuth,
  requireRole('host'),
  requireVerifiedEmail,
  validateBody(createRoomSchema),
  createRoom,
);
