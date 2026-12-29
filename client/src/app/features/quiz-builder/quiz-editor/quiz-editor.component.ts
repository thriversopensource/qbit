import { Component, inject, input, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../../../core/api-error';
import { OPTION_IDS, OptionId, Question, QuizInput } from '../../../core/models';
import { QuizApiService } from '../../../core/quiz-api.service';

@Component({
  selector: 'app-quiz-editor',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './quiz-editor.component.html',
  styleUrl: './quiz-editor.component.scss',
})
export class QuizEditorComponent implements OnInit {
  private readonly api = inject(QuizApiService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Route parameter: absent when creating a quiz. */
  readonly id = input<string>();

  protected readonly categories = signal<string[]>([]);
  protected readonly optionIds = OPTION_IDS;
  protected readonly maxQuestions = 50;
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly ready = signal(false);

  protected readonly form = this.fb.group({
    title: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(120)]],
    category: '',
    questions: this.fb.array([this.questionGroup()]),
  });

  protected get questions() {
    return this.form.controls.questions;
  }

  async ngOnInit(): Promise<void> {
    const id = this.id();
    try {
      const [offered, quiz] = await Promise.all([
        firstValueFrom(this.api.categories()),
        id ? firstValueFrom(this.api.get(id)) : null,
      ]);
      const category = quiz?.category ?? offered[0] ?? '';
      // Keep showing the category of an older quiz after it was taken off the list.
      this.categories.set(offered.includes(category) ? offered : [...offered, category]);
      this.form.patchValue({ category });
      if (quiz) {
        this.form.patchValue({ title: quiz.title });
        this.questions.clear();
        quiz.questions.forEach((question) => this.questions.push(this.questionGroup(question)));
      }
    } catch (err) {
      this.error.set(apiErrorMessage(err));
      return;
    }
    this.ready.set(true);
  }

  protected addQuestion(): void {
    this.questions.push(this.questionGroup());
  }

  protected removeQuestion(index: number): void {
    this.questions.removeAt(index);
  }

  protected moveQuestion(index: number, offset: -1 | 1): void {
    const group = this.questions.at(index);
    this.questions.removeAt(index);
    this.questions.insert(index + offset, group);
  }

  protected async save(): Promise<void> {
    if (this.busy()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Fill in the highlighted fields before saving.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const id = this.id();
      const quiz = this.toQuiz();
      await firstValueFrom(id ? this.api.update(id, quiz) : this.api.create(quiz));
      await this.router.navigate(['/quizzes']);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  private questionGroup(question?: Question) {
    const text = (id: OptionId) => question?.options.find((option) => option.id === id)?.text ?? '';
    const option = (id: OptionId) =>
      this.fb.control(text(id), [Validators.required, Validators.maxLength(200)]);
    return this.fb.group({
      questionId: question?.questionId ?? '',
      prompt: [
        question?.prompt ?? '',
        [Validators.required, Validators.minLength(3), Validators.maxLength(500)],
      ],
      codeSnippet: [question?.codeSnippet ?? '', Validators.maxLength(4000)],
      codeLanguage: [question?.codeLanguage ?? 'javascript', Validators.maxLength(30)],
      options: this.fb.group({ A: option('A'), B: option('B'), C: option('C'), D: option('D') }),
      correctOptionId: this.fb.control<OptionId>(question?.correctOptionId ?? 'A'),
      timeLimitSec: [
        question?.timeLimitSec ?? 20,
        [Validators.required, Validators.min(5), Validators.max(120)],
      ],
      basePoints: [
        question?.basePoints ?? 1000,
        [Validators.required, Validators.min(100), Validators.max(2000)],
      ],
    });
  }

  private toQuiz(): QuizInput {
    const { title, category, questions } = this.form.getRawValue();
    return {
      title,
      category,
      questions: questions.map(({ questionId, codeSnippet, codeLanguage, options, ...rest }) => ({
        ...rest,
        ...(questionId ? { questionId } : {}),
        ...(codeSnippet.trim() ? { codeSnippet, codeLanguage: codeLanguage.trim() || 'text' } : {}),
        options: OPTION_IDS.map((id) => ({ id, text: options[id] })),
      })),
    };
  }
}
