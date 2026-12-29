import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, input, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom, retry, throwError, timer } from 'rxjs';
import { apiErrorMessage } from '../../core/api-error';
import { MatchApiService } from '../../core/match-api.service';
import { MatchReport } from '../../core/models';
import { LeaderboardTableComponent } from '../../shared/leaderboard-table/leaderboard-table.component';
import { OptionDistributionChartComponent } from '../../shared/option-distribution-chart/option-distribution-chart.component';

@Component({
  selector: 'app-match-report',
  imports: [DatePipe, LeaderboardTableComponent, OptionDistributionChartComponent, RouterLink],
  templateUrl: './match-report.component.html',
  styleUrl: './match-report.component.scss',
})
export class MatchReportComponent implements OnInit {
  private readonly api = inject(MatchApiService);

  readonly roomCode = input.required<string>();

  protected readonly report = signal<MatchReport | null>(null);
  protected readonly error = signal('');

  async ngOnInit(): Promise<void> {
    try {
      // Archiving runs in the background, so a report opened right after a match may not exist yet.
      const report$ = this.api.report(this.roomCode()).pipe(
        retry({
          count: 8,
          delay: (err: unknown) =>
            err instanceof HttpErrorResponse && err.status === 404 ? timer(1_000) : throwError(() => err),
        }),
      );
      this.report.set(await firstValueFrom(report$));
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    }
  }
}
