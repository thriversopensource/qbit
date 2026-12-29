import { startMailWorker } from './mail.worker.js';
import { startMatchArchiveWorker } from './match-archive.worker.js';
import { startRoomCleanupWorker } from './room-cleanup.worker.js';
import { startRoundTimerWorker } from './round-timer.worker.js';

/** Returns a function that lets running jobs finish and then stops. */
export function startWorkers(): () => Promise<unknown> {
  const workers = [startRoundTimerWorker(), startMatchArchiveWorker(), startRoomCleanupWorker(), startMailWorker()];
  return () => Promise.all(workers.map((worker) => worker.close()));
}
