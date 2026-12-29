import { Router } from 'express';
import { getHealth } from '../controller/health.controller.js';
import { adminRouter } from './admin.router.js';
import { authRouter } from './auth.router.js';
import { matchRouter } from './match.router.js';
import { quizRouter } from './quiz.router.js';
import { roomRouter } from './room.router.js';

export const apiRouter = Router();

apiRouter.get('/health', getHealth);
apiRouter.use('/auth', authRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/quizzes', quizRouter);
apiRouter.use('/matches', matchRouter);
apiRouter.use('/rooms', roomRouter);
