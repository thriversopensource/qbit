import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Quiz, QuizInput, QuizSummary } from './models';

@Injectable({ providedIn: 'root' })
export class QuizApiService {
  private readonly http = inject(HttpClient);

  list(): Observable<QuizSummary[]> {
    return this.http.get<QuizSummary[]>('/api/quizzes');
  }

  categories(): Observable<string[]> {
    return this.http.get<string[]>('/api/quizzes/categories');
  }

  get(id: string): Observable<Quiz> {
    return this.http.get<Quiz>(`/api/quizzes/${id}`);
  }

  create(quiz: QuizInput): Observable<Quiz> {
    return this.http.post<Quiz>('/api/quizzes', quiz);
  }

  update(id: string, quiz: QuizInput): Observable<Quiz> {
    return this.http.put<Quiz>(`/api/quizzes/${id}`, quiz);
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`/api/quizzes/${id}`);
  }
}
