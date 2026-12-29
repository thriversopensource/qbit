import { Queue } from 'bullmq';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectMongo, disconnectMongo } from '../src/configs/mongo.config.js';
import { QUEUE_PREFIX, QUEUES, type MailJob } from '../src/configs/queue.config.js';
import { redis } from '../src/configs/redis.config.js';
import { CategoryModel } from '../src/models/category.model.js';
import { QuizModel } from '../src/models/quiz.model.js';
import { UserModel } from '../src/models/user.model.js';
import { matchRepository } from '../src/repository/match.repository.js';
import { authService } from '../src/service/auth.service.js';
import { renderMail } from '../src/service/mail.service.js';
import { categoryService } from '../src/service/category.service.js';
import { quizInput } from './fixtures.js';

const app = createApp();
const password = 'Correct-horse-7';
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

async function registerHost(email: string) {
  const res = await request(app).post('/api/auth/register').send({ email, password, displayName: 'Host' });
  expect(res.status).toBe(201);
  return res.body as { token: string; user: { userId: string } };
}

beforeAll(async () => {
  await redis.flushdb();
  await connectMongo();
  await mongoose.connection.dropDatabase();
  await UserModel.syncIndexes();
  await CategoryModel.syncIndexes();
  await authService.ensureAdmin();
  await Promise.all([categoryService.ensureDefaults(), categoryService.ensureDefaults()]);
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectMongo();
  await redis.quit();
});

describe('auth', () => {
  it('registers, logs in and returns the profile without the hash', async () => {
    const { token } = await registerHost('Alice@Example.com');
    const login = await request(app).post('/api/auth/login').send({ email: 'alice@example.com', password });
    expect(login.status).toBe(200);
    expect(JSON.stringify(login.body)).not.toContain('passwordHash');

    const me = await request(app).get('/api/auth/me').set(bearer(token));
    expect(me.body).toMatchObject({ email: 'alice@example.com', role: 'host' });
  });

  it('rejects duplicates, bad credentials, bad input and bad tokens', async () => {
    const dup = await request(app)
      .post('/api/auth/register')
      .send({ email: 'alice@example.com', password, displayName: 'Again' });
    expect(dup.status).toBe(409);

    for (const email of ['alice@example.com', 'nobody@example.com']) {
      const res = await request(app).post('/api/auth/login').send({ email, password: 'wrong-password' });
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('BAD_CREDENTIALS');
    }

    const injected = await request(app).post('/api/auth/login').send({ email: { $ne: null }, password });
    expect(injected.status).toBe(400);
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set(bearer('nope'))).status).toBe(401);
  });

  it('gives guests a player token that cannot manage quizzes', async () => {
    const guest = await request(app).post('/api/auth/guest').send({ displayName: 'Neo' });
    expect(guest.status).toBe(201);
    expect(guest.body.user).toMatchObject({ role: 'player', displayName: 'Neo' });
    const res = await request(app).get('/api/quizzes').set(bearer(guest.body.token));
    expect(res.status).toBe(403);
  });
});

