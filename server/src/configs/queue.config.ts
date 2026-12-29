import { Queue } from 'bullmq';
import { redis } from './redis.config.js';

/** The hash tag keeps each queue's keys in one Cluster slot. */
export const QUEUE_PREFIX = '{qbit}';
export const QUEUES = {
  roundTimer: 'round-timer',
  matchArchive: 'match-archive',
  roomCleanup: 'room-cleanup',
  mail: 'mail',
} as const;

/** How long a room waits for its host to come back before it is closed. */
export const HOST_GONE_MS = 5 * 60_000;

export interface RoundTimerJob {
  roomCode: string;
  qIndex: number;
}
export interface RoomJob {
  roomCode: string;
}
export interface MailJob {
  kind: 'verify' | 'reset' | 'email' | 'email-changed' | 'password-changed';
  to: string;
  displayName: string;
  /** Absent from emails that only inform. */
  token?: string;
}

const options = { connection: redis, prefix: QUEUE_PREFIX };
const roundTimer = new Queue<RoundTimerJob>(QUEUES.roundTimer, options);
const matchArchive = new Queue<RoomJob>(QUEUES.matchArchive, options);
const roomCleanup = new Queue<RoomJob>(QUEUES.roomCleanup, options);
const mail = new Queue<MailJob>(QUEUES.mail, options);

const lockJobId = (roomCode: string, qIndex: number) => `lock-${roomCode}-${qIndex}`;
const cleanupJobId = (roomCode: string) => `host-gone-${roomCode}`;

export async function scheduleRoundLock(roomCode: string, qIndex: number, delay: number): Promise<void> {
  await roundTimer.add(
    'lock',
    { roomCode, qIndex },
    {
      jobId: lockJobId(roomCode, qIndex),
      delay,
      attempts: 10,
      backoff: { type: 'fixed', delay: 500 },
      removeOnComplete: true,
      removeOnFail: { age: 3600 },
    },
  );
}

/** A job that is already running cannot be removed; it will find the round locked and do nothing. */
export async function cancelRoundLock(roomCode: string, qIndex: number): Promise<void> {
  await roundTimer.remove(lockJobId(roomCode, qIndex));
}

/** Failed jobs are kept, which makes the failed set the dead-letter queue. */
export async function enqueueArchive(roomCode: string): Promise<void> {
  await matchArchive.add(
    'archive',
    { roomCode },
    {
      jobId: `archive-${roomCode}`,
      attempts: 5,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: true,
      removeOnFail: false,
    },
  );
}

export async function scheduleRoomCleanup(roomCode: string): Promise<void> {
  await roomCleanup.add(
    'close',
    { roomCode },
    {
      jobId: cleanupJobId(roomCode),
      delay: HOST_GONE_MS,
      attempts: 5,
      backoff: { type: 'fixed', delay: 30_000 },
      removeOnComplete: true,
      removeOnFail: true,
    },
  );
}

export async function cancelRoomCleanup(roomCode: string): Promise<void> {
  await roomCleanup.remove(cleanupJobId(roomCode));
}

/** Sent by the worker, so a slow mail server never holds up a request. Never kept: it holds a token. */
export async function enqueueMail(job: MailJob): Promise<void> {
  await mail.add(job.kind, job, {
    attempts: 5,
    backoff: { type: 'exponential', delay: 3000 },
    removeOnComplete: true,
    removeOnFail: true,
  });
}

export async function closeQueues(): Promise<void> {
  await Promise.all([roundTimer.close(), matchArchive.close(), roomCleanup.close(), mail.close()]);
}
