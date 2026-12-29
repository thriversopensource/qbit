import { roundService } from '../service/round.service.js';
import { submitAnswerSchema } from '../validations/room.validation.js';
import { onEvent, requireRoom } from './on-event.js';
import type { QbitSocket } from './socket.types.js';

export function registerPlayerHandlers(socket: QbitSocket): void {
  onEvent(socket, 'player:submit_answer', submitAnswerSchema, ({ qIndex, optionId }) =>
    roundService.submitAnswer(requireRoom(socket), socket.data.user.userId, qIndex, optionId),
  );
}
