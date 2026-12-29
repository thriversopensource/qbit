import { matchRepository } from '../repository/match.repository.js';
import { roomRedisRepository as rooms } from '../repository/room-redis.repository.js';

/** Copies a finished room from Redis into one MongoDB document. Repeating it changes nothing. */
export async function archiveMatch(roomCode: string): Promise<void> {
  const [state, quiz, players, ranking] = await Promise.all([
    rooms.getState(roomCode),
    rooms.getQuiz(roomCode),
    rooms.getPlayers(roomCode),
    rooms.getRanking(roomCode),
  ]);
  if (!state || !quiz) throw new Error(`Room ${roomCode} expired before it was archived`);
  if (state.phase !== 'FINISHED' || !state.matchStartedAt || !state.finishedAt) {
    throw new Error(`Room ${roomCode} is not finished`);
  }

  const played = quiz.questions.slice(0, state.qIndex + 1);
  const questionStats = await Promise.all(
    played.map(async (question, qIndex) => ({
      qIndex,
      questionId: question.questionId,
      prompt: question.prompt,
      correctOptionId: question.correctOptionId,
      ...(await rooms.getCounts(roomCode, qIndex)),
    })),
  );

  await matchRepository.saveOnce({
    roomCode,
    quizId: state.quizId,
    hostId: state.hostId,
    title: state.title,
    totalPlayers: ranking.length,
    leaderboard: ranking.map((row) => ({
      ...row,
      correctCount: players.get(row.userId)?.correctCount ?? 0,
    })),
    questionStats,
    startedAt: new Date(state.matchStartedAt),
    finishedAt: new Date(state.finishedAt),
  });
}
