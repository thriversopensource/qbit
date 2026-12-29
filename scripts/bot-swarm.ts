// Chaos test: fills a live room with misbehaving players and checks that no score is wrong.
//
//   npm run bots -- --room=ABC234 --bots=50 --url=http://localhost:8080
//   npm run bots -- --auto-host            (opens and runs a demo room by itself)
//
// --redis=URL is needed when the app does not use the compose Redis container.
import { parseArgs } from 'node:util';
import { Redis } from 'ioredis';
import type { Socket } from 'socket.io-client';
import { type Ack, api, connect, guest, next, openDemoRoom, send, type Session, sleep } from './lib.ts';

const { values: args } = parseArgs({
  options: {
    room: { type: 'string' },
    bots: { type: 'string', default: '50' },
    url: { type: 'string', default: 'http://localhost:8080' },
    redis: { type: 'string' },
    'auto-host': { type: 'boolean', default: false },
  },
});
const botCount = Number(args.bots);
if (!Number.isInteger(botCount) || botCount < 1) throw new Error('--bots must be a positive number');
if (!args.room && !args['auto-host']) throw new Error('Pass --room=<code> or --auto-host');

const CHAOS_PER_KIND = 5;
const OPTIONS = ['A', 'B', 'C', 'D'] as const;
type Kind = 'normal' | 'double-click' | 'late' | 'flaky';

const stats = { sent: 0, accepted: 0, duplicate: 0, late: 0, other: 0, recovered: 0, reconnects: 0 };
const latencies: number[] = [];
const problems: string[] = [];
const random = (min: number, max: number) => min + Math.random() * (max - min);

class Bot {
  /** Points per question as released by the server after each lock. */
  readonly earned = new Map<number, number>();
  /** Accepted ACKs per question: more than one would mean a double score. */
  readonly accepted = new Map<number, number>();

  constructor(
    readonly kind: Kind,
    readonly session: Session,
    private socket: Socket,
    private readonly url: string,
    private readonly roomCode: string,
  ) {
    this.listen();
  }

  close(): void {
    this.socket.disconnect();
  }

  private listen(): void {
    this.socket.on('question:started', (q) => {
      this.play(q.qIndex, q.remainingMs).catch((err: Error) => problems.push(`${this.kind} bot: ${err.message}`));
    });
    this.socket.on('question:locked', ({ qIndex }) => void this.collect(qIndex));
  }

  private async play(qIndex: number, remainingMs: number): Promise<void> {
    const deadline = performance.now() + remainingMs;
    const lastSafeDelay = Math.max(100, Math.min(14_000, remainingMs - 500));
    const pick = () => OPTIONS[Math.floor(Math.random() * 4)]!;

    switch (this.kind) {
      case 'normal':
        await sleep(random(Math.min(600, lastSafeDelay), lastSafeDelay));
        await this.submit(qIndex, pick());
        break;
      case 'double-click':
        await sleep(random(Math.min(600, lastSafeDelay), lastSafeDelay));
        await Promise.all(
          Array.from({ length: 5 }, async (_, i) => {
            await sleep(i * 2);
            await this.submit(qIndex, pick());
          }),
        );
        break;
      case 'late':
        await sleep(remainingMs + 500);
        await this.submit(qIndex, pick());
        break;
      case 'flaky':
        await this.playFlaky(qIndex, deadline, pick());
        break;
    }
  }

  /** Drops at 2s, returns at 5s. Half answer before the drop, so both kinds of recovery are covered. */
  private async playFlaky(qIndex: number, deadline: number, option: string): Promise<void> {
    const answersFirst = Math.random() < 0.5;
    await sleep(1_000);
    if (answersFirst) await this.submit(qIndex, option);
    await sleep(1_000);
    this.socket.disconnect();
    await sleep(3_000);

    this.socket = await connect(this.url, this.session);
    this.listen();
    stats.reconnects++;
    const ack = await send(this.socket, 'room:sync_state', { roomCode: this.roomCode });
    const snapshot = ack.snapshot;
    if (!ack.ok) {
      problems.push(`flaky bot could not resync: ${ack.error?.code}`);
      return;
    }
    if (snapshot.phase !== 'ACTIVE' || snapshot.qIndex !== qIndex) return; // The host locked the round early.

    const drift = Math.abs(snapshot.remainingMs - (deadline - performance.now()));
    const restored = snapshot.me.answer?.optionId ?? null;
    if (drift > 500) problems.push(`flaky bot resynced ${Math.round(drift)}ms off the real deadline`);
    else if (restored !== (answersFirst ? option : null)) problems.push('flaky bot got the wrong answer state back');
    else stats.recovered++;

    if (!answersFirst) {
      const left = deadline - performance.now() - 500;
      await sleep(random(0, Math.max(0, Math.min(9_000, left))));
      await this.submit(qIndex, option);
    }
  }

  private async submit(qIndex: number, optionId: string): Promise<void> {
    stats.sent++;
    const from = performance.now();
    const ack: Ack = await send(this.socket, 'player:submit_answer', { qIndex, optionId });
    latencies.push(performance.now() - from);
    if (ack.accepted) {
      stats.accepted++;
      this.accepted.set(qIndex, (this.accepted.get(qIndex) ?? 0) + 1);
    } else if (ack.status === 'ALREADY_ANSWERED') stats.duplicate++;
    else if (ack.status === 'ROUND_CLOSED') stats.late++;
    else {
      stats.other++;
      problems.push(`${this.kind} bot got ${ack.error?.code ?? ack.status}`);
    }
  }

