import { createServer } from 'node:http';
import { createApp } from './app.js';
import { env } from './configs/env.js';
import { connectMongo, disconnectMongo } from './configs/mongo.config.js';
import { closeQueues } from './configs/queue.config.js';
import { redis } from './configs/redis.config.js';
import { createSocketServer } from './configs/socket.config.js';
import { authService } from './service/auth.service.js';
import { categoryService } from './service/category.service.js';
import { registerRoomGateway } from './sockets/room.gateway.js';
import { setEmitter } from './utils/broadcast.js';
import { logger } from './utils/logger.js';
import { onShutdown } from './utils/shutdown.js';
import { startWorkers } from './workers/index.js';

await connectMongo();
await Promise.all([authService.ensureAdmin(), categoryService.ensureDefaults()]);
await redis.ping();

const server = createServer(createApp());
const io = createSocketServer(server);
setEmitter(io);
registerRoomGateway(io);
const stopWorkers = env.RUN_WORKERS ? startWorkers() : async () => {};

server.listen(env.PORT, () => logger.info({ port: env.PORT }, 'api listening'));

onShutdown([
  async () => {
    // Also closes the HTTP server. Clients see a dropped transport and reconnect to the other node.
    const closed = io.close();
    server.closeAllConnections();
    await closed;
  },
  stopWorkers,
  closeQueues,
  disconnectMongo,
  () => redis.quit(),
]);
