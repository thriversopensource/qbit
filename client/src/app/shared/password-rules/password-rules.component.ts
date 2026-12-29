import { Component, computed, input } from '@angular/core';
import { PASSWORD_RULES } from '../../core/password';

/** Ticks off what a new password still needs while it is being typed. */
@Component({
  selector: 'app-password-rules',
  templateUrl: './password-rules.component.html',
  styleUrl: './password-rules.component.scss',
})
export class PasswordRulesComponent {
  readonly password = input.required<string>();

  protected readonly rules = computed(() =>
    PASSWORD_RULES.map(({ label, passes }) => ({ label, met: passes(this.password()) })),
  );
}
