import { model, Schema, type Types } from 'mongoose';

export const OPTION_IDS = ['A', 'B', 'C', 'D'] as const;
export type OptionId = (typeof OPTION_IDS)[number];

export interface Question {
  questionId: string;
  prompt: string;
  codeSnippet?: string;
  codeLanguage?: string;
  options: { id: OptionId; text: string }[];
  correctOptionId: OptionId;
  timeLimitSec: number;
  basePoints: number;
}

export interface QuizRecord {
  _id: Types.ObjectId;
  hostId: Types.ObjectId;
  title: string;
  category: string;
  questions: Question[];
  createdAt: Date;
  updatedAt: Date;
}

const optionSchema = new Schema(
  { id: { type: String, enum: OPTION_IDS, required: true }, text: { type: String, required: true } },
  { _id: false },
);

const questionSchema = new Schema(
  {
    questionId: { type: String, required: true },
    prompt: { type: String, required: true },
    codeSnippet: String,
    codeLanguage: String,
    options: { type: [optionSchema], required: true },
    correctOptionId: { type: String, enum: OPTION_IDS, required: true },
    timeLimitSec: { type: Number, min: 5, max: 120, required: true },
    basePoints: { type: Number, min: 100, max: 2000, required: true },
  },
  { _id: false },
);

const quizSchema = new Schema(
  {
    hostId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true },
    // Checked in quiz.service.ts: the admin can change the allowed names.
    category: { type: String, required: true },
    questions: { type: [questionSchema], required: true },
  },
  { timestamps: true },
);

export const QuizModel = model('Quiz', quizSchema);
