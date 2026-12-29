import type { OptionId, Question } from '../models/quiz.model.js';

export type Phase = 'LOBBY' | 'ACTIVE' | 'LOCKED' | 'LEADERBOARD' | 'FINISHED';
export type OptionCounts = Record<OptionId, number>;

/** The quiz as frozen into Redis when the room is created. */
export interface RoomQuiz {
  id: string;
  title: string;
  questions: Question[];
}

export interface LockResult {
  qIndex: number;
  correctOptionId: OptionId;
  optionCounts: OptionCounts;
  totalAnswered: number;
}

export interface BoardRow {
  rank: number;
  userId: string;
  displayName: string;
  score: number;
}

export interface Board {
  top: BoardRow[];
  totalPlayers: number;
  isLastQuestion: boolean;
}

export interface RoomState {
  phase: Phase;
  quizId: string;
  hostId: string;
  title: string;
  /** -1 until the first question starts. */
  qIndex: number;
  totalQuestions: number;
  createdAt: number;
  startedAt: number;
  endsAt: number;
  matchStartedAt: number | null;
  finishedAt: number | null;
  hostSocketId: string | null;
  lastLock: LockResult | null;
  lastBoard: Board | null;
}

export interface Player {
  displayName: string;
  connected: boolean;
  correctCount: number;
  socketId?: string;
  last?: { qIndex: number; optionId: OptionId; earned: number };
}

export interface RosterRow {
  userId: string;
  displayName: string;
  connected: boolean;
}

export type SubmitStatus = 'ACCEPTED' | 'ROUND_CLOSED' | 'ALREADY_ANSWERED' | 'NOT_JOINED';

/** A question as players may see it: never the correct option. */
export type PublicQuestion = Omit<Question, 'correctOptionId'>;

export interface QuestionStarted {
  qIndex: number;
  totalQuestions: number;
  question: PublicQuestion;
  durationMs: number;
  remainingMs: number;
}
