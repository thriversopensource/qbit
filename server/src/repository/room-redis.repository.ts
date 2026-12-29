import { redis } from '../configs/redis.config.js';
import type { OptionId } from '../models/quiz.model.js';
import { defineLua } from '../utils/lua.js';
import type {
  Board,
  BoardRow,
  LockResult,
  OptionCounts,
  Phase,
  Player,
  RoomQuiz,
  RoomState,
  SubmitStatus,
} from '../utils/room-types.js';

/** Sliding: refreshed every time the room moves on. */
export const ROOM_TTL_SEC = 7200;
/** Late answers are still accepted for this long, to absorb last-mile network jitter. */
export const GRACE_MS = 150;

/** The {code} hash tag puts all of a room's keys in one Cluster slot, as multi-key Lua needs. */
const keys = {
  state: (code: string) => `room:{${code}}:state`,
  quiz: (code: string) => `room:{${code}}:quiz`,
  players: (code: string) => `room:{${code}}:players`,
  online: (code: string) => `room:{${code}}:online`,
  leaderboard: (code: string) => `room:{${code}}:leaderboard`,
  gate: (code: string, name: string) => `room:{${code}}:gate:${name}`,
  answerKey: (code: string, q: number) => `room:{${code}}:q:${q}:key`,
  answerLock: (code: string, q: number, userId: string) => `room:{${code}}:q:${q}:lock:${userId}`,
  lockExec: (code: string, q: number) => `room:{${code}}:q:${q}:lock_exec`,
  counts: (code: string, q: number) => `room:{${code}}:q:${q}:counts`,
};

const lua = {
  submitAnswer: defineLua(redis, 'submit-answer', 6),
  startQuestion: defineLua(redis, 'start-question', 1),
  lockRound: defineLua(redis, 'lock-round', 4),
  releaseHost: defineLua(redis, 'release-host', 1),
  transition: defineLua(redis, 'transition', 1),
  playerOnline: defineLua(redis, 'player-online', 4),
  playerOffline: defineLua(redis, 'player-offline', 2),
};

const parseJson = <T>(json: string | null | undefined): T | null => (json ? (JSON.parse(json) as T) : null);

function parseState(hash: Record<string, string> | null): RoomState | null {
  if (!hash?.['phase']) return null;
  return {
    phase: hash['phase'] as Phase,
    quizId: hash['quizId'] ?? '',
    hostId: hash['hostId'] ?? '',
    title: hash['title'] ?? '',
    qIndex: Number(hash['qIndex']),
    totalQuestions: Number(hash['totalQuestions']),
    createdAt: Number(hash['createdAt']),
    startedAt: Number(hash['startedAt'] ?? 0),
    endsAt: Number(hash['endsAt'] ?? 0),
    matchStartedAt: hash['matchStartedAt'] ? Number(hash['matchStartedAt']) : null,
    finishedAt: hash['finishedAt'] ? Number(hash['finishedAt']) : null,
    hostSocketId: hash['hostSocketId'] || null,
    lastLock: parseJson<LockResult>(hash['lastLock']),
    lastBoard: parseJson<Board>(hash['lastBoard']),
  };
}

function parseCounts(hash: Record<string, string>): { optionCounts: OptionCounts; totalAnswered: number } {
  const count = (field: string) => Number(hash[field] ?? 0);
  return {
    optionCounts: { A: count('A'), B: count('B'), C: count('C'), D: count('D') },
    totalAnswered: count('total'),
  };
}

/** ioredis reports pipeline errors per command; surface the first instead of reading past it. */
function unwrap(results: [Error | null, unknown][] | null): unknown[] {
  if (!results) throw new Error('Redis transaction aborted');
  return results.map(([err, value]) => {
    if (err) throw err;
    return value;
  });
}

