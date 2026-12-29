import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RoomStore } from '../../core/room.store';
import { CodeSnippetBlockComponent } from '../../shared/code-snippet-block/code-snippet-block.component';
import { CountdownBarComponent } from '../../shared/countdown-bar/countdown-bar.component';
import { LeaderboardTableComponent } from '../../shared/leaderboard-table/leaderboard-table.component';
import { OptionDistributionChartComponent } from '../../shared/option-distribution-chart/option-distribution-chart.component';

@Component({
  selector: 'app-host-dashboard',
  imports: [
    CodeSnippetBlockComponent,
    CountdownBarComponent,
    LeaderboardTableComponent,
    OptionDistributionChartComponent,
    RouterLink,
  ],
  providers: [RoomStore],
  templateUrl: './host-dashboard.component.html',
  styleUrl: './host-dashboard.component.scss',
})
export class HostDashboardComponent implements OnInit {
  protected readonly store = inject(RoomStore);

  readonly roomCode = input.required<string>();

  protected readonly busy = signal(false);
  protected readonly copied = signal(false);
  protected readonly room = this.store.room;
  protected readonly isLast = computed(() => {
    const room = this.room();
    return !!room && room.qIndex + 1 >= room.totalQuestions;
  });
  protected readonly podium = computed(() => this.room()?.board?.top.slice(0, 3) ?? []);

  ngOnInit(): void {
    this.store.open(this.roomCode());
  }

  protected async act(event: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    await this.store.act(event);
    this.busy.set(false);
  }

  protected async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(`${location.origin}/join/${this.roomCode()}`);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2_000);
    } catch {
      this.store.notice.set('The browser blocked copying. Share the code instead.');
    }
  }
}
