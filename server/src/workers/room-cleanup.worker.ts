import { QUEUES, type RoomJob } from '../configs/queue.config.js';
import { roomRedisRepository as rooms } from '../repository/room-redis.repository.js';
import { finishRoom } from '../service/round.service.js';
import { createWorker } from './create-worker.js';

/** Closes rooms whose host left and did not come back, keeping whatever was played. */
export function startRoomCleanupWorker() {
  return createWorker<RoomJob>(QUEUES.roomCleanup, 5, async (job) => {
    const { roomCode } = job.data;
    const state = await rooms.getState(roomCode);
    if (!state || state.hostSocketId || state.phase === 'FINISHED') return;
    // Throws while a question is still running; the retry comes after its timer has locked it.
    await finishRoom(roomCode, state);
  });
}
