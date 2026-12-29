import bcrypt from 'bcryptjs';
import { env } from '../configs/env.js';
import { connectMongo, disconnectMongo } from '../configs/mongo.config.js';
import { quizRepository } from '../repository/quiz.repository.js';
import { userRepository } from '../repository/user.repository.js';
import { BCRYPT_ROUNDS } from '../service/auth.service.js';
import { withQuestionIds } from '../service/quiz.service.js';
import { registerSchema } from '../validations/auth.validation.js';
import { quizSchema, type QuizInput } from '../validations/quiz.validation.js';

const options = (A: string, B: string, C: string, D: string) => [
  { id: 'A' as const, text: A },
  { id: 'B' as const, text: B },
  { id: 'C' as const, text: C },
  { id: 'D' as const, text: D },
];

const demoQuiz: QuizInput = {
  title: 'JavaScript & System Design Warm-Up',
  category: 'JavaScript',
  questions: [
    {
      prompt: 'What does this print?',
      codeLanguage: 'javascript',
      codeSnippet: `for (var i = 0; i < 3; i++) {
  setTimeout(() => console.log(i), 0);
}`,
      options: options('0 1 2', '3 3 3', '0 0 0', 'undefined, three times'),
      correctOptionId: 'B',
      timeLimitSec: 20,
      basePoints: 500,
    },
    {
      prompt: 'In what order are these logged?',
      codeLanguage: 'javascript',
      codeSnippet: `console.log('A');
setTimeout(() => console.log('B'), 0);
Promise.resolve().then(() => console.log('C'));
console.log('D');`,
      options: options('A B C D', 'A D B C', 'A D C B', 'A C D B'),
      correctOptionId: 'C',
      timeLimitSec: 20,
      basePoints: 500,
    },
    {
      prompt: 'Two requests run this at the same time for the same user. What can go wrong?',
      codeLanguage: 'javascript',
      codeSnippet: `const seen = await redis.get(lockKey);
if (!seen) {
  await redis.set(lockKey, '1');
  await redis.zincrby(board, points, userId);
}`,
      options: options(
        'Nothing: Redis is single-threaded',
        'A deadlock',
        'The key expires early',
        'Both can pass the check and score twice',
      ),
      correctOptionId: 'D',
      timeLimitSec: 20,
      basePoints: 800,
    },
    {
      prompt: 'Which Redis structure returns a Top 10 and a single player rank efficiently?',
      options: options('Sorted Set', 'List', 'Hash', 'Stream'),
      correctOptionId: 'A',
      timeLimitSec: 20,
      basePoints: 500,
    },
    {
      prompt: 'An API node keeps round deadlines in setTimeout and crashes mid-round. What happens?',
      codeLanguage: 'typescript',
      codeSnippet: `setTimeout(() => lockRound(roomCode, qIndex), timeLimitMs);`,
      options: options(
        'Another node picks up the timer',
        'The round never locks',
        'The round locks early',
        'Redis replays the timer',
      ),
      correctOptionId: 'B',
      timeLimitSec: 20,
      basePoints: 1000,
    },
  ],
};

if (!env.SEED_HOST_EMAIL || !env.SEED_HOST_PASSWORD) {
  throw new Error('Set SEED_HOST_EMAIL and SEED_HOST_PASSWORD in .env before seeding');
}
const account = registerSchema.parse({
  email: env.SEED_HOST_EMAIL,
  password: env.SEED_HOST_PASSWORD,
  displayName: 'Demo Host',
});

await connectMongo();
try {
  const host = await userRepository.upsertByEmail({
    email: account.email,
    displayName: account.displayName,
    passwordHash: await bcrypt.hash(account.password, BCRYPT_ROUNDS),
    role: 'host',
    emailVerified: true,
  });
  const quiz = await quizRepository.replaceByTitle(
    String(host._id),
    withQuestionIds(quizSchema.parse(demoQuiz)),
  );
  console.log(`Seeded host ${account.email} and quiz "${quiz.title}" (${quiz.questions.length} questions)`);
} finally {
  await disconnectMongo();
}