describe('email links', () => {
  const mail = new Queue<MailJob>(QUEUES.mail, { connection: redis, prefix: QUEUE_PREFIX });
  const post = (path: string, body: object, token = '') =>
    request(app).post(`/api/auth/${path}`).set(bearer(token)).send(body);
  const login = (email: string, pass: string) => post('login', { email, password: pass });

  /** Takes the newest queued email of this kind, as the worker would. */
  async function takeMail(kind: MailJob['kind'], to: string): Promise<MailJob> {
    return vi.waitFor(async () => {
      const job = (await mail.getJobs(['waiting'])).find((j) => j.data.kind === kind && j.data.to === to);
      if (!job) throw new Error(`no ${kind} email for ${to}`);
      await job.remove();
      return job.data;
    });
  }

  it('lets a new host build quizzes at once, but host only after confirming', async () => {
    const { token } = await registerHost('new@example.com');
    const quiz = await request(app).post('/api/quizzes').set(bearer(token)).send(quizInput());
    const openRoom = () => request(app).post('/api/rooms').set(bearer(token)).send({ quizId: quiz.body.id });

    const refused = await openRoom();
    expect(refused.status).toBe(403);
    expect(refused.body.error.code).toBe('EMAIL_NOT_VERIFIED');

    const first = await takeMail('verify', 'new@example.com');
    expect((await post('verify-email/resend', {}, token)).status).toBe(204);
    const second = await takeMail('verify', 'new@example.com');

    // Only the newest link works, only once, and a wrong guess does not use it up.
    expect((await post('verify-email', { token: first.token })).status).toBe(400);
    expect((await post('verify-email', { token: 'nonsense' })).status).toBe(400);
    expect((await post('reset-password', { token: second.token, password })).status).toBe(400);
    expect((await post('verify-email', { token: second.token })).status).toBe(204);
    expect((await post('verify-email', { token: second.token })).body.error.code).toBe('BAD_LINK');

    const me = await request(app).get('/api/auth/me').set(bearer(token));
    expect(me.body.emailVerified).toBe(true);
    expect((await openRoom()).status).toBe(201);
  });

  it('treats accounts older than email confirmation as confirmed', async () => {
    const { token } = await registerHost('old@example.com');
    await UserModel.updateOne({ email: 'old@example.com' }, { $unset: { emailVerified: 1 } });
    const me = await request(app).get('/api/auth/me').set(bearer(token));
    expect(me.body.emailVerified).toBe(true);
  });

  it('resets a password once, confirms the address and ends old sessions', async () => {
    const { token } = await registerHost('forgetful@example.com');
    const stored = await UserModel.findOne({ email: 'forgetful@example.com' });
    // Sessions are dated to the second, so the reset has to land in a later one.
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    expect((await post('forgot-password', { email: 'Forgetful@example.com' })).status).toBe(204);
    const reset = await takeMail('reset', 'forgetful@example.com');
    expect(await redis.get(`auth:reset:${stored!.id}`)).not.toContain(reset.token!.split('.')[1]);

    expect((await post('reset-password', { token: reset.token, password: 'short' })).status).toBe(400);
    expect((await post('reset-password', { token: reset.token, password: 'A brand-new 1' })).status).toBe(204);
    expect((await post('reset-password', { token: reset.token, password: 'Another-1-here' })).status).toBe(400);

    expect((await request(app).get('/api/auth/me').set(bearer(token))).status).toBe(401);
    expect((await login('forgetful@example.com', password)).status).toBe(401);
    const fresh = await login('forgetful@example.com', 'A brand-new 1');
    expect(fresh.body.user.emailVerified).toBe(true);
    expect((await request(app).get('/api/auth/me').set(bearer(fresh.body.token))).status).toBe(200);
  });

  it('answers the same for an unknown email and sends nothing', async () => {
    const res = await post('forgot-password', { email: 'stranger@example.com' });
    expect(res.status).toBe(204);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect((await mail.getJobs(['waiting'])).some((j) => j.data.to === 'stranger@example.com')).toBe(false);
  });

  it('stops password guessing without locking out other accounts', async () => {
    await registerHost('target@example.com');
    for (let i = 0; i < 10; i++) expect((await login('target@example.com', `guess-${i}`)).status).toBe(401);
    const blocked = await login('target@example.com', password);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('TOO_MANY_ATTEMPTS');
    expect((await login('alice@example.com', password)).status).toBe(200);
  });

  it('demands a strong password for new accounts', async () => {
    for (const weak of ['12345678', 'alllowercase1!', 'ALLUPPERCASE1!', 'NoNumbers!', 'NoSpecial123', 'Ab1!']) {
      const res = await post('register', { email: 'weak@example.com', password: weak, displayName: 'Weak' });
      expect(res.status, weak).toBe(400);
    }
  });

  it('renames the account in a new session', async () => {
    const { token } = await registerHost('rename@example.com');
    const patch = (displayName: string) => request(app).patch('/api/auth/me').set(bearer(token)).send({ displayName });
    expect((await patch('x')).status).toBe(400);
    const renamed = await patch('  Priya  ');
    expect(renamed.body.user.displayName).toBe('Priya');
    const me = await request(app).get('/api/auth/me').set(bearer(renamed.body.token));
    expect(me.body.displayName).toBe('Priya');
  });

  it('changes the password, keeps this device signed in and ends the others', async () => {
    const { token } = await registerHost('change@example.com');
    const verify = await takeMail('verify', 'change@example.com');
    await post('verify-email', { token: verify.token });
    await post('forgot-password', { email: 'change@example.com' });
    const reset = await takeMail('reset', 'change@example.com');
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    const change = (currentPassword: string, next: string) =>
      post('me/password', { currentPassword, password: next }, token);

    expect((await change('Wrong-pass-1', 'Brand-new-9')).body.error.code).toBe('WRONG_PASSWORD');
    expect((await change(password, '12345678')).status).toBe(400);
    expect((await change(password, password)).body.error.code).toBe('SAME_PASSWORD');
    const changed = await change(password, 'Brand-new-9');
    expect(changed.status).toBe(200);
    expect(JSON.stringify(changed.body)).not.toContain('passwordHash');

    const me = (session: string) => request(app).get('/api/auth/me').set(bearer(session));
    expect((await me(token)).status).toBe(401);
    expect((await me(changed.body.token)).status).toBe(200);
    expect((await post('reset-password', { token: reset.token, password: 'Sneaky-one-1' })).status).toBe(400);
    expect((await login('change@example.com', password)).status).toBe(401);
    expect((await login('change@example.com', 'Brand-new-9')).status).toBe(200);
    expect((await takeMail('password-changed', 'change@example.com')).token).toBeUndefined();

    const guest = await post('guest', { displayName: 'Neo' });
    expect((await post('me/password', { currentPassword: 'x', password }, guest.body.token)).status).toBe(403);
  });

  it('changes the email only after the new address is confirmed', async () => {
    const { token } = await registerHost('before@example.com');
    const verify = await takeMail('verify', 'before@example.com');
    await post('verify-email', { token: verify.token });
    const change = (email: string, pass = password) => post('me/email', { email, password: pass }, token);

    expect((await change('after@example.com', 'wrong')).body.error.code).toBe('WRONG_PASSWORD');
    expect((await change('before@example.com')).status).toBe(400);
    expect((await change('alice@example.com')).status).toBe(409);
    expect((await change('admin@example.com')).status).toBe(409);

    expect((await change('typo@example.com')).status).toBe(204);
    const typo = await takeMail('email', 'typo@example.com');
    expect((await change('after@example.com')).status).toBe(204);
    const right = await takeMail('email', 'after@example.com');
    expect((await login('before@example.com', password)).body.user.pendingEmail).toBe('after@example.com');

    // A reset link already sent to the old address must not outlive the change.
    await post('forgot-password', { email: 'before@example.com' });
    const reset = await takeMail('reset', 'before@example.com');

    expect((await post('confirm-new-email', { token: typo.token })).status).toBe(400);
    expect((await post('confirm-new-email', { token: right.token })).status).toBe(204);
    expect((await post('confirm-new-email', { token: right.token })).status).toBe(400);
    expect((await post('reset-password', { token: reset.token, password })).status).toBe(400);
    expect((await takeMail('email-changed', 'before@example.com')).token).toBeUndefined();

    expect((await login('before@example.com', password)).status).toBe(401);
    const user = (await login('after@example.com', password)).body.user;
    expect(user).toMatchObject({ email: 'after@example.com', emailVerified: true });
    expect(user.pendingEmail).toBeUndefined();
  });

  it('refuses a new email that someone registered while it was pending', async () => {
    const { token } = await registerHost('slow@example.com');
    await post('me/email', { email: 'contested@example.com', password }, token);
    const link = await takeMail('email', 'contested@example.com');
    await registerHost('contested@example.com');
    expect((await post('confirm-new-email', { token: link.token })).status).toBe(409);
    expect((await login('slow@example.com', password)).status).toBe(200);
  });

  it('keeps the admin on the address set in .env', async () => {
    const admin = await login('admin@example.com', 'Test-only-admin-1');
    const res = await post('me/email', { email: 'x@example.com', password: 'Test-only-admin-1' }, admin.body.token);
    expect(res.body.error.code).toBe('ADMIN_EMAIL_FIXED');
  });

  it('escapes the name in the email', () => {
    const job: MailJob = { kind: 'verify', to: 'a@example.com', displayName: '<b>"Bo"</b>', token: 'id.secret' };
    const { html, text } = renderMail(job);
    expect(html).not.toContain('<b>');
    expect(text).toContain('/verify-email#id.secret');
  });
});

