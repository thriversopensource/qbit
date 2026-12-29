import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { Session, User } from './models';

const STORAGE_KEY = 'qbit.session';

/**
 * Hosts are kept in localStorage so they stay signed in. Guests are kept in sessionStorage so each
 * tab can be a different player, and playing in one tab does not sign a host out in another.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly session = signal<Session | null>(readSession());

  readonly user = computed(() => this.session()?.user ?? null);
  readonly token = computed(() => this.session()?.token ?? null);
  readonly isHost = computed(() => this.user()?.role === 'host');
  /** Only decides what to show: the server checks every admin request itself. */
  readonly isAdmin = computed(() => this.user()?.isAdmin === true);

  login(email: string, password: string): Promise<Session> {
    return this.start(this.http.post<Session>('/api/auth/login', { email, password }));
  }

  register(displayName: string, email: string, password: string): Promise<Session> {
    return this.start(this.http.post<Session>('/api/auth/register', { displayName, email, password }));
  }

  guest(displayName: string): Promise<Session> {
    return this.start(this.http.post<Session>('/api/auth/guest', { displayName }));
  }

  rename(displayName: string): Promise<Session> {
    return this.start(this.http.patch<Session>('/api/auth/me', { displayName }));
  }

  async requestEmailChange(email: string, password: string): Promise<void> {
    await firstValueFrom(this.http.post<void>('/api/auth/me/email', { email, password }));
    await this.refresh();
  }

  /** Signs every other device out. The new session keeps this one signed in. */
  changePassword(currentPassword: string, password: string): Promise<Session> {
    return this.start(this.http.post<Session>('/api/auth/me/password', { currentPassword, password }));
  }

  confirmNewEmail(token: string): Promise<void> {
    return firstValueFrom(this.http.post<void>('/api/auth/confirm-new-email', { token }));
  }

  verifyEmail(token: string): Promise<void> {
    return firstValueFrom(this.http.post<void>('/api/auth/verify-email', { token }));
  }

  resendVerification(): Promise<void> {
    return firstValueFrom(this.http.post<void>('/api/auth/verify-email/resend', {}));
  }

  forgotPassword(email: string): Promise<void> {
    return firstValueFrom(this.http.post<void>('/api/auth/forgot-password', { email }));
  }

  resetPassword(token: string, password: string): Promise<void> {
    return firstValueFrom(this.http.post<void>('/api/auth/reset-password', { token, password }));
  }

  /** Picks up changes made elsewhere, such as confirming the email on a phone. */
  async refresh(): Promise<void> {
    const token = this.token();
    if (!token) return;
    const user = await firstValueFrom(this.http.get<User>('/api/auth/me'));
    if (this.token() === token) this.save({ token, user });
  }

  logout(): void {
    if (this.isHost()) localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    this.session.set(readSession());
  }

  private async start(request: Observable<Session>): Promise<Session> {
    const session = await firstValueFrom(request);
    this.save(session);
    return session;
  }

  private save(session: Session): void {
    if (session.user.role === 'host') {
      sessionStorage.removeItem(STORAGE_KEY);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } else {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    }
    this.session.set(session);
  }
}

function readSession(): Session | null {
  for (const storage of [sessionStorage, localStorage]) {
    try {
      const session = JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null') as Session | null;
      if (session && !isExpired(session.token)) return session;
    } catch {
      // Corrupt entry: drop it below.
    }
    storage.removeItem(STORAGE_KEY);
  }
  return null;
}

function isExpired(token: string): boolean {
  const payload = token.split('.')[1] ?? '';
  const claims = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number };
  return (claims.exp ?? 0) * 1000 <= Date.now();
}
