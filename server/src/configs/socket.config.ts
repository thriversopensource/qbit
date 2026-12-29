import type { Server as HttpServer } from 'node:http';
import { createAdapter } from '@socket.io/redis-streams-adapter';
import { Server } from 'socket.io';
import type { QbitServer } from '../sockets/socket.types.js';
import { env } from './env.js';
import { redis } from './redis.config.js';

export function createSocketServer(httpServer: HttpServer): QbitServer {
  return new Server(httpServer, {
    // Broadcasts go through a Redis stream, so every node delivers them and none is lost in a blip.
    // The adapter opens its own connection for blocking reads.
    adapter: createAdapter(redis, { onlyPlaintext: true, maxLen: env.SOCKET_STREAM_MAXLEN }),
    serveClient: false,
    // Every inbound payload is a few dozen bytes.
    maxHttpBufferSize: 10_000,
    // Notice dropped players within one short round instead of the default 45 seconds.
    pingInterval: 10_000,
    pingTimeout: 8_000,
  });
}
