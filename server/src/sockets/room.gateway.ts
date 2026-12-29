import { env } from '../configs/env.js';
import { roomService } from '../service/room.service.js';
import { hostChannel, roomChannel } from '../utils/broadcast.js';
import { logger } from '../utils/logger.js';
import { roomPayloadSchema } from '../validations/room.validation.js';
import { registerHostHandlers } from './host.handlers.js';
import { onEvent } from './on-event.js';
import { registerPlayerHandlers } from './player.handlers.js';
import { socketAuth } from './socket-auth.middleware.js';
import type { QbitServer, QbitSocket } from './socket.types.js';

async function leaveCurrentRoom(socket: QbitSocket): Promise<void> {
  const { roomCode, role, user } = socket.data;
  if (!roomCode || !role) return;
  socket.data.roomCode = null;
  socket.data.role = null;
  await socket.leave(roomChannel(roomCode));
  await socket.leave(hostChannel(roomCode));
  await roomService.leave(roomCode, user, socket.id, role);
}

/** Subscribes before reading the snapshot, so nothing broadcast in between is lost. */
async function enterRoom(socket: QbitSocket, roomCode: string, mustExist: boolean) {
  const { user } = socket.data;
  if (socket.data.roomCode !== roomCode) {
    await leaveCurrentRoom(socket);
    const role = await roomService.enter(roomCode, user, socket.id, mustExist);
    socket.data.roomCode = roomCode;
    socket.data.role = role;
    await socket.join(roomChannel(roomCode));
    if (role === 'host') await socket.join(hostChannel(roomCode));
    // The socket may have dropped while the calls above were in flight.
    if (!socket.connected) await leaveCurrentRoom(socket);
  }
  return { instanceId: env.INSTANCE_ID, snapshot: await roomService.snapshot(roomCode, user) };
}

export function registerRoomGateway(io: QbitServer): void {
  io.use(socketAuth);
  io.on('connection', (socket) => {
    onEvent(socket, 'room:join', roomPayloadSchema, ({ roomCode }) => enterRoom(socket, roomCode, false));
    onEvent(socket, 'room:sync_state', roomPayloadSchema, ({ roomCode }) => enterRoom(socket, roomCode, true));
    registerHostHandlers(socket);
    registerPlayerHandlers(socket);

    socket.on('disconnect', () => {
      leaveCurrentRoom(socket).catch((err: unknown) => logger.error({ err }, 'disconnect cleanup failed'));
    });
  });
}