describe('quizzes', () => {
  it('supports the full lifecycle for the owner only', async () => {
    const owner = await registerHost('owner@example.com');
    const other = await registerHost('other@example.com');

    const created = await request(app).post('/api/quizzes').set(bearer(owner.token)).send(quizInput());
    expect(created.status).toBe(201);
    const url = `/api/quizzes/${created.body.id}`;
    expect(created.body.questions[0].questionId).toMatch(/^[0-9a-f-]{36}$/);

    const list = await request(app).get('/api/quizzes').set(bearer(owner.token));
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({ questionCount: 3 });
    expect(list.body[0].questions).toBeUndefined();

    expect((await request(app).get(url).set(bearer(other.token))).status).toBe(404);
    expect((await request(app).put(url).set(bearer(other.token)).send(quizInput())).status).toBe(404);
    expect((await request(app).delete(url).set(bearer(other.token))).status).toBe(404);

    const updated = await request(app)
      .put(url)
      .set(bearer(owner.token))
      .send({ ...quizInput(1), title: 'Renamed' });
    expect(updated.body).toMatchObject({ title: 'Renamed' });
    expect(updated.body.questions).toHaveLength(1);

    expect((await request(app).delete(url).set(bearer(owner.token))).status).toBe(204);
    expect((await request(app).get(url).set(bearer(owner.token))).status).toBe(404);
  });

  it('refuses unknown categories but lets a quiz keep a removed one', async () => {
    const { token } = await registerHost('categories@example.com');
    const listed = await request(app).get('/api/quizzes/categories').set(bearer(token));
    expect(listed.body).toEqual(['DSA', 'General', 'JavaScript', 'System Design']);

    const send = (category: string) =>
      request(app).post('/api/quizzes').set(bearer(token)).send({ ...quizInput(1), category });
    const refused = await send('Retired');
    expect(refused.status).toBe(400);
    expect(refused.body.error.code).toBe('UNKNOWN_CATEGORY');

    const created = await send('System Design');
    expect(created.status).toBe(201);
    await QuizModel.updateOne({ _id: created.body.id }, { category: 'Retired' });
    const edit = (category: string) =>
      request(app).put(`/api/quizzes/${created.body.id}`).set(bearer(token)).send({ ...quizInput(1), category });
    expect((await edit('Retired')).status).toBe(200);
    expect((await edit('Invented')).status).toBe(400);
    expect((await edit('General')).body.category).toBe('General');
    expect((await edit('Retired')).status).toBe(400);
  });

  it('validates limits', async () => {
    const { token } = await registerHost('limits@example.com');
    const send = (body: object) => request(app).post('/api/quizzes').set(bearer(token)).send(body);
    expect((await send(quizInput(1, { timeLimitSec: 4 }))).status).toBe(400);
    expect((await send(quizInput(1, { timeLimitSec: 121 }))).status).toBe(400);
    expect((await send(quizInput(1, { basePoints: 2001 }))).status).toBe(400);
    expect((await send({ ...quizInput(1), questions: [] })).status).toBe(400);
    const duplicated = quizInput(1).questions[0]!.options.map((o) => ({ ...o, id: 'A' as const }));
    expect((await send(quizInput(1, { options: duplicated }))).status).toBe(400);
  });
});

