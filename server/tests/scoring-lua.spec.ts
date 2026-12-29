import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connectMongo, disconnectMongo } from '../src/configs/mongo.config.js';
import { redis } from '../src/configs/redis.config.js';
import { roomRedisRepository as rooms } from '../src/repository/room-redis.repository.js';
import { withQuestionIds } from '../src/service/quiz.service.js';
import type { RoomQuiz } from '../src/utils/room-types.js';
import { quizInput } from './fixtures.js';

const CODE = 'TEST22';
const T0 = 1_800_000_000_000;
const LIMIT = 20_000;
const mongoCommands: string[] = [];

const submit = (userId: string, optionId: 'A' | 'B', at: number, qIndex = 0) =>
  rooms.submitAnswer(CODE, userId, qIndex, optionId, at);

beforeAll(async () => {
  await connectMongo();
  // Emits an event for every command the driver sends, whoever sends it.
  const client = mongoose.connection.getClient();
  const topology = client as unknown as { on(event: 'commandStarted', fn: (e: { commandName: string }) => void): void };
  topology.on('commandStarted', (event) => mongoCommands.push(event.commandName));
});
afterAll(async () => {
  await redis.flushdb();
  await disconnectMongo();
  await redis.quit();
});

beforeEach(async () => {
  await redis.flushdb();
  const quiz: RoomQuiz = { id: 'quiz', title: 'Lua', questions: withQuestionIds(quizInput()).questions as RoomQuiz['questions'] };
  expect(await rooms.create(CODE, 'host', quiz)).toBe(true);
  for (const userId of ['u1', 'u2', 'u3']) {
    expect(await rooms.playerOnline(CODE, { userId, displayName: userId }, `s-${userId}`, true)).toBe(true);
  }
  expect(await rooms.startQuestion(CODE, 0, T0, LIMIT)).toBe(true);
});

describe('submit-answer.lua', () => {
  it('accepts exactly 1 of 20 parallel submissions from one player', async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => submit('u1', 'B', T0 + 5_000)));
    expect(results.filter((r) => r.status === 'ACCEPTED')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'ALREADY_ANSWERED')).toHaveLength(19);
    // 1000 base + floor(1000 * 15000/20000)
    expect(await redis.zscore(`room:{${CODE}}:leaderboard`, 'u1')).toBe('1750');
    expect(await rooms.getCounts(CODE, 0)).toEqual({ optionCounts: { A: 0, B: 1, C: 0, D: 0 }, totalAnswered: 1 });
    expect((await rooms.getPlayers(CODE)).get('u1')?.correctCount).toBe(1);
  });

  it('honours the 150ms grace, pays no bonus in it, and rejects anything later', async () => {
    expect(await submit('u1', 'B', T0 + LIMIT + 150)).toMatchObject({ status: 'ACCEPTED', earned: 1000 });
    expect(await submit('u2', 'B', T0 + LIMIT + 151)).toMatchObject({ ok: false, status: 'ROUND_CLOSED' });
    expect(await redis.zscore(`room:{${CODE}}:leaderboard`, 'u2')).toBe('0');
  });

  it('tallies wrong answers without scoring them', async () => {
    expect(await submit('u1', 'A', T0)).toMatchObject({ status: 'ACCEPTED', earned: 0, totalAnswered: 1 });
    expect(await submit('u2', 'B', T0)).toMatchObject({ earned: 2000, totalAnswered: 2 });
    expect((await rooms.getRanking(CODE)).map((r) => [r.userId, r.score])).toEqual([['u2', 2000], ['u3', 0], ['u1', 0]]);
  });

  it('rejects other questions, other phases and players who never joined', async () => {
    expect((await submit('u1', 'B', T0, 1)).status).toBe('ROUND_CLOSED');
    expect((await submit('ghost', 'B', T0)).status).toBe('NOT_JOINED');
    expect(await rooms.transition(CODE, 'LOCKED', ['ACTIVE'])).toBe(true);
    expect((await submit('u1', 'B', T0)).status).toBe('ROUND_CLOSED');
  });

  it('sends nothing to MongoDB during an answer burst', async () => {
    await mongoose.connection.db!.admin().ping();
    expect(mongoCommands).toContain('ping'); // the monitor works
    mongoCommands.length = 0;

    const users = Array.from({ length: 200 }, (_, i) => `burst-${i}`);
    await Promise.all(users.map((userId) => rooms.playerOnline(CODE, { userId, displayName: userId }, userId, true)));
    const results = await Promise.all(users.flatMap((u) => [submit(u, 'B', T0 + 1), submit(u, 'B', T0 + 1)]));
    expect(results.filter((r) => r.ok)).toHaveLength(200);
    expect(mongoCommands).toEqual([]);
  });
});

describe('room lifecycle', () => {
  it('puts a 2 hour TTL on every key and never hands out a live code', async () => {
    await submit('u1', 'B', T0);
    const all = await redis.keys(`room:{${CODE}}:*`);
    expect(all.length).toBeGreaterThan(8);
    for (const key of all) {
      const ttl = await redis.ttl(key);
      expect(ttl, key).toBeGreaterThan(1700);
      expect(ttl, key).toBeLessThanOrEqual(7200);
    }
    expect(await rooms.create(CODE, 'someone-else', { id: 'x', title: 'x', questions: [] })).toBe(false);
  });

  it('only starts the next question, and only from LOBBY or LEADERBOARD', async () => {
    expect(await rooms.startQuestion(CODE, 1, T0, LIMIT)).toBe(false);
    await rooms.transition(CODE, 'LOCKED', ['ACTIVE']);
    expect(await rooms.startQuestion(CODE, 1, T0, LIMIT)).toBe(false);
    await rooms.transition(CODE, 'LEADERBOARD', ['LOCKED']);
    expect(await rooms.startQuestion(CODE, 2, T0, LIMIT)).toBe(false);
    const starts = await Promise.all([1, 1, 1].map((q) => rooms.startQuestion(CODE, q, T0, LIMIT)));
    expect(starts.filter(Boolean)).toHaveLength(1);
  });

  it('keeps a player online when an old socket closes after a new one opened', async () => {
    await rooms.playerOnline(CODE, { userId: 'u1', displayName: 'u1' }, 'new-socket', false);
    expect(await rooms.playerOffline(CODE, 'u1', 's-u1')).toBe(false);
    expect((await rooms.getSnapshot(CODE, 'u1')).onlinePlayers).toBe(3);
    expect(await rooms.playerOffline(CODE, 'u1', 'new-socket')).toBe(true);
    expect((await rooms.getSnapshot(CODE, 'u1')).onlinePlayers).toBe(2);
  });
});
