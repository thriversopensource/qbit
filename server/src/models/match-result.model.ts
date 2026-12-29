import { model, Schema, type Types } from 'mongoose';
import { OPTION_IDS, type OptionId } from './quiz.model.js';

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  score: number;
  correctCount: number;
}

export interface QuestionStat {
  qIndex: number;
  questionId: string;
  prompt: string;
  correctOptionId: OptionId;
  optionCounts: Record<OptionId, number>;
  totalAnswered: number;
}

export interface MatchResultRecord {
  _id: Types.ObjectId;
  roomCode: string;
  quizId: Types.ObjectId;
  hostId: Types.ObjectId;
  title: string;
  totalPlayers: number;
  leaderboard: LeaderboardEntry[];
  questionStats: QuestionStat[];
  startedAt: Date;
  finishedAt: Date;
}

const leaderboardEntrySchema = new Schema(
  {
    rank: { type: Number, required: true },
    userId: { type: String, required: true },
    displayName: { type: String, required: true },
    score: { type: Number, required: true },
    correctCount: { type: Number, required: true },
  },
  { _id: false },
);

const questionStatSchema = new Schema(
  {
    qIndex: { type: Number, required: true },
    questionId: { type: String, required: true },
    prompt: { type: String, required: true },
    correctOptionId: { type: String, enum: OPTION_IDS, required: true },
    optionCounts: {
      type: new Schema({ A: Number, B: Number, C: Number, D: Number }, { _id: false }),
      required: true,
    },
    totalAnswered: { type: Number, required: true },
  },
  { _id: false },
);

const matchResultSchema = new Schema({
  roomCode: { type: String, required: true, index: true },
  quizId: { type: Schema.Types.ObjectId, ref: 'Quiz', required: true },
  hostId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true },
  totalPlayers: { type: Number, required: true },
  leaderboard: { type: [leaderboardEntrySchema], required: true },
  questionStats: { type: [questionStatSchema], required: true },
  startedAt: { type: Date, required: true },
  finishedAt: { type: Date, required: true },
});

// A host's history, newest first.
matchResultSchema.index({ hostId: 1, finishedAt: -1 });
// Makes archival idempotent: a retried job hits the same document instead of adding another.
matchResultSchema.index({ roomCode: 1, startedAt: 1 }, { unique: true });

export const MatchResultModel = model('MatchResult', matchResultSchema);
