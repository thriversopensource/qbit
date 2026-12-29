import {
  cancelRoomCleanup,
  cancelRoundLock,
  enqueueArchive,
  scheduleRoundLock,
} from '../configs/queue.config.js';
import type { OptionId } from '../models/quiz.model.js';
import { GRACE_MS, roomRedisRepository as rooms } from '../repository/room-redis.repository.js';
import { broadcast } from '../utils/broadcast.js';
import { HttpError } from '../utils/http-error.js';
import { logger } from '../utils/logger.js';
import type { Board, RoomState } from '../utils/room-types.js';
import { createRoomThrottle } from '../utils/throttle.js';
import { getRoomQuiz, roomNotFound, toPublicQuestion } from './room-quiz.service.js';

const PROGRESS_WINDOW_MS = 250;
const TOP_SIZE = 10;

async function requireHostRoom(code: string, userId: string): Promise<RoomState> {
  const state = await rooms.getState(code);
  if (!state) throw roomNotFound();
  if (state.hostId !== userId) throw new HttpError(403, 'NOT_HOST', 'Only the host can do this');
  return state;
}

async function buildBoard(code: string, state: RoomState): Promise<Board> {
  const [top, totalPlayers] = await Promise.all([rooms.getRanking(code, TOP_SIZE), rooms.countPlayers(code)]);
  const board = { top, totalPlayers, isLastQuestion: state.qIndex + 1 >= state.totalQuestions };
  await rooms.saveBoard(code, board);
  return board;
}

const announceProgress = createRoomThrottle('progress', PROGRESS_WINDOW_MS, async (code) => {
  const state = await rooms.getState(code);
  if (state?.phase !== 'ACTIVE') return;
  broadcast.toHost(code, 'question:progress', {
    qIndex: state.qIndex,
    ...(await rooms.getProgress(code, state.qIndex)),
  });
});

/**
 * Safe to call from anywhere, any number of times: the Lua script lets one caller through per
 * question and ignores calls for a question that is no longer active. `resend` also repeats a
 * broadcast that was never confirmed, for when the process that locked the round died.
 */
export async function lockRound(code: string, qIndex: number, resend = false): Promise<boolean> {
  const { status, result } = await rooms.lockRound(code, qIndex);
  if (!result || !(status === 'LOCKED' || (resend && status === 'UNSENT'))) return false;
  broadcast.toRoom(code, 'question:locked', result);
  await rooms.markLockSent(code, qIndex);
  return true;
}

async function lockEarly(code: string, qIndex: number): Promise<boolean> {
  const locked = await lockRound(code, qIndex);
  if (locked) await cancelRoundLock(code, qIndex);
  return locked;
}

/** Closes the room and queues its archival. Safe to repeat if an earlier attempt failed halfway. */
export async function finishRoom(code: string, state: RoomState): Promise<void> {
  const finished = await rooms.transition(code, 'FINISHED', ['LOBBY', 'LOCKED', 'LEADERBOARD']);
  if (!finished && (await rooms.getState(code))?.phase !== 'FINISHED') {
    throw new HttpError(409, 'WRONG_PHASE', 'Lock the current question first');
  }
  // A room closed from the lobby has nothing to archive.
  if (state.matchStartedAt !== null) await enqueueArchive(code);
  broadcast.toRoom(code, 'room:finished', await buildBoard(code, state));
  await cancelRoomCleanup(code);
}

export const roundService = {
  async startQuestion(code: string, hostId: string): Promise<{ qIndex: number }> {
    const state = await requireHostRoom(code, hostId);
    const qIndex = state.qIndex + 1;
    const question = (await getRoomQuiz(code, state.createdAt)).questions[qIndex];
    if (!question) throw new HttpError(409, 'NO_MORE_QUESTIONS', 'That was the last question');

    // Timer first: a crash after this leaves a harmless stale job, never a round without a timer.
    const durationMs = question.timeLimitSec * 1000;
    await scheduleRoundLock(code, qIndex, durationMs + GRACE_MS);
    if (!(await rooms.startQuestion(code, qIndex, Date.now(), durationMs))) {
      throw new HttpError(409, 'WRONG_PHASE', 'The next question cannot start yet');
    }
    broadcast.toRoom(code, 'question:started', {
      qIndex,
      totalQuestions: state.totalQuestions,
      question: toPublicQuestion(question),
      durationMs,
      remainingMs: durationMs,
    });
    await rooms.touch(code, state.totalQuestions);
    return { qIndex };
  },

  /** The result never says whether the answer was right. */
  async submitAnswer(code: string, userId: string, qIndex: number, optionId: OptionId) {
    const { ok, status, totalAnswered } = await rooms.submitAnswer(code, userId, qIndex, optionId);
    if (ok) {
      announceProgress(code);
      // Not awaited, so the last player's ACK does not wait for the lock. The timer is the fallback.
      rooms
        .everyoneAnswered(code, qIndex, totalAnswered)
        .then((all) => (all ? lockEarly(code, qIndex) : false))
        .catch((err: unknown) => logger.error({ err, code }, 'early lock failed'));
    }
    return { accepted: ok, status };
  },

  async lockNow(code: string, hostId: string): Promise<void> {
    const state = await requireHostRoom(code, hostId);
    if (!(await lockEarly(code, state.qIndex))) {
      throw new HttpError(409, 'WRONG_PHASE', 'No question is running');
    }
  },

  async showLeaderboard(code: string, hostId: string): Promise<void> {
    const state = await requireHostRoom(code, hostId);
    if (!(await rooms.transition(code, 'LEADERBOARD', ['LOCKED']))) {
      throw new HttpError(409, 'WRONG_PHASE', 'The round has to lock first');
    }
    broadcast.toRoom(code, 'room:leaderboard', await buildBoard(code, state));
  },

  async finish(code: string, hostId: string): Promise<void> {
    await finishRoom(code, await requireHostRoom(code, hostId));
  },
};
