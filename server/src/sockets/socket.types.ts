import type { DefaultEventsMap, Server, Socket } from 'socket.io';
import type { Identity } from '../utils/jwt.js';
import type { TokenBucket } from '../utils/token-bucket.js';

export interface SocketData {
  user: Identity;
  limiter: TokenBucket;
  /** Set once the socket has entered a room. */
  roomCode: string | null;
  role: 'host' | 'player' | null;
}

// Payloads are untrusted, so inbound events stay untyped until Zod has parsed them.
export type QbitServer = Server<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>;
export type QbitSocket = Socket<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>;
