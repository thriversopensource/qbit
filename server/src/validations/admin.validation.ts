import { z } from 'zod';

export const categorySchema = z.object({ name: z.string().trim().min(2).max(40) });
export const categoryIdParamSchema = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) });
