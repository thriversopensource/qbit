import { QuizModel, type QuizRecord } from '../models/quiz.model.js';
import type { QuizInput } from '../validations/quiz.validation.js';

/** Every query is scoped by hostId, so ownership cannot be forgotten by a caller. */
export const quizRepository = {
  create: async (hostId: string, quiz: QuizInput): Promise<QuizRecord> =>
    (await QuizModel.create({ ...quiz, hostId })).toObject() as unknown as QuizRecord,

  listByHost: (hostId: string) =>
    QuizModel.find({ hostId }).sort({ updatedAt: -1 }).limit(200).lean<QuizRecord[]>().exec(),

  findOwned: (id: string, hostId: string) => QuizModel.findOne({ _id: id, hostId }).lean<QuizRecord>().exec(),

  updateOwned: (id: string, hostId: string, quiz: QuizInput) =>
    QuizModel.findOneAndUpdate(
      { _id: id, hostId },
      { $set: quiz },
      { returnDocument: 'after', runValidators: true },
    )
      .lean<QuizRecord>()
      .exec(),

  deleteOwned: async (id: string, hostId: string): Promise<boolean> =>
    (await QuizModel.deleteOne({ _id: id, hostId })).deletedCount === 1,

  replaceByTitle: (hostId: string, quiz: QuizInput) =>
    QuizModel.findOneAndUpdate(
      { hostId, title: quiz.title },
      { $set: quiz },
      { upsert: true, returnDocument: 'after' },
    )
      .lean<QuizRecord>()
      .orFail()
      .exec(),
};