describe('admin', () => {
  const signIn = async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'Test-only-admin-1' });
    expect(res.status).toBe(200);
    return res.body as { token: string; user: { isAdmin?: boolean } };
  };

  it('marks only the admin account and keeps its email out of open sign-up', async () => {
    const admin = await signIn();
    expect(admin.user.isAdmin).toBe(true);
    expect((await request(app).get('/api/auth/me').set(bearer(admin.token))).body.isAdmin).toBe(true);

    const host = await registerHost('ordinary@example.com');
    expect(host.user).not.toHaveProperty('isAdmin');

    await UserModel.deleteOne({ email: 'admin@example.com' });
    const claim = await request(app)
      .post('/api/auth/register')
      .send({ email: ' ADMIN@example.com ', password, displayName: 'Mallory' });
    expect(claim.status).toBe(409);
    // A deleted admin loses access at once, although the token is still valid.
    expect((await request(app).get('/api/admin/categories').set(bearer(admin.token))).status).toBe(403);

    await Promise.all([authService.ensureAdmin(), authService.ensureAdmin()]);
    expect(await UserModel.countDocuments({ email: 'admin@example.com' })).toBe(1);
  });

  it('lets only the admin manage categories', async () => {
    const { token } = await signIn();
    const host = await registerHost('curious@example.com');
    const guest = await request(app).post('/api/auth/guest').send({ displayName: 'Neo' });
    const url = '/api/admin/categories';
    for (const other of [host.token, guest.body.token]) {
      expect((await request(app).get(url).set(bearer(other))).status).toBe(403);
      expect((await request(app).post(url).set(bearer(other)).send({ name: 'Mine' })).status).toBe(403);
      expect((await request(app).delete(`${url}/${'0'.repeat(24)}`).set(bearer(other))).status).toBe(403);
    }
    expect((await request(app).get(url)).status).toBe(401);

    const add = (name: string) => request(app).post(url).set(bearer(token)).send({ name });
    const python = await add('  Python ');
    expect(python.status).toBe(201);
    expect(python.body.name).toBe('Python');
    expect((await add('python')).status).toBe(409);
    expect((await add(' ')).status).toBe(400);

    // Hosts can use it straight away.
    const quiz = await request(app)
      .post('/api/quizzes')
      .set(bearer(host.token))
      .send({ ...quizInput(1), category: 'Python' });
    expect(quiz.status).toBe(201);

    const remove = (id: string) => request(app).delete(`${url}/${id}`).set(bearer(token));
    expect((await remove(python.body.id)).status).toBe(204);
    expect((await remove(python.body.id)).status).toBe(404);
    const kept = await request(app).get(`/api/quizzes/${quiz.body.id}`).set(bearer(host.token));
    expect(kept.body.category).toBe('Python');
  });

  it('never removes the last category', async () => {
    const { token } = await signIn();
    const list = await request(app).get('/api/admin/categories').set(bearer(token));
    const results: number[] = [];
    for (const { id } of list.body as { id: string }[]) {
      results.push((await request(app).delete(`/api/admin/categories/${id}`).set(bearer(token))).status);
    }
    expect(results).toEqual([204, 204, 204, 409]);
  });
});

