import { AbstractControl, ValidationErrors } from '@angular/forms';

/** Mirrors newPasswordSchema on the server, which has the final say. */
export const PASSWORD_RULES = [
  { label: '8 characters or more', passes: (value: string) => value.length >= 8 },
  { label: 'A capital letter', passes: (value: string) => /\p{Lu}/u.test(value) },
  { label: 'A small letter', passes: (value: string) => /\p{Ll}/u.test(value) },
  { label: 'A number', passes: (value: string) => /\d/.test(value) },
  { label: 'A special character (! or #)', passes: (value: string) => /[^\p{L}\p{N}\s]/u.test(value) },
];

export function strongPassword(control: AbstractControl<string>): ValidationErrors | null {
  return PASSWORD_RULES.every((rule) => rule.passes(control.value)) ? null : { weak: true };
}
