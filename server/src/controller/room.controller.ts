import type { RequestHandler } from 'express';
import { currentUser } from '../middlewares/auth.middleware.js';
import { roomService } from '../service/room.service.js';

export const createRoom: RequestHandler = async (req, res) => {
  res.status(201).json(await roomService.create(currentUser(res).userId, req.body.quizId));
};
