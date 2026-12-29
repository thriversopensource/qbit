import { randomUUID } from 'node:crypto';
import type { QuizRecord } from '../models/quiz.model.js';
import { quizRepository } from '../repository/quiz.repository.js';
import { categoryService } from './category.service.js';
import { HttpError } from '../utils/http-error.js';
import type { QuizInput } from '../validations/quiz.validation.js';

/** Another host's quiz looks the same as a missing one, so ids cannot be probed. */
const notFound = () => new HttpError(404, 'QUIZ_NOT_FOUND', 'Quiz not found');

function toDto(quiz: QuizRecord) {
  const { _id, hostId, title, category, questions, createdAt, updatedAt } = quiz;
  return { id: String(_id), hostId: String(hostId), title, category, questions, createdAt, updatedAt };
}
export type QuizDto = ReturnType<typeof toDto>;

export function withQuestionIds(input: QuizInput): QuizInput {
  return {
    ...input,
    questions: input.questions.map((question) => ({
      ...question,
      questionId: question.questionId ?? randomUUID(),
      options: [...question.options].sort((a, b) => a.id.localeCompare(b.id)),
    })),
  };
}

const unknownCategory = () => new HttpError(400, 'UNKNOWN_CATEGORY', 'Choose one of the listed categories');

export const quizService = {
  async create(hostId: string, input: QuizInput) {
    if (!(await categoryService.exists(input.category))) throw unknownCategory();
    return toDto(await quizRepository.create(hostId, withQuestionIds(input)));
  },

  list: async (hostId: string) =>
    (await quizRepository.listByHost(hostId)).map((quiz) => {
      const { questions, ...summary } = toDto(quiz);
      return { ...summary, questionCount: questions.length };
    }),

  async get(hostId: string, id: string) {
    const quiz = await quizRepository.findOwned(id, hostId);
    if (!quiz) throw notFound();
    return toDto(quiz);
  },

  async update(hostId: string, id: string, input: QuizInput) {
    // A quiz may keep a category that has since been removed.
    if (!(await categoryService.exists(input.category))) {
      const current = await quizRepository.findOwned(id, hostId);
      if (!current) throw notFound();
      if (current.category !== input.category) throw unknownCategory();
    }
    const quiz = await quizRepository.updateOwned(id, hostId, withQuestionIds(input));
    if (!quiz) throw notFound();
    return toDto(quiz);
  },

  async remove(hostId: string, id: string) {
    if (!(await quizRepository.deleteOwned(id, hostId))) throw notFound();
  },
};
