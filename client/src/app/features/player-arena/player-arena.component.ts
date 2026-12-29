import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, input, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RoomStore } from '../../core/room.store';
import { CodeSnippetBlockComponent } from '../../shared/code-snippet-block/code-snippet-block.component';
import { CountdownBarComponent } from '../../shared/countdown-bar/countdown-bar.component';
import { HexFieldComponent } from '../../shared/hex-field/hex-field.component';
import { LeaderboardTableComponent } from '../../shared/leaderboard-table/leaderboard-table.component';
import { OptionDistributionChartComponent } from '../../shared/option-distribution-chart/option-distribution-chart.component';

@Component({
  selector: 'app-player-arena',
  imports: [
    CodeSnippetBlockComponent,
    CountdownBarComponent,
    DecimalPipe,
    HexFieldComponent,
    LeaderboardTableComponent,
    OptionDistributionChartComponent,
    RouterLink,
  ],
  providers: [RoomStore],
  templateUrl: './player-arena.component.html',
  styleUrl: './player-arena.component.scss',
})
export class PlayerArenaComponent implements OnInit {
  protected readonly store = inject(RoomStore);

  readonly roomCode = input.required<string>();

  protected readonly room = this.store.room;

  protected readonly answerHint = computed(() => {
    const status = this.store.answerStatus();
    if (status === 'sending') return 'Locking in';
    if (status === 'confirmed') return 'Locked in. Waiting for the round to end.';
    if (status === 'late') return 'Time was up before that answer arrived.';
    return this.store.status() === 'online' ? 'Pick one. You cannot change it.' : 'Reconnecting';
  });

  protected readonly outcome = computed(() => {
    const room = this.room();
    if (!room?.lock) return null;
    const answer = room.me?.answer;
    if (!answer) return { kind: 'missed', title: 'No answer', points: null };
    return answer.optionId === room.lock.correctOptionId
      ? { kind: 'right', title: 'Correct', points: answer.earned }
      : { kind: 'wrong', title: 'Not this time', points: null };
  });

  ngOnInit(): void {
    this.store.open(this.roomCode());
  }
}