describe('matches', () => {
  it('archives once and shows the report to the host and participants only', async () => {
    const host = await registerHost('match@example.com');
    const guest = await request(app).post('/api/auth/guest').send({ displayName: 'Trinity' });
    const stranger = await request(app).post('/api/auth/guest').send({ displayName: 'Smith' });
    const match = {
      roomCode: 'QZ4822',
      quizId: String(new mongoose.Types.ObjectId()),
      hostId: host.user.userId,
      title: 'Fixture quiz',
      totalPlayers: 1,
      leaderboard: [
        { rank: 1, userId: guest.body.user.userId, displayName: 'Trinity', score: 1500, correctCount: 1 },
      ],
      questionStats: [],
      startedAt: new Date('2026-01-01T00:00:00Z'),
      finishedAt: new Date('2026-01-01T00:05:00Z'),
    };
    await matchRepository.saveOnce(match);
    await matchRepository.saveOnce(match);

    const list = await request(app).get('/api/matches').set(bearer(host.token));
    expect(list.body).toMatchObject({ total: 1, matches: [{ title: 'Fixture quiz', questionCount: 0, totalPlayers: 1 }] });
    const get = (token: string) => request(app).get('/api/matches/qz4822').set(bearer(token));
    expect((await get(host.token)).body.leaderboard[0].score).toBe(1500);
    expect((await get(guest.body.token)).status).toBe(200);
    expect((await get(stranger.body.token)).status).toBe(404);
  });

  it('pages through the history, newest first, without other hosts in it', async () => {
    const host = await registerHost('history@example.com');
    const minute = (i: number) => new Date(Date.UTC(2026, 0, 2, 0, i));
    for (let i = 0; i < 23; i++) {
      await matchRepository.saveOnce({
        roomCode: `HS${String(i).padStart(4, '2')}`,
        quizId: String(new mongoose.Types.ObjectId()),
        hostId: host.user.userId,
        title: `Match ${i}`,
        totalPlayers: 0,
        leaderboard: [],
        questionStats: [],
        startedAt: minute(i),
        finishedAt: minute(i),
      });
    }
    const page = (query = '') => request(app).get(`/api/matches${query}`).set(bearer(host.token));
    const first = (await page()).body;
    expect(first.total).toBe(23);
    expect(first.matches.map((m: { title: string }) => m.title)).toEqual(Array.from({ length: 20 }, (_, i) => `Match ${22 - i}`));
    const second = (await page(`?before=${first.matches.at(-1).finishedAt}`)).body;
    expect(second.matches.map((m: { title: string }) => m.title)).toEqual(['Match 2', 'Match 1', 'Match 0']);
    expect((await page('?before=nonsense')).body.matches).toHaveLength(20);
  });
});
