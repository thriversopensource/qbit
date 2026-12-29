import { z } from 'zod';
import { optionIdSchema } from './quiz.validation.js';

/** No 0/O or 1/I: codes get read aloud and typed from a projector. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;

export const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`), 'invalid room code');

export const roomCodeParamSchema = z.object({ roomCode: roomCodeSchema });

export const createRoomSchema = z.object({ quizId: z.string().regex(/^[a-f\d]{24}$/i) });

/** Socket payload for room:join and room:sync_state. */
export const roomPayloadSchema = z.object({ roomCode: roomCodeSchema });

export const submitAnswerSchema = z.object({
  qIndex: z.number().int().min(0).max(49),
  optionId: optionIdSchema,
});
