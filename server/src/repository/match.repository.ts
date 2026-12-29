import { MatchResultModel, type MatchResultRecord } from '../models/match-result.model.js';

export type NewMatchResult = Omit<MatchResultRecord, '_id' | 'quizId' | 'hostId'> & {
  quizId: string;
  hostId: string;
};

export type MatchSummaryRecord = Pick<
  MatchResultRecord,
  'roomCode' | 'title' | 'totalPlayers' | 'startedAt' | 'finishedAt'
>;

export const matchRepository = {
  /** Newest first. The answers stay behind: only the number of questions is read. */
  listByHost: (hostId: string, before: Date | undefined, limit: number) =>
    MatchResultModel.find({ hostId, ...(before ? { finishedAt: { $lt: before } } : {}) })
      .sort({ finishedAt: -1 })
      .limit(limit)
      .select({
        roomCode: 1,
        title: 1,
        totalPlayers: 1,
        startedAt: 1,
        finishedAt: 1,
        questionCount: { $size: '$questionStats' },
      })
      .lean<(MatchSummaryRecord & { questionCount: number })[]>()
      .exec(),

  countByHost: (hostId: string) => MatchResultModel.countDocuments({ hostId }).exec(),

  /** Room codes can be reused once a room expires, so the newest match wins. */
  findLatestByRoom: (roomCode: string) =>
    MatchResultModel.findOne({ roomCode }).sort({ finishedAt: -1 }).lean<MatchResultRecord>().exec(),

  /** Idempotent: repeating it for the same match changes nothing. */
  saveOnce: async (match: NewMatchResult): Promise<void> => {
    await MatchResultModel.updateOne(
      { roomCode: match.roomCode, startedAt: match.startedAt },
      { $setOnInsert: match },
      { upsert: true, runValidators: true },
    ).exec();
  },
};
