// Proves that both API nodes share one game, and that a round outlives the node that started it.
// Needs the per-node ports from docker-compose.verify.yml.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { api, connect, guest, next, openDemoRoom, ROOT, send, sleep } from './lib.ts';

const API_1 = 'http://127.0.0.1:4001';
const API_2 = 'http://127.0.0.1:4002';
const compose = (...args: string[]) =>
  execFileSync('docker', ['compose', '-f', 'docker-compose.yml', '-f', 'docker-compose.verify.yml', ...args], {
    cwd: ROOT,
    stdio: 'pipe',
  });
const pass = (message: string) => console.log(`PASS  ${message}`);

for (const [url, id] of [[API_1, 'api-1'], [API_2, 'api-2']] as const) {
  assert.equal((await api<{ instanceId: string }>(url, '/health')).instanceId, id);
}

const { host, roomCode } = await openDemoRoom(API_1);
const [ana, ben] = [await guest(API_1, 'Ana'), await guest(API_2, 'Ben')];
let hostSocket = await connect(API_1, host);
let anaSocket = await connect(API_1, ana);
const benSocket = await connect(API_2, ben);
for (const socket of [hostSocket, anaSocket, benSocket]) {
  assert.ok((await send(socket, 'room:join', { roomCode })).ok);
}

const benSees = next(benSocket, 'question:started');
const startedAt = Date.now();
assert.ok((await send(hostSocket, 'host:start_question')).ok);
const { durationMs } = await benSees;
pass('question started on api-1 reached a player on api-2');

const progress = next(hostSocket, 'question:progress');
assert.equal((await send(benSocket, 'player:submit_answer', { qIndex: 0, optionId: 'B' })).status, 'ACCEPTED');
assert.equal((await progress).totalAnswered, 1);
pass('answer accepted on api-2 updated the host on api-1');

const locked = next(benSocket, 'question:locked', durationMs + 10_000);
compose('kill', 'api-1');
pass('killed api-1 mid-round (the node that started the question)');
try {
  hostSocket = await connect(API_2, host);
  anaSocket = await connect(API_2, ana);
  assert.ok((await send(hostSocket, 'room:sync_state', { roomCode })).ok);
  const sync = await send(anaSocket, 'room:sync_state', { roomCode });
  assert.equal(sync.snapshot.phase, 'ACTIVE');
  const drift = Math.abs(sync.snapshot.remainingMs - (durationMs - (Date.now() - startedAt)));
  assert.ok(drift < 500, `remaining time is off by ${drift}ms`);
  pass(`player from api-1 resumed on api-2 with the right time left (off by ${drift}ms)`);

  assert.equal((await locked).correctOptionId, 'B');
  const late = Date.now() - startedAt - durationMs;
  assert.ok(late >= 100 && late < 1_000, `locked ${late}ms after the deadline`);
  pass(`worker locked the round ${late}ms after the deadline (150ms of it is grace)`);

  assert.ok((await send(hostSocket, 'host:show_leaderboard')).ok);
  assert.ok((await send(hostSocket, 'host:finish')).ok);
  let match: any = null;
  for (let i = 0; i < 20 && !match; i++) {
    await sleep(250);
    match = await api(API_2, `/matches/${roomCode}`, { token: host.token }).catch(() => null);
  }
  assert.equal(match?.leaderboard.length, 2);
  assert.equal(match.leaderboard[0].displayName, 'Ben');
  assert.equal(match.questionStats.length, 1);
  pass('match archived to MongoDB');
} finally {
  compose('up', '-d', '--wait', 'api-1');
  [hostSocket, anaSocket, benSocket].forEach((socket) => socket.disconnect());
}
