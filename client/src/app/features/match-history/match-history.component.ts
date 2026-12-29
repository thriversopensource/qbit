import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../../core/api-error';
import { MatchApiService } from '../../core/match-api.service';
import { MatchHistory } from '../../core/models';

@Component({
  selector: 'app-match-history',
  imports: [DatePipe, RouterLink],
  templateUrl: './match-history.component.html',
  styleUrl: './match-history.component.scss',
})
export class MatchHistoryComponent {
  private readonly api = inject(MatchApiService);

  protected readonly history = signal<MatchHistory | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  constructor() {
    void this.load();
  }

  /** Loads the first page, then the next older one each time. */
  protected async load(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const shown = this.history()?.matches ?? [];
      const { total, matches } = await firstValueFrom(this.api.history(shown.at(-1)?.finishedAt));
      this.history.set({ total, matches: [...shown, ...matches] });
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
