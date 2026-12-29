import { Router } from 'express';
import * as quiz from '../controller/quiz.controller.js';
import { requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { validateBody, validateParams } from '../middlewares/validate.middleware.js';
import { quizIdParamSchema, quizSchema } from '../validations/quiz.validation.js';

export const quizRouter = Router();

quizRouter.use(requireAuth, requireRole('host'));
quizRouter.post('/', validateBody(quizSchema), quiz.createQuiz);
quizRouter.get('/', quiz.listQuizzes);
quizRouter.get('/categories', quiz.listCategories);
quizRouter.get('/:id', validateParams(quizIdParamSchema), quiz.getQuiz);
quizRouter.put('/:id', validateParams(quizIdParamSchema), validateBody(quizSchema), quiz.updateQuiz);
quizRouter.delete('/:id', validateParams(quizIdParamSchema), quiz.deleteQuiz);
