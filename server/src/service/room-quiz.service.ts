import type { Question } from '../models/quiz.model.js';
import { roomRedisRepository as rooms } from '../repository/room-redis.repository.js';
import { HttpError } from '../utils/http-error.js';
import type { PublicQuestion, RoomQuiz } from '../utils/room-types.js';

export const roomNotFound = () => new HttpError(404, 'ROOM_NOT_FOUND', 'No live room has this code');

export function toPublicQuestion({ correctOptionId: _secret, ...question }: Question): PublicQuestion {
  return question;
}

/**
 * A room's quiz never changes, so each process keeps recent ones instead of re-reading the JSON on
 * every sync. createdAt tells apart two rooms that reused a code.
 */
const quizCache = new Map<string, { createdAt: number; quiz: RoomQuiz }>();
const QUIZ_CACHE_SIZE = 500;

export async function getRoomQuiz(code: string, createdAt: number): Promise<RoomQuiz> {
  const cached = quizCache.get(code);
  if (cached?.createdAt === createdAt) return cached.quiz;
  const quiz = await rooms.getQuiz(code);
  if (!quiz) throw roomNotFound();
  quizCache.delete(code);
  quizCache.set(code, { createdAt, quiz });
  if (quizCache.size > QUIZ_CACHE_SIZE) quizCache.delete(quizCache.keys().next().value!);
  return quiz;
}
