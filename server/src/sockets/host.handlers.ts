import { z } from 'zod';
import { roundService } from '../service/round.service.js';
import { onEvent, requireRoom } from './on-event.js';
import type { QbitSocket } from './socket.types.js';

/** These act on the room the socket joined; the service checks that the user really hosts it. */
const noPayload = z.unknown();

export function registerHostHandlers(socket: QbitSocket): void {
  const { userId } = socket.data.user;
  const actions = {
    'host:start_question': roundService.startQuestion,
    'host:lock_question': roundService.lockNow,
    'host:show_leaderboard': roundService.showLeaderboard,
    'host:finish': roundService.finish,
  };
  for (const [event, action] of Object.entries(actions)) {
    onEvent(socket, event, noPayload, () => action(requireRoom(socket), userId));
  }
}
