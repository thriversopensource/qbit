import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { apiErrorMessage } from '../../core/api-error';
import { AuthService } from '../../core/auth.service';
import { strongPassword } from '../../core/password';
import { PasswordRulesComponent } from '../../shared/password-rules/password-rules.component';

@Component({
  selector: 'app-account',
  imports: [PasswordRulesComponent, ReactiveFormsModule, RouterLink],
  templateUrl: './account.component.html',
  styleUrl: './account.component.scss',
})
export class AccountComponent {
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly user = this.auth.user;
  protected readonly busy = signal(false);
  protected readonly nameSaved = signal(false);
  protected readonly nameError = signal('');
  protected readonly emailError = signal('');
  protected readonly passwordSaved = signal(false);
  protected readonly passwordError = signal('');

  protected readonly nameForm = this.fb.group({
    displayName: [
      this.user()?.displayName ?? '',
      [Validators.required, Validators.minLength(2), Validators.maxLength(24)],
    ],
  });
  protected readonly emailForm = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly passwordForm = this.fb.group({
    currentPassword: ['', Validators.required],
    password: ['', strongPassword],
  });

  constructor() {
    // The new address may have been confirmed on another device.
    this.auth.refresh().catch(() => undefined);
  }

  protected async rename(): Promise<void> {
    if (this.nameForm.invalid || this.busy()) return;
    this.busy.set(true);
    this.nameError.set('');
    this.nameSaved.set(false);
    try {
      const { user } = await this.auth.rename(this.nameForm.getRawValue().displayName);
      this.nameForm.reset({ displayName: user.displayName });
      this.nameSaved.set(true);
    } catch (err) {
      this.nameError.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async changeEmail(): Promise<void> {
    if (this.emailForm.invalid || this.busy()) return;
    this.busy.set(true);
    this.emailError.set('');
    try {
      const { email, password } = this.emailForm.getRawValue();
      await this.auth.requestEmailChange(email, password);
      this.emailForm.reset();
    } catch (err) {
      this.emailError.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async changePassword(): Promise<void> {
    if (this.passwordForm.invalid || this.busy()) return;
    this.busy.set(true);
    this.passwordError.set('');
    this.passwordSaved.set(false);
    try {
      const { currentPassword, password } = this.passwordForm.getRawValue();
      await this.auth.changePassword(currentPassword, password);
      this.passwordForm.reset();
      this.passwordSaved.set(true);
    } catch (err) {
      this.passwordError.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
