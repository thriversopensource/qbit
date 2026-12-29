import { HttpErrorResponse } from '@angular/common/http';

/** The server's own message when there is one, otherwise something a person can act on. */
export function apiErrorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    const message: unknown = err.error?.error?.message;
    if (typeof message === 'string') return message;
    if (err.status === 0 || err.status >= 502) return 'Cannot reach the server. Try again in a moment.';
  }
  return 'Something went wrong. Try again.';
}
