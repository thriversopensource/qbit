import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { io, type Socket } from 'socket.io-client';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

export interface Session {
  token: string;
  user: { userId: string; displayName: string };
}
export interface Ack {
  ok: boolean;
  error?: { code: string; message: string };
  status?: string;
  accepted?: boolean;
  snapshot?: any;
  instanceId?: string;
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function api<T>(url: string, path: string, options: { token?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`${url}/api${path}`, {
    method: options.body === undefined ? 'GET' : 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  if (!res.ok) throw new Error(`${path} returned ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
}

export const guest = (url: string, displayName: string) =>
  api<Session>(url, '/auth/guest', { body: { displayName } });

/** Signs in as the seeded demo host and opens a room on its first quiz. */
export async function openDemoRoom(url: string): Promise<{ host: Session; roomCode: string }> {
  const envFile = `${ROOT}/.env`;
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const { SEED_HOST_EMAIL: email, SEED_HOST_PASSWORD: password } = process.env;
  if (!email || !password) throw new Error('SEED_HOST_EMAIL and SEED_HOST_PASSWORD must be set in .env');
  const host = await api<Session>(url, '/auth/login', { body: { email, password } });
  const [quiz] = await api<{ id: string }[]>(url, '/quizzes', { token: host.token });
  if (!quiz) throw new Error('The demo host has no quiz. Run: npm run seed');
  const { roomCode } = await api<{ roomCode: string }>(url, '/rooms', {
    token: host.token,
    body: { quizId: quiz.id },
  });
  return { host, roomCode };
}

export async function connect(url: string, session: Session): Promise<Socket> {
  const socket = io(url, {
    transports: ['websocket'],
    auth: { token: session.token },
    forceNew: true,
    reconnection: false,
  });
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return socket;
}

export const send = (socket: Socket, event: string, payload: object = {}, timeoutMs = 10_000): Promise<Ack> =>
  socket.timeout(timeoutMs).emitWithAck(event, payload);

export function next<T = any>(socket: Socket, event: string, timeoutMs = 30_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out waiting for ${event}`)), timeoutMs);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}
