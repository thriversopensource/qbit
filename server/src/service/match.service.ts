import { matchRepository, type MatchSummaryRecord } from '../repository/match.repository.js';
import { HttpError } from '../utils/http-error.js';
import type { Identity } from '../utils/jwt.js';

const PAGE_SIZE = 20;

const summary = (match: MatchSummaryRecord) => ({
  roomCode: match.roomCode,
  title: match.title,
  totalPlayers: match.totalPlayers,
  startedAt: match.startedAt,
  finishedAt: match.finishedAt,
});

export const matchService = {
  /** One page of the host's finished matches, and how many there are altogether. */
  async list(hostId: string, before?: Date) {
    const [total, matches] = await Promise.all([
      matchRepository.countByHost(hostId),
      matchRepository.listByHost(hostId, before, PAGE_SIZE),
    ]);
    return { total, matches: matches.map((m) => ({ ...summary(m), questionCount: m.questionCount })) };
  },

  /** Visible to the host and to anyone who played in the match. */
  async get(user: Identity, roomCode: string) {
    const match = await matchRepository.findLatestByRoom(roomCode);
    const allowed =
      match &&
      (String(match.hostId) === user.userId || match.leaderboard.some((row) => row.userId === user.userId));
    if (!allowed) throw new HttpError(404, 'MATCH_NOT_FOUND', 'Match report not found');
    return {
      ...summary(match),
      quizId: String(match.quizId),
      leaderboard: match.leaderboard,
      questionStats: match.questionStats,
    };
  },
};
