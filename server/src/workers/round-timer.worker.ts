import { DelayedError } from 'bullmq';
import { QUEUES, type RoundTimerJob } from '../configs/queue.config.js';
import { GRACE_MS, roomRedisRepository as rooms } from '../repository/room-redis.repository.js';
import { lockRound } from '../service/round.service.js';
import { createWorker } from './create-worker.js';

export function startRoundTimerWorker() {
  return createWorker<RoundTimerJob>(QUEUES.roundTimer, 50, async (job, token) => {
    const { roomCode, qIndex } = job.data;
    const state = await rooms.getState(roomCode);
    if (!state || state.qIndex !== qIndex) return;

    // A job left over from a failed start can be older than the round it now belongs to.
    const locksAt = state.endsAt + GRACE_MS;
    if (state.phase === 'ACTIVE' && Date.now() < locksAt) {
      await job.moveToDelayed(locksAt, token);
      throw new DelayedError();
    }
    await lockRound(roomCode, qIndex, true);
  });
}
