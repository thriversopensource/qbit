import { z } from 'zod';
import { OPTION_IDS } from '../models/quiz.model.js';

export const optionIdSchema = z.enum(OPTION_IDS);

const questionSchema = z.object({
  questionId: z.uuid().optional(),
  prompt: z.string().trim().min(3).max(500),
  codeSnippet: z.string().max(4000).optional(),
  codeLanguage: z.string().trim().max(30).optional(),
  options: z
    .array(z.object({ id: optionIdSchema, text: z.string().trim().min(1).max(200) }))
    .length(4)
    .refine((options) => new Set(options.map((o) => o.id)).size === 4, 'options must be A, B, C and D'),
  correctOptionId: optionIdSchema,
  timeLimitSec: z.number().int().min(5).max(120),
  basePoints: z.number().int().min(100).max(2000),
});

export const quizSchema = z.object({
  title: z.string().trim().min(3).max(120),
  category: z.string().trim().min(1).max(40),
  questions: z.array(questionSchema).min(1).max(50),
});

export const quizIdParamSchema = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) });

export type QuizInput = z.infer<typeof quizSchema>;
