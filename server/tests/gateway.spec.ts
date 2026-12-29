import { Queue } from 'bullmq';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connectMongo, disconnectMongo } from '../src/configs/mongo.config.js';
import { closeQueues, HOST_GONE_MS, QUEUE_PREFIX, QUEUES } from '../src/configs/queue.config.js';
import { redis } from '../src/configs/redis.config.js';
import { MatchResultModel } from '../src/models/match-result.model.js';
import { startMatchArchiveWorker } from '../src/workers/match-archive.worker.js';
import { startRoomCleanupWorker } from '../src/workers/room-cleanup.worker.js';
import { startRoundTimerWorker } from '../src/workers/round-timer.worker.js';
import { roomRedisRepository as rooms } from '../src/repository/room-redis.repository.js';
import { categoryService } from '../src/service/category.service.js';
import { quizService } from '../src/service/quiz.service.js';
import { signToken, type Identity } from '../src/utils/jwt.js';
import { client, player, sleep, startApi, type Client } from './harness.js';
import { quizInput } from './fixtures.js';

const hostUser: Identity = { userId: String(new mongoose.Types.ObjectId()), role: 'host', displayName: 'Host' };
let api: Awaited<ReturnType<typeof startApi>>;
let quizId: string;
let roomCode: string;
let open: Client[] = [];
let workers: { close(): Promise<void> }[] = [];

async function join(user: Identity): Promise<Client> {
  const c = await client(api.url, user);
  open.push(c);
  expect(await c.send('room:join', { roomCode })).toMatchObject({ ok: true });
  return c;
}

beforeAll(async () => {
  await connectMongo();
  await redis.flushdb();
  api = await startApi();
  workers = [startRoundTimerWorker(), startMatchArchiveWorker(), startRoomCleanupWorker()];
  await categoryService.ensureDefaults();
  quizId = (await quizService.create(hostUser.userId, quizInput(2, { timeLimitSec: 20 }))).id;
});
beforeEach(async () => {
  const res = await request(api.url)
    .post('/api/rooms')
    .set({ Authorization: `Bearer ${signToken(hostUser)}` })
    .send({ quizId });
  expect(res.status).toBe(201);
  roomCode = res.body.roomCode;
  expect(roomCode).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
});
afterEach(async () => {
  open.forEach((c) => c.socket.disconnect());
  open = [];
  await sleep(50);
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
  await api.close();
  await closeQueues();
  await mongoose.connection.dropDatabase();
  await disconnectMongo();
  await redis.flushdb();
  await redis.quit();
});

