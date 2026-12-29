import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { apiErrorMessage } from '../../../core/api-error';
import { AuthService } from '../../../core/auth.service';
import { strongPassword } from '../../../core/password';
import { PasswordRulesComponent } from '../../../shared/password-rules/password-rules.component';

@Component({
  selector: 'app-reset-password',
  imports: [PasswordRulesComponent, ReactiveFormsModule, RouterLink],
  templateUrl: './reset-password.component.html',
  styleUrl: './reset-password.component.scss',
})
export class ResetPasswordComponent {
  private readonly auth = inject(AuthService);
  private readonly token = inject(ActivatedRoute).snapshot.fragment ?? '';

  protected readonly done = signal(false);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    password: ['', strongPassword],
  });

  protected async submit(): Promise<void> {
    if (this.form.invalid || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.resetPassword(this.token, this.form.getRawValue().password);
      // The server has just ended this browser's session too.
      if (this.auth.isHost()) this.auth.logout();
      this.done.set(true);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