export const roomRedisRepository = {
  /** Returns false if the code is taken. Claiming and caching the quiz is one atomic SET NX. */
  async create(code: string, hostId: string, quiz: RoomQuiz): Promise<boolean> {
    const claimed = await redis.set(keys.quiz(code), JSON.stringify(quiz), 'EX', ROOM_TTL_SEC, 'NX');
    if (!claimed) return false;

    const tx = redis.multi();
    tx.hset(keys.state(code), {
      phase: 'LOBBY',
      quizId: quiz.id,
      hostId,
      title: quiz.title,
      qIndex: -1,
      totalQuestions: quiz.questions.length,
      createdAt: Date.now(),
    });
    tx.expire(keys.state(code), ROOM_TTL_SEC);
    quiz.questions.forEach((question, q) => {
      tx.hset(keys.answerKey(code, q), {
        correctOption: question.correctOptionId,
        basePoints: question.basePoints,
      });
      tx.expire(keys.answerKey(code, q), ROOM_TTL_SEC);
    });
    unwrap(await tx.exec());
    return true;
  },

  async touch(code: string, totalQuestions: number): Promise<void> {
    const pipeline = redis.pipeline();
    for (const key of [keys.state, keys.quiz, keys.players, keys.online, keys.leaderboard]) {
      pipeline.expire(key(code), ROOM_TTL_SEC);
    }
    for (let q = 0; q < totalQuestions; q++) {
      pipeline.expire(keys.answerKey(code, q), ROOM_TTL_SEC);
      pipeline.expire(keys.counts(code, q), ROOM_TTL_SEC);
    }
    unwrap(await pipeline.exec());
  },

  getState: async (code: string) => parseState(await redis.hgetall(keys.state(code))),

  getQuiz: async (code: string) => parseJson<RoomQuiz>(await redis.get(keys.quiz(code))),

  async startQuestion(code: string, qIndex: number, nowMs: number, timeLimitMs: number): Promise<boolean> {
    return (await lua.startQuestion(keys.state(code), qIndex, nowMs, timeLimitMs)) === 1;
  },

  async lockRound(code: string, qIndex: number) {
    const [status, json] = (await lua.lockRound(
      keys.state(code),
      keys.answerKey(code, qIndex),
      keys.lockExec(code, qIndex),
      keys.counts(code, qIndex),
      qIndex,
    )) as ['LOCKED' | 'UNSENT' | 'STALE', string];
    return { status, result: parseJson<LockResult>(json) };
  },

  async markLockSent(code: string, qIndex: number): Promise<void> {
    await redis.set(keys.lockExec(code, qIndex), 'sent', 'EX', 300);
  },

  /** Whether every player who is still connected has answered. */
  async everyoneAnswered(code: string, qIndex: number, totalAnswered: number): Promise<boolean> {
    // Cheap check first: it rules out all but the last few submissions of a round.
    const online = await redis.scard(keys.online(code));
    if (online === 0 || totalAnswered < online) return false;
    // The total also counts players who answered and then left, so confirm one by one.
    const userIds = await redis.smembers(keys.online(code));
    const pipeline = redis.pipeline();
    userIds.forEach((userId) => pipeline.exists(keys.answerLock(code, qIndex, userId)));
    return userIds.length > 0 && unwrap(await pipeline.exec()).every((found) => found === 1);
  },

  async setHostSocket(code: string, socketId: string): Promise<void> {
    await redis.hset(keys.state(code), 'hostSocketId', socketId);
  },

  async releaseHost(code: string, socketId: string): Promise<boolean> {
    return (await lua.releaseHost(keys.state(code), socketId)) === 1;
  },

  async transition(code: string, to: Phase, from: Phase[]): Promise<boolean> {
    return (await lua.transition(keys.state(code), to, Date.now(), ...from)) === 1;
  },

  async submitAnswer(code: string, userId: string, qIndex: number, optionId: OptionId, nowMs = Date.now()) {
    const [ok, status, earned, totalAnswered] = (await lua.submitAnswer(
      keys.state(code),
      keys.answerKey(code, qIndex),
      keys.answerLock(code, qIndex, userId),
      keys.leaderboard(code),
      keys.counts(code, qIndex),
      keys.players(code),
      userId,
      qIndex,
      optionId,
      nowMs,
      GRACE_MS,
      ROOM_TTL_SEC,
    )) as [number, SubmitStatus, number, number];
    return { ok: ok === 1, status, earned, totalAnswered };
  },

  /** Returns false if the room is gone, or the player is unknown and may not be added. */
  async playerOnline(
    code: string,
    player: { userId: string; displayName: string },
    socketId: string,
    allowNew: boolean,
  ): Promise<boolean> {
    const result = await lua.playerOnline(
      keys.state(code),
      keys.players(code),
      keys.online(code),
      keys.leaderboard(code),
      player.userId,
      socketId,
      player.displayName,
      ROOM_TTL_SEC,
      allowNew ? '1' : '0',
    );
    return result === 1;
  },

  async playerOffline(code: string, userId: string, socketId: string): Promise<boolean> {
    return (await lua.playerOffline(keys.players(code), keys.online(code), userId, socketId)) === 1;
  },

  /** Everything one client needs to resume, in a single pipeline. */
  async getSnapshot(code: string, userId: string) {
    const [state, player, score, rank, totalPlayers, online] = unwrap(
      await redis
        .pipeline()
        .hgetall(keys.state(code))
        .hget(keys.players(code), userId)
        .zscore(keys.leaderboard(code), userId)
        .zrevrank(keys.leaderboard(code), userId)
        .zcard(keys.leaderboard(code))
        .scard(keys.online(code))
        .exec(),
    );
    return {
      state: parseState(state as Record<string, string>),
      player: parseJson<Player>(player as string | null),
      score: Number(score ?? 0),
      rank: rank === null ? null : (rank as number) + 1,
      totalPlayers: totalPlayers as number,
      onlinePlayers: online as number,
    };
  },

  async getPlayers(code: string): Promise<Map<string, Player>> {
    const hash = await redis.hgetall(keys.players(code));
    return new Map(Object.entries(hash).map(([userId, json]) => [userId, JSON.parse(json) as Player]));
  },

  /** Highest first. Pass no limit for the full board. */
  async getRanking(code: string, limit?: number): Promise<BoardRow[]> {
    const flat = await redis.zrevrange(keys.leaderboard(code), 0, limit ? limit - 1 : -1, 'WITHSCORES');
    if (flat.length === 0) return [];
    const userIds = flat.filter((_, i) => i % 2 === 0);
    const players = await redis.hmget(keys.players(code), ...userIds);
    return userIds.map((userId, i) => ({
      rank: i + 1,
      userId,
      displayName: parseJson<Player>(players[i])?.displayName ?? 'Player',
      score: Number(flat[i * 2 + 1]),
    }));
  },

  countPlayers: (code: string) => redis.zcard(keys.leaderboard(code)),

  /** Stored so a client that syncs later sees the same board that was broadcast. */
  async saveBoard(code: string, board: Board): Promise<void> {
    await redis.hset(keys.state(code), 'lastBoard', JSON.stringify(board));
  },

  getCounts: async (code: string, qIndex: number) => parseCounts(await redis.hgetall(keys.counts(code, qIndex))),

  async getProgress(code: string, qIndex: number) {
    const [answered, online] = unwrap(
      await redis.pipeline().hget(keys.counts(code, qIndex), 'total').scard(keys.online(code)).exec(),
    );
    return { totalAnswered: Number(answered ?? 0), connectedPlayers: online as number };
  },

  /** True for one caller per window across all API nodes. */
  async openGate(code: string, name: string, windowMs: number): Promise<boolean> {
    return (await redis.set(keys.gate(code, name), '1', 'PX', windowMs, 'NX')) === 'OK';
  },
};
