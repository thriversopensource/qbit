import { Emitter } from '@socket.io/redis-streams-emitter';
import { connectMongo, disconnectMongo } from './configs/mongo.config.js';
import { closeQueues } from './configs/queue.config.js';
import { redis } from './configs/redis.config.js';
import { setEmitter } from './utils/broadcast.js';
import { startHeartbeat } from './utils/heartbeat.js';
import { logger } from './utils/logger.js';
import { onShutdown } from './utils/shutdown.js';
import { startWorkers } from './workers/index.js';

// Writes to the stream that the API nodes' adapters read, so the worker needs no sockets.
setEmitter(new Emitter(redis));

await connectMongo();
const stopWorkers = startWorkers();
await startHeartbeat();
logger.info('worker ready');

onShutdown([
  stopWorkers,
  closeQueues,
  disconnectMongo,
  () => redis.quit(),
]);
