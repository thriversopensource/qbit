import { Router } from 'express';
import * as admin from '../controller/admin.controller.js';
import { requireAdmin, requireAuth } from '../middlewares/auth.middleware.js';
import { validateBody, validateParams } from '../middlewares/validate.middleware.js';
import { categoryIdParamSchema, categorySchema } from '../validations/admin.validation.js';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);
adminRouter.get('/categories', admin.listCategories);
adminRouter.post('/categories', validateBody(categorySchema), admin.addCategory);
adminRouter.delete('/categories/:id', validateParams(categoryIdParamSchema), admin.removeCategory);
