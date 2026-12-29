import type { Board, LockResult, QuestionStarted, RosterRow } from './room-types.js';

export interface RoomEvents {
  'question:started': QuestionStarted;
  'question:locked': LockResult;
  'room:leaderboard': Board;
  'room:finished': Board;
  'room:presence': { onlinePlayers: number; totalPlayers: number };
}

/** Sent only to the host:{code} room. */
export interface HostEvents {
  'question:progress': { qIndex: number; totalAnswered: number; connectedPlayers: number };
  'room:roster': { players: RosterRow[] };
}

/** Satisfied by the Socket.IO server in the API and by the Streams emitter in the worker. */
interface Emitter {
  to(room: string): { emit(event: string, payload: unknown): unknown };
}

let emitter: Emitter | null = null;

export function setEmitter(next: Emitter): void {
  emitter = next;
}

function send(room: string, event: string, payload: unknown): void {
  if (!emitter) throw new Error('setEmitter() must run before broadcasting');
  emitter.to(room).emit(event, payload);
}

export const roomChannel = (code: string) => `room:${code}`;
export const hostChannel = (code: string) => `host:${code}`;

export const broadcast = {
  toRoom: <E extends keyof RoomEvents>(code: string, event: E, payload: RoomEvents[E]) =>
    send(roomChannel(code), event, payload),
  toHost: <E extends keyof HostEvents>(code: string, event: E, payload: HostEvents[E]) =>
    send(hostChannel(code), event, payload),
};
