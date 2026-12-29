import { Component, computed, inject, input, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { apiErrorMessage } from '../../../core/api-error';
import { AuthService } from '../../../core/auth.service';

const COPY = {
  verify: {
    title: 'Confirm your email',
    text: 'One tap and you can host live quizzes.',
    button: 'Confirm email',
    doneTitle: 'Email confirmed',
    doneText: 'You can host live quizzes now.',
    next: '/quizzes',
    nextLabel: 'Go to my quizzes',
    nextName: 'My quizzes',
  },
  change: {
    title: 'Confirm your new email',
    text: 'One tap and your Qbit account uses this address.',
    button: 'Use this email',
    doneTitle: 'Email changed',
    doneText: 'Use this address the next time you sign in.',
    next: '/account',
    nextLabel: 'Go to my profile',
    nextName: 'your profile',
  },
};

/** Waits for a tap, because mail scanners open links and would use this one up. */
@Component({
  selector: 'app-verify-email',
  imports: [RouterLink],
  templateUrl: './verify-email.component.html',
  styleUrl: './verify-email.component.scss',
})
export class VerifyEmailComponent {
  private readonly auth = inject(AuthService);
  private readonly token = inject(ActivatedRoute).snapshot.fragment ?? '';

  /** Route data: which of the two links brought the visitor here. */
  readonly purpose = input.required<keyof typeof COPY>();

  protected readonly copy = computed(() => COPY[this.purpose()]);
  protected readonly done = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected async confirm(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await (this.purpose() === 'change' ? this.auth.confirmNewEmail(this.token) : this.auth.verifyEmail(this.token));
      // The visitor may be signed in here, or not at all.
      if (this.auth.isHost()) this.auth.refresh().catch(() => undefined);
      this.done.set(true);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
