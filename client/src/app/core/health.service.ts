import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of, switchMap, timer } from 'rxjs';

interface HealthResponse {
  status: string;
  instanceId: string;
  uptime: number;
}

export type Health = { state: 'checking' | 'offline' } | { state: 'online'; instanceId: string };

@Injectable({ providedIn: 'root' })
export class HealthService {
  private readonly http = inject(HttpClient);

  watch(intervalMs = 15_000): Observable<Health> {
    return timer(0, intervalMs).pipe(
      switchMap(() =>
        this.http.get<HealthResponse>('/api/health').pipe(
          map((res): Health => ({ state: 'online', instanceId: res.instanceId })),
          catchError(() => of<Health>({ state: 'offline' })),
        ),
      ),
    );
  }
}
