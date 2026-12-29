import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { MatchHistory, MatchReport } from './models';

@Injectable({ providedIn: 'root' })
export class MatchApiService {
  private readonly http = inject(HttpClient);

  createRoom(quizId: string): Observable<{ roomCode: string }> {
    return this.http.post<{ roomCode: string }>('/api/rooms', { quizId });
  }

  /** Newest first. Pass the last finishedAt received to get the matches before it. */
  history(before?: string): Observable<MatchHistory> {
    return this.http.get<MatchHistory>('/api/matches', { params: before ? { before } : {} });
  }

  report(roomCode: string): Observable<MatchReport> {
    return this.http.get<MatchReport>(`/api/matches/${roomCode}`);
  }
}
