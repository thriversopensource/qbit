import { Worker, type Processor } from 'bullmq';
import { QUEUE_PREFIX } from '../configs/queue.config.js';
import { redis } from '../configs/redis.config.js';
import { logger } from '../utils/logger.js';

export function createWorker<T>(queue: string, concurrency: number, processor: Processor<T>): Worker<T> {
  const worker = new Worker<T>(queue, processor, { connection: redis, prefix: QUEUE_PREFIX, concurrency });
  worker.on('error', (err) => logger.error({ queue, err: err.message }, 'worker error'));
  worker.on('failed', (job, err) => {
    const exhausted = job !== undefined && job.attemptsMade >= (job.opts.attempts ?? 1);
    logger[exhausted ? 'error' : 'warn'](
      { queue, jobId: job?.id, attempt: job?.attemptsMade, err: err.message },
      exhausted ? 'job failed for good' : 'job failed, will retry',
    );
  });
  return worker;
}
