export const OPTION_IDS = ['A', 'B', 'C', 'D'] as const;
export type OptionId = (typeof OPTION_IDS)[number];

export interface User {
  userId: string;
  role: 'host' | 'player';
  displayName: string;
  email?: string;
  isAdmin?: true;
  /** Hosts only. False until they open the link in the email. */
  emailVerified?: boolean;
  /** A new address that is not confirmed yet. */
  pendingEmail?: string;
}

export interface Category {
  id: string;
  name: string;
}

export interface Session {
  token: string;
  user: User;
}

export interface QuizOption {
  id: OptionId;
  text: string;
}

export interface Question {
  questionId?: string;
  prompt: string;
  codeSnippet?: string;
  codeLanguage?: string;
  options: QuizOption[];
  correctOptionId: OptionId;
  timeLimitSec: number;
  basePoints: number;
}

export interface QuizInput {
  title: string;
  category: string;
  questions: Question[];
}

export interface Quiz extends QuizInput {
  id: string;
}

export interface QuizSummary {
  id: string;
  title: string;
  category: string;
  questionCount: number;
  updatedAt: string;
}

export type Phase = 'LOBBY' | 'ACTIVE' | 'LOCKED' | 'LEADERBOARD' | 'FINISHED';
export type OptionCounts = Record<OptionId, number>;
export type PublicQuestion = Omit<Question, 'correctOptionId'>;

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
  correctCount?: number;
}

export interface Board {
  top: BoardRow[];
  totalPlayers: number;
  isLastQuestion: boolean;
}

export interface RosterRow {
  userId: string;
  displayName: string;
  connected: boolean;
}

export interface Progress {
  totalAnswered: number;
  connectedPlayers: number;
}

export interface PlayerState {
  userId: string;
  displayName: string;
  score: number;
  /** Null while the round is running and this player has answered. */
  rank: number | null;
  /** `earned` is null until the round locks. */
  answer: { optionId: OptionId; earned: number | null } | null;
}

export interface RoomSnapshot {
  roomCode: string;
  role: 'host' | 'player';
  phase: Phase;
  title: string;
  qIndex: number;
  totalQuestions: number;
  totalPlayers: number;
  onlinePlayers: number;
  question: PublicQuestion | null;
  durationMs: number;
  remainingMs: number;
  lock: LockResult | null;
  board: Board | null;
  me: PlayerState | null;
  host: { roster: RosterRow[]; progress: Progress } | null;
}

export interface QuestionStarted {
  qIndex: number;
  totalQuestions: number;
  question: PublicQuestion;
  durationMs: number;
  remainingMs: number;
}

export interface MatchSummary {
  roomCode: string;
  title: string;
  totalPlayers: number;
  questionCount: number;
  startedAt: string;
  finishedAt: string;
}

export interface MatchHistory {
  total: number;
  matches: MatchSummary[];
}

export interface MatchReport {
  roomCode: string;
  title: string;
  totalPlayers: number;
  startedAt: string;
  finishedAt: string;
  leaderboard: BoardRow[];
  questionStats: (LockResult & { questionId: string; prompt: string })[];
}
