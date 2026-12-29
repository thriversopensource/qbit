import { authService } from '../service/auth.service.js';
import { logger } from '../utils/logger.js';
import { TokenBucket } from '../utils/token-bucket.js';
import type { QbitSocket } from './socket.types.js';

async function authenticate(socket: QbitSocket, next: (err?: Error) => void): Promise<void> {
  const token: unknown = socket.handshake.auth['token'];
  const user = typeof token === 'string' ? await authService.authenticate(token) : null;
  if (!user) {
    next(new Error('UNAUTHENTICATED'));
    return;
  }
  socket.data.user = user;
  socket.data.roomCode = null;
  socket.data.role = null;
  socket.data.limiter = new TokenBucket(15, 5);
  next();
}

export function socketAuth(socket: QbitSocket, next: (err?: Error) => void): void {
  authenticate(socket, next).catch((err: unknown) => {
    logger.error({ err }, 'socket sign-in failed');
    next(new Error('INTERNAL'));
  });
}
