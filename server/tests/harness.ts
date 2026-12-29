import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { createSocketServer } from '../src/configs/socket.config.js';
import type { RoomSnapshot } from '../src/service/room.service.js';
import { registerRoomGateway } from '../src/sockets/room.gateway.js';
import type { QbitServer } from '../src/sockets/socket.types.js';
import { setEmitter } from '../src/utils/broadcast.js';
import { signToken, type Identity } from '../src/utils/jwt.js';

export type Ack = {
  ok: boolean;
  error?: { code: string };
  status?: string;
  accepted?: boolean;
  qIndex?: number;
  snapshot?: RoomSnapshot;
};

export interface Client {
  socket: Socket;
  events: { event: string; payload: any }[];
  send(event: string, payload?: unknown): Promise<Ack>;
  next(event: string, timeoutMs?: number): Promise<any>;
  of(event: string): any[];
}

export async function startApi(): Promise<{ url: string; http: HttpServer; io: QbitServer; close(): Promise<void> }> {
  const http = createServer(createApp());
  const io = createSocketServer(http);
  setEmitter(io);
  registerRoomGateway(io);
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  return {
    url,
    http,
    io,
    close: async () => {
      await io.close();
    },
  };
}

export async function client(url: string, user: Identity): Promise<Client> {
  const socket = connect(url, {
    transports: ['websocket'],
    auth: { token: signToken(user) },
    forceNew: true,
    reconnection: false,
  });
  const events: Client['events'] = [];
  socket.onAny((event: string, payload: unknown) => events.push({ event, payload }));
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return {
    socket,
    events,
    send: (event, payload = {}) => socket.timeout(5_000).emitWithAck(event, payload) as Promise<Ack>,
    next: (event, timeoutMs = 5_000) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timed out waiting for ${event}`)), timeoutMs);
        socket.once(event, (payload: unknown) => {
          clearTimeout(timer);
          resolve(payload);
        });
      }),
    of: (event) => events.filter((e) => e.event === event).map((e) => e.payload),
  };
}

export const player = (name: string): Identity => ({ userId: `guest-${name}`, role: 'player', displayName: name });

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
