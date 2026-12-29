import { DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { BoardRow } from '../../core/models';

@Component({
  selector: 'app-leaderboard-table',
  imports: [DecimalPipe],
  templateUrl: './leaderboard-table.component.html',
  styleUrl: './leaderboard-table.component.scss',
})
export class LeaderboardTableComponent {
  readonly rows = input.required<BoardRow[]>();
  readonly totalPlayers = input.required<number>();
  /** The viewing player, shown in their own card and highlighted in the table. */
  readonly me = input<{ userId: string; rank: number | null; score: number } | null>(null);

  protected readonly showCorrect = computed(() => this.rows().some((row) => row.correctCount !== undefined));

  protected rankLabel(rank: number): string {
    return `#${String(rank).padStart(2, '0')}`;
  }
}
