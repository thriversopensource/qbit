import { inject, Injectable, signal } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { io, Socket } from 'socket.io-client';
import { AuthService } from './auth.service';
import { Board, LockResult, Progress, QuestionStarted, RoomSnapshot, RosterRow } from './models';

export type ConnectionStatus = 'offline' | 'connecting' | 'online';

export interface ServerEvents {
  'question:started': QuestionStarted;
  'question:progress': Progress & { qIndex: number };
  'question:locked': LockResult;
  'room:leaderboard': Board;
  'room:finished': Board;
  'room:presence': { onlinePlayers: number; totalPlayers: number };
  'room:roster': { players: RosterRow[] };
}

export type ServerEvent = {
  [E in keyof ServerEvents]: { name: E; payload: ServerEvents[E] };
}[keyof ServerEvents];

export type Ack<T = object> =
  | ({ ok: true } & T)
  | { ok: false; error: { code: string; message: string } };

type SyncAck = Ack<{ instanceId: string; snapshot: RoomSnapshot }>;

const ACK_TIMEOUT_MS = 5_000;
const EVENTS: (keyof ServerEvents)[] = [
  'question:started',
  'question:progress',
  'question:locked',
  'room:leaderboard',
  'room:finished',
  'room:presence',
  'room:roster',
];

@Injectable({ providedIn: 'root' })
export class SocketService {
  private readonly auth = inject(AuthService);
  private socket: Socket | null = null;
  private roomCode: string | null = null;

  private readonly statusSignal = signal<ConnectionStatus>('offline');
  private readonly instanceIdSignal = signal<string | null>(null);
  private readonly events = new Subject<ServerEvent>();
  private readonly snapshots = new Subject<RoomSnapshot>();
  private readonly failures = new Subject<{ code: string; message: string }>();

  readonly status = this.statusSignal.asReadonly();
  /** The API node this client is connected to. */
  readonly instanceId = this.instanceIdSignal.asReadonly();
  readonly events$: Observable<ServerEvent> = this.events.asObservable();
  readonly snapshots$: Observable<RoomSnapshot> = this.snapshots.asObservable();
  /** Errors that end the visit to a room, such as an unknown code. */
  readonly failures$: Observable<{ code: string; message: string }> = this.failures.asObservable();

  /** Connects and enters a room. The room is synced now and after every reconnect. */
  open(roomCode: string): void {
    this.close();
    this.roomCode = roomCode;
    this.statusSignal.set('connecting');

    const socket = io({
      transports: ['websocket'],
      auth: { token: this.auth.token() },
      forceNew: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 3_000,
    });
    this.socket = socket;

    socket.on('connect', () => {
      this.statusSignal.set('online');
      void this.sync();
    });
    socket.on('disconnect', () => {
      this.statusSignal.set('connecting');
      this.instanceIdSignal.set(null);
    });
    socket.on('connect_error', (err) => {
      if (err.message !== 'UNAUTHENTICATED') return; // Network errors are retried by the client.
      this.close();
      this.failures.next({ code: 'UNAUTHENTICATED', message: 'Your session has ended. Join again.' });
    });
    for (const name of EVENTS) {
      socket.on(name as string, (payload: unknown) => this.events.next({ name, payload } as ServerEvent));
    }
  }

  close(): void {
    this.socket?.removeAllListeners();
    this.socket?.disconnect();
    this.socket = null;
    this.roomCode = null;
    this.statusSignal.set('offline');
    this.instanceIdSignal.set(null);
  }

  /** Re-reads the room from the server. A player who is new to the room joins it instead. */
  async sync(): Promise<void> {
    const { socket, roomCode } = this;
    if (!socket || !roomCode) return;
    let ack = await this.send<{ instanceId: string; snapshot: RoomSnapshot }>('room:sync_state', { roomCode });
    if (!ack.ok && ack.error.code === 'NOT_JOINED') {
      ack = (await this.send('room:join', { roomCode })) as SyncAck;
    }
    if (this.socket !== socket) return; // Left the room while waiting.
    if (ack.ok) {
      this.instanceIdSignal.set(ack.instanceId);
      this.snapshots.next(ack.snapshot);
    } else if (['ROOM_NOT_FOUND', 'ROOM_FINISHED'].includes(ack.error.code)) {
      this.close();
      this.failures.next(ack.error);
    } else if (ack.error.code !== 'OFFLINE') {
      setTimeout(() => this.socket === socket && void this.sync(), 1_000);
    }
  }

  /** Always resolves. Never queues while offline: a late answer must not be sent on reconnect. */
  async send<T = object>(event: string, payload: object = {}): Promise<Ack<T>> {
    if (!this.socket?.connected) {
      return { ok: false, error: { code: 'OFFLINE', message: 'You are offline. Reconnecting.' } };
    }
    try {
      return (await this.socket.timeout(ACK_TIMEOUT_MS).emitWithAck(event, payload)) as Ack<T>;
    } catch {
      return { ok: false, error: { code: 'TIMEOUT', message: 'The server did not answer. Try again.' } };
    }
  }
}
