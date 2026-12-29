import { QUEUES, type RoomJob } from '../configs/queue.config.js';
import { archiveMatch } from '../service/archive.service.js';
import { createWorker } from './create-worker.js';

export function startMatchArchiveWorker() {
  return createWorker<RoomJob>(QUEUES.matchArchive, 5, (job) => archiveMatch(job.data.roomCode));
}
