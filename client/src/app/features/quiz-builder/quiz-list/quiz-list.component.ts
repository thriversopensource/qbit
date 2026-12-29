import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../../../core/api-error';
import { AuthService } from '../../../core/auth.service';
import { MatchApiService } from '../../../core/match-api.service';
import { QuizSummary } from '../../../core/models';
import { QuizApiService } from '../../../core/quiz-api.service';

@Component({
  selector: 'app-quiz-list',
  imports: [DatePipe, RouterLink],
  templateUrl: './quiz-list.component.html',
  styleUrl: './quiz-list.component.scss',
})
export class QuizListComponent {
  private readonly api = inject(QuizApiService);
  private readonly matches = inject(MatchApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly quizzes = signal<QuizSummary[] | null>(null);
  protected readonly user = this.auth.user;
  protected readonly resent = signal(false);
  protected readonly error = signal('');
  /** The quiz whose delete button was pressed once and is waiting for confirmation. */
  protected readonly confirming = signal<string | null>(null);

  constructor() {
    void this.load();
    // The link may have been opened on another device. Failing is harmless: the notice just stays.
    if (this.user()?.emailVerified === false) this.auth.refresh().catch(() => undefined);
  }

  protected async host(id: string): Promise<void> {
    this.error.set('');
    try {
      const { roomCode } = await firstValueFrom(this.matches.createRoom(id));
      await this.router.navigate(['/host', roomCode]);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    }
  }

  protected async resend(): Promise<void> {
    this.error.set('');
    this.resent.set(true);
    try {
      await this.auth.resendVerification();
    } catch (err) {
      this.resent.set(false);
      this.error.set(apiErrorMessage(err));
    }
  }

  protected async remove(id: string): Promise<void> {
    if (this.confirming() !== id) {
      this.confirming.set(id);
      return;
    }
    this.confirming.set(null);
    try {
      await firstValueFrom(this.api.remove(id));
      this.quizzes.update((list) => list?.filter((quiz) => quiz.id !== id) ?? null);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    }
  }

  private async load(): Promise<void> {
    try {
      this.quizzes.set(await firstValueFrom(this.api.list()));
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    }
  }
}
