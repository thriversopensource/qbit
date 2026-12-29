import type { RequestHandler } from 'express';
import { currentUser } from '../middlewares/auth.middleware.js';
import { categoryService } from '../service/category.service.js';
import { quizService } from '../service/quiz.service.js';

type ById = RequestHandler<{ id: string }>;

export const createQuiz: RequestHandler = async (req, res) => {
  res.status(201).json(await quizService.create(currentUser(res).userId, req.body));
};

export const listQuizzes: RequestHandler = async (_req, res) => {
  res.json(await quizService.list(currentUser(res).userId));
};

export const listCategories: RequestHandler = async (_req, res) => {
  res.json(await categoryService.names());
};

export const getQuiz: ById = async (req, res) => {
  res.json(await quizService.get(currentUser(res).userId, req.params.id));
};

export const updateQuiz: ById = async (req, res) => {
  res.json(await quizService.update(currentUser(res).userId, req.params.id, req.body));
};

export const deleteQuiz: ById = async (req, res) => {
  await quizService.remove(currentUser(res).userId, req.params.id);
  res.status(204).end();
};
