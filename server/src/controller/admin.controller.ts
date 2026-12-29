import type { RequestHandler } from 'express';
import { categoryService } from '../service/category.service.js';

export const listCategories: RequestHandler = async (_req, res) => {
  res.json(await categoryService.list());
};

export const addCategory: RequestHandler = async (req, res) => {
  res.status(201).json(await categoryService.add(req.body.name));
};

export const removeCategory: RequestHandler<{ id: string }> = async (req, res) => {
  await categoryService.remove(req.params.id);
  res.status(204).end();
};
