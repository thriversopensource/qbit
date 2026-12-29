import type { RequestHandler } from 'express';
import { env } from '../configs/env.js';

export const getHealth: RequestHandler = (_req, res) => {
  res.json({ status: 'ok', instanceId: env.INSTANCE_ID, uptime: process.uptime() });
};