describe('room gateway', () => {
  it('refuses sockets without a valid token', async () => {
    const forged = client(api.url, player('x')).then((c) => c.socket.disconnect());
    await expect(forged).resolves.toBeDefined();
    const { io } = await import('socket.io-client');
    const bad = io(api.url, { transports: ['websocket'], auth: { token: 'nope' }, reconnection: false });
    const message = await new Promise((resolve) => bad.once('connect_error', (err) => resolve(err.message)));
    expect(message).toBe('UNAUTHENTICATED');
  });

  it('runs a round without leaking the answer, and keeps progress host-only', async () => {
    const host = await join(hostUser);
    const [a, b] = [await join(player('a')), await join(player('b'))];
    const presence = a.next('room:presence');
    expect((await host.next('room:roster')).players).toHaveLength(2);
    expect(await presence).toEqual({ onlinePlayers: 2, totalPlayers: 2 });

    const started = a.next('question:started');
    expect(await host.send('host:start_question')).toMatchObject({ ok: true, qIndex: 0 });
    const question = await started;
    expect(question.remainingMs).toBeGreaterThan(19_000);
    expect(JSON.stringify(question)).not.toContain('correct');

    const ack = await a.send('player:submit_answer', { qIndex: 0, optionId: 'B' });
    expect(ack).toEqual({ ok: true, accepted: true, status: 'ACCEPTED' });
    expect((await a.send('player:submit_answer', { qIndex: 0, optionId: 'B' })).status).toBe('ALREADY_ANSWERED');

    expect(await host.next('question:progress')).toEqual({ qIndex: 0, totalAnswered: 1, connectedPlayers: 2 });
    expect(a.of('question:progress')).toHaveLength(0);
    expect(b.of('question:progress')).toHaveLength(0);

    // Mid-round, a sync must not show that the answer already scored.
    const { snapshot } = await a.send('room:sync_state', { roomCode });
    expect(snapshot?.me).toMatchObject({ score: 0, rank: null, answer: { optionId: 'B', earned: null } });
    expect(JSON.stringify(snapshot)).not.toContain('correct');
  });

  it('coalesces progress to about one frame per 250ms', async () => {
    const host = await join(hostUser);
    const players = await Promise.all(Array.from({ length: 30 }, (_, i) => join(player(`p${i}`))));
    await join(player('idle')); // keeps the round open: everyone else answers
    await host.send('host:start_question');
    await Promise.all(players.map((p) => p.send('player:submit_answer', { qIndex: 0, optionId: 'A' })));
    await sleep(700);
    const frames = host.of('question:progress');
    expect(frames.length).toBeLessThanOrEqual(3);
    expect(frames.at(-1).totalAnswered).toBe(30);
  });

  it('restores the live round after a reconnect', async () => {
    const host = await join(hostUser);
    const a = await join(player('a'));
    await host.send('host:start_question');
    await a.send('player:submit_answer', { qIndex: 0, optionId: 'C' });
    a.socket.disconnect();
    await sleep(1_000);

    const again = await client(api.url, player('a'));
    open.push(again);
    const { snapshot } = await again.send('room:sync_state', { roomCode });
    expect(snapshot).toMatchObject({ phase: 'ACTIVE', qIndex: 0, onlinePlayers: 1, me: { answer: { optionId: 'C' } } });
    expect(snapshot!.remainingMs).toBeLessThan(19_100);
    expect(snapshot!.remainingMs).toBeGreaterThan(17_000);
  });

  it('enforces host control, membership, validation and rate limits', async () => {
    const host = await join(hostUser);
    const a = await join(player('a'));
    expect((await a.send('host:start_question')).error?.code).toBe('NOT_HOST');
    expect((await host.send('host:show_leaderboard')).error?.code).toBe('WRONG_PHASE');

    const outsider = await client(api.url, player('outsider'));
    open.push(outsider);
    expect((await outsider.send('player:submit_answer', { qIndex: 0, optionId: 'A' })).error?.code).toBe('NOT_JOINED');
    expect((await outsider.send('room:sync_state', { roomCode })).error?.code).toBe('NOT_JOINED');
    expect((await outsider.send('room:join', { roomCode: 'ZZZZZZ' })).error?.code).toBe('ROOM_NOT_FOUND');

    expect((await a.send('player:submit_answer', { qIndex: 0, optionId: 'E' })).error?.code).toBe('VALIDATION');
    const flood = await Promise.all(
      Array.from({ length: 40 }, () => a.send('player:submit_answer', { qIndex: 0, optionId: 'A' })),
    );
    expect(flood.filter((r) => r.error?.code === 'RATE_LIMITED').length).toBeGreaterThan(20);
  });
});

describe('round locking', () => {
  const pendingTimers = async () => redis.zcard('{qbit}:round-timer:delayed');

  it('locks early once everyone connected has answered, and removes the timer', async () => {
    const host = await join(hostUser);
    const [a, b, c] = [await join(player('a')), await join(player('b')), await join(player('c'))];
    await host.send('host:start_question');
    const timers = await pendingTimers();

    // a answers and leaves: 2 answers against 2 connected players is not yet everyone.
    await a.send('player:submit_answer', { qIndex: 0, optionId: 'B' });
    a.socket.disconnect();
    await sleep(100);
    await b.send('player:submit_answer', { qIndex: 0, optionId: 'A' });
    await sleep(300);
    expect(b.of('question:locked')).toHaveLength(0);

    const locked = b.next('question:locked');
    await c.send('player:submit_answer', { qIndex: 0, optionId: 'B' });
    expect(await locked).toEqual({
      qIndex: 0,
      correctOptionId: 'B',
      optionCounts: { A: 1, B: 2, C: 0, D: 0 },
      totalAnswered: 3,
    });
    await sleep(100);
    expect(await pendingTimers()).toBe(timers - 1);
    expect((await c.send('room:sync_state', { roomCode })).snapshot).toMatchObject({
      phase: 'LOCKED',
      lock: { correctOptionId: 'B' },
      me: { answer: { optionId: 'B' } },
    });
  });

  it('locks once when the host presses lock repeatedly', async () => {
    const host = await join(hostUser);
    const a = await join(player('a'));
    await host.send('host:start_question');
    const acks = await Promise.all([1, 2, 3, 4].map(() => host.send('host:lock_question')));
    expect(acks.filter((r) => r.ok)).toHaveLength(1);
    await sleep(200);
    expect(a.of('question:locked')).toHaveLength(1);
  });

  it('plays a whole match and archives it once', async () => {
    const host = await join(hostUser);
    const [a, b] = [await join(player('a')), await join(player('b'))];
    for (const qIndex of [0, 1]) {
      const locked = a.next('question:locked');
      expect(await host.send('host:start_question')).toMatchObject({ ok: true, qIndex });
      await a.send('player:submit_answer', { qIndex, optionId: 'B' });
      await b.send('player:submit_answer', { qIndex, optionId: 'D' });
      await locked;
      const board = b.next('room:leaderboard');
      await host.send('host:show_leaderboard');
      expect(await board).toMatchObject({ totalPlayers: 2, isLastQuestion: qIndex === 1 });
    }
    expect((await host.send('host:start_question')).error?.code).toBe('NO_MORE_QUESTIONS');

    const finished = a.next('room:finished');
    expect((await host.send('host:finish')).ok).toBe(true);
    const { top } = await finished;
    expect((await host.send('host:finish')).ok).toBe(true); // repeating it is harmless

    await expect.poll(() => MatchResultModel.countDocuments({ roomCode }), { timeout: 5_000 }).toBe(1);
    await sleep(300);
    const docs = await MatchResultModel.find({ roomCode }).lean();
    expect(docs).toHaveLength(1);
    expect(docs[0]!.leaderboard).toMatchObject([
      { rank: 1, userId: 'guest-a', score: top[0].score, correctCount: 2 },
      { rank: 2, userId: 'guest-b', score: 0, correctCount: 0 },
    ]);
    expect(docs[0]!.questionStats.map((q) => q.optionCounts)).toMatchObject([{ B: 1, D: 1 }, { B: 1, D: 1 }]);
  });
});

