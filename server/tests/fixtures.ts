import type { QuizInput } from '../src/validations/quiz.validation.js';

export function quizInput(questionCount = 3, overrides: Partial<QuizInput['questions'][number]> = {}): QuizInput {
  return {
    title: 'Fixture quiz',
    category: 'General',
    questions: Array.from({ length: questionCount }, (_, i) => ({
      prompt: `Question ${i + 1}`,
      options: [
        { id: 'A', text: 'one' },
        { id: 'B', text: 'two' },
        { id: 'C', text: 'three' },
        { id: 'D', text: 'four' },
      ],
      correctOptionId: 'B',
      timeLimitSec: 20,
      basePoints: 1000,
      ...overrides,
    })),
  };
}