  private async collect(qIndex: number): Promise<void> {
    await sleep(random(0, 250));
    const { snapshot } = await send(this.socket, 'room:sync_state', { roomCode: this.roomCode });
    if (snapshot?.qIndex === qIndex) this.earned.set(qIndex, snapshot.me.answer?.earned ?? 0);
  }
}

async function runHost(url: string, session: Session, roomCode: string): Promise<void> {
  const socket = await connect(url, session);
  const act = async (event: string, payload: object = {}) => {
    const ack = await send(socket, event, payload);
    if (!ack.ok) throw new Error(`${event} failed: ${ack.error?.code}`);
    return ack;
  };
  const { snapshot } = await act('room:join', { roomCode });
  for (let q = 0; q < snapshot.totalQuestions; q++) {
    const locked = next(socket, 'question:locked', 130_000);
    await act('host:start_question');
    const { totalAnswered } = await locked;
    console.log(`  question ${q + 1}/${snapshot.totalQuestions} locked, ${totalAnswered} answers`);
    await sleep(2_000); // Late bots are still sending, and every bot collects its points.
    await act('host:show_leaderboard');
    await sleep(500);
  }
  await act('host:finish');
  socket.disconnect();
}

const percentile = (sorted: number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;

// ---- run ----
const url = args.url;
let host: Session | null = null;
let roomCode = args.room?.toUpperCase() ?? '';
if (args['auto-host']) ({ host, roomCode } = await openDemoRoom(url));

const kindOf = (i: number): Kind =>
  i < CHAOS_PER_KIND ? 'double-click' : i < CHAOS_PER_KIND * 2 ? 'late' : i < CHAOS_PER_KIND * 3 ? 'flaky' : 'normal';

console.log(`Joining room ${roomCode} with ${botCount} bots`);
const bots = await Promise.all(
  Array.from({ length: botCount }, async (_, i) => {
    const kind = kindOf(i);
    const session = await guest(url, `${kind}-${String(i + 1).padStart(2, '0')}`);
    const socket = await connect(url, session);
    const ack = await send(socket, 'room:join', { roomCode });
    if (!ack.ok) throw new Error(`Bot could not join: ${ack.error?.message}`);
    return new Bot(kind, session, socket, url, roomCode);
  }),
);
// A flaky bot can be offline at any moment, so listen on a connection of its own.
const observer = await connect(url, bots[0]!.session);
await observer.timeout(10_000).emitWithAck('room:join', { roomCode });
const finished = next(observer, 'room:finished', 60 * 60_000);
if (host) await runHost(url, host, roomCode);
else console.log('Ready. Run the match from the host dashboard.');
await finished;
await sleep(1_000);

// ---- verify: every bot's own tally = Redis = MongoDB ----
const redis = new Redis(args.redis ?? `redis://127.0.0.1:${process.env['REDIS_HOST_PORT'] ?? 6379}`);
const flat = await redis.zrevrange(`room:{${roomCode}}:leaderboard`, 0, -1, 'WITHSCORES');
await redis.quit();
const inRedis = new Map(flat.flatMap((id, i) => (i % 2 === 0 ? [[id, Number(flat[i + 1])] as const] : [])));

let match: any = null;
for (let i = 0; i < 40 && !match; i++) {
  match = await api(url, `/matches/${roomCode}`, { token: bots[0]!.session.token }).catch(() => null);
  if (!match) await sleep(500);
}
const inMongo = new Map<string, number>((match?.leaderboard ?? []).map((r: any) => [r.userId, r.score]));

let discrepancies = inRedis.size === inMongo.size && inRedis.size > 0 ? 0 : 1;
for (const [userId, score] of inRedis) if (inMongo.get(userId) !== score) discrepancies++;

let doubleScores = 0;
for (const bot of bots) {
  const own = [...bot.earned.values()].reduce((sum, points) => sum + points, 0);
  if ([...bot.accepted.values()].some((n) => n > 1) || inRedis.get(bot.session.user.userId) !== own) doubleScores++;
}
const archivedAnswers = (match?.questionStats ?? []).reduce((sum: number, q: any) => sum + q.totalAnswered, 0);

const sorted = [...latencies].sort((a, b) => a - b);
const p95 = percentile(sorted, 95);
console.table({
  'Bots': botCount,
  'Questions played': match?.questionStats.length ?? 0,
  'Submissions sent': stats.sent,
  'Accepted': stats.accepted,
  'Rejected as duplicate': stats.duplicate,
  'Rejected as late': stats.late,
  'Other rejections': stats.other,
  'Reconnects recovered': `${stats.recovered}/${stats.reconnects}`,
  'ACK p50 (ms)': percentile(sorted, 50).toFixed(1),
  'ACK p95 (ms)': p95.toFixed(1),
  'ACK p99 (ms)': percentile(sorted, 99).toFixed(1),
  'Double scores': doubleScores,
  'Redis vs MongoDB discrepancies': discrepancies,
  'Answers accepted vs archived': `${stats.accepted}/${archivedAnswers}`,
});

const checks: [string, boolean][] = [
  ['No player scored twice', doubleScores === 0],
  ['MongoDB matches Redis', discrepancies === 0],
  ['Every accepted answer was archived', stats.accepted === archivedAnswers],
  ['No unexpected errors', problems.length === 0],
  ['ACK p95 under 50ms', p95 < 50],
];
for (const [name, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
for (const problem of new Set(problems)) console.log(`      ${problem}`);

observer.disconnect();
bots.forEach((bot) => bot.close());
process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
