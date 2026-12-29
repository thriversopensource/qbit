import { randomInt } from 'node:crypto';
import { cancelRoomCleanup, scheduleRoomCleanup } from '../configs/queue.config.js';
import { roomRedisRepository as rooms } from '../repository/room-redis.repository.js';
import { broadcast } from '../utils/broadcast.js';
import { HttpError } from '../utils/http-error.js';
import type { Identity } from '../utils/jwt.js';
import { createRoomThrottle } from '../utils/throttle.js';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '../validations/room.validation.js';
import { quizService } from './quiz.service.js';
import { getRoomQuiz, roomNotFound, toPublicQuestion } from './room-quiz.service.js';

const PRESENCE_WINDOW_MS = 250;

function randomCode(): string {
  return Array.from({ length: ROOM_CODE_LENGTH }, () => ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)]).join('');
}

const announcePresence = createRoomThrottle('presence', PRESENCE_WINDOW_MS, async (code) => {
  const players = await rooms.getPlayers(code);
  const roster = [...players].map(([userId, { displayName, connected }]) => ({ userId, displayName, connected }));
  broadcast.toHost(code, 'room:roster', { players: roster });
  broadcast.toRoom(code, 'room:presence', {
    onlinePlayers: roster.filter((p) => p.connected).length,
    totalPlayers: roster.length,
  });
});

export const roomService = {
  /** The only MongoDB read in a room's life, apart from archiving it. */
  async create(hostId: string, quizId: string): Promise<{ roomCode: string }> {
    const { id, title, questions } = await quizService.get(hostId, quizId);
    for (let attempt = 0; attempt < 10; attempt++) {
      const roomCode = randomCode();
      if (await rooms.create(roomCode, hostId, { id, title, questions })) return { roomCode };
    }
    throw new Error('Could not allocate a room code');
  },

  /**
   * Attaches a socket to a room as its host or as a player. With mustExist, an unknown player is
   * rejected instead of added.
   */
  async enter(code: string, user: Identity, socketId: string, mustExist: boolean): Promise<'host' | 'player'> {
    const state = await rooms.getState(code);
    if (!state) throw roomNotFound();
    if (state.hostId === user.userId) {
      await rooms.setHostSocket(code, socketId);
      await cancelRoomCleanup(code);
      return 'host';
    }

    const allowNew = !mustExist && state.phase !== 'FINISHED';
    if (!(await rooms.playerOnline(code, user, socketId, allowNew))) {
      throw state.phase === 'FINISHED'
        ? new HttpError(409, 'ROOM_FINISHED', 'This match has already finished')
        : new HttpError(403, 'NOT_JOINED', 'Join the room first');
    }
    announcePresence(code);
    return 'player';
  },

  async leave(code: string, user: Identity, socketId: string, role: 'host' | 'player'): Promise<void> {
    if (role === 'host') {
      if (await rooms.releaseHost(code, socketId)) await scheduleRoomCleanup(code);
      return;
    }
    if (await rooms.playerOffline(code, user.userId, socketId)) announcePresence(code);
  },

  async snapshot(code: string, user: Identity) {
    const { state, player, score, rank, totalPlayers, onlinePlayers } = await rooms.getSnapshot(code, user.userId);
    if (!state) throw roomNotFound();
    const isHost = state.hostId === user.userId;
    const quiz = await getRoomQuiz(code, state.createdAt);
    const question = quiz.questions[state.qIndex];

    const answered = player?.last?.qIndex === state.qIndex ? player.last : null;
    // Until the round locks, a raised score or rank would tell the player they were right.
    const hidden = state.phase === 'ACTIVE' && answered !== null;

    return {
      roomCode: code,
      role: isHost ? ('host' as const) : ('player' as const),
      phase: state.phase,
      title: state.title,
      qIndex: state.qIndex,
      totalQuestions: state.totalQuestions,
      totalPlayers,
      onlinePlayers,
      question: question ? toPublicQuestion(question) : null,
      durationMs: question ? question.timeLimitSec * 1000 : 0,
      remainingMs: state.phase === 'ACTIVE' ? Math.max(0, state.endsAt - Date.now()) : 0,
      lock: state.lastLock,
      board: state.lastBoard,
      me: player && {
        userId: user.userId,
        displayName: player.displayName,
        score: hidden ? score - answered.earned : score,
        rank: hidden ? null : rank,
        answer: answered && {
          optionId: answered.optionId,
          earned: state.phase === 'ACTIVE' ? null : answered.earned,
        },
      },
      host: isHost
        ? {
            roster: [...(await rooms.getPlayers(code))].map(([userId, p]) => ({
              userId,
              displayName: p.displayName,
              connected: p.connected,
            })),
            progress: await rooms.getProgress(code, Math.max(0, state.qIndex)),
          }
        : null,
    };
  },
};
export type RoomSnapshot = Awaited<ReturnType<typeof roomService.snapshot>>;