describe('round timer', () => {
  it('locks an unanswered round on time from the worker', async () => {
    const quiz = await quizService.create(hostUser.userId, quizInput(1, { timeLimitSec: 5 }));
    const res = await request(api.url)
      .post('/api/rooms')
      .set({ Authorization: `Bearer ${signToken(hostUser)}` })
      .send({ quizId: quiz.id });
    roomCode = res.body.roomCode;
    const host = await join(hostUser);
    const a = await join(player('a'));
    const started = Date.now();
    await host.send('host:start_question');
    await a.next('question:locked', 8_000);
    const elapsed = Date.now() - started;
    expect(elapsed).toBeGreaterThanOrEqual(5_100);
    expect(elapsed).toBeLessThan(5_900);
    expect((await a.send('player:submit_answer', { qIndex: 0, optionId: 'B' })).status).toBe('ROUND_CLOSED');
  });
});

describe('recovery', () => {
  const jobIn = async (queue: string, id: string) => {
    const q = new Queue(queue, { connection: redis, prefix: QUEUE_PREFIX });
    const job = await q.getJob(id);
    return { job, close: () => q.close() };
  };

  it('closes and archives a room whose host never comes back, but not one whose host does', async () => {
    const host = await join(hostUser);
    const a = await join(player('a'));
    await host.send('host:start_question');
    await host.send('host:lock_question');
    host.socket.disconnect();
    await sleep(300);
    const id = `host-gone-${roomCode}`;
    const first = await jobIn(QUEUES.roomCleanup, id);
    expect(first.job?.delay).toBe(HOST_GONE_MS);

    const back = await join(hostUser);
    expect((await jobIn(QUEUES.roomCleanup, id)).job).toBeUndefined();
    back.socket.disconnect();
    await sleep(300);

    const finished = a.next('room:finished');
    const second = await jobIn(QUEUES.roomCleanup, id);
    await second.job!.promote(); // Skip the five minute wait.
    await finished;
    await expect.poll(() => MatchResultModel.countDocuments({ roomCode }), { timeout: 5_000 }).toBe(1);
    await Promise.all([first.close(), second.close()]);
  });

  it('announces a lock whose announcement was lost', async () => {
    const host = await join(hostUser);
    const a = await join(player('a'));
    await host.send('host:start_question');
    // Locks in Redis but broadcasts nothing, like a node that crashed in between.
    expect((await rooms.lockRound(roomCode, 0)).status).toBe('LOCKED');
    await sleep(100);
    expect(a.of('question:locked')).toHaveLength(0);

    const locked = a.next('question:locked');
    const timer = await jobIn(QUEUES.roundTimer, `lock-${roomCode}-0`);
    await timer.job!.promote();
    expect(await locked).toMatchObject({ qIndex: 0, correctOptionId: 'B' });
    await timer.close();
  });
});
