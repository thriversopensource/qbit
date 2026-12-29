import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';

import { HttpError } from '../utils/http-error.js';

function parse<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const path = issue?.path.join('.');
  throw new HttpError(400, 'VALIDATION', `${path ? `${path}: ` : ''}${issue?.message ?? 'Invalid input'}`);
}

/** Replaces the body with its parsed form, so unknown keys never reach a controller. */
export function validateBody(schema: ZodType): RequestHandler {
  return (req, _res, next) => {
    req.body = parse(schema, req.body);
    next();
  };
}

export function validateParams(schema: ZodType<Record<string, string>>): RequestHandler {
  return (req, _res, next) => {
    req.params = parse(schema, req.params);
    next();
  };
}
