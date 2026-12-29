import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { OptionId, Phase, RoomSnapshot } from './models';
import { Ack, ServerEvent, SocketService } from './socket.service';

const PHASE_ORDER: Record<Phase, number> = { LOBBY: 0, ACTIVE: 1, LOCKED: 2, LEADERBOARD: 3, FINISHED: 4 };
/** Spreads out the re-sync after a lock, so a full room does not hit the server in one instant. */
const RESYNC_JITTER_MS = 250;

export type AnswerStatus = 'idle' | 'sending' | 'confirmed' | 'late';

/** One room as this client sees it. Provided by the component that shows the room. */
@Injectable()
export class RoomStore {
  private readonly socket = inject(SocketService);
  private readonly state = signal<RoomSnapshot | null>(null);

  readonly room = this.state.asReadonly();
  readonly phase = computed(() => this.state()?.phase ?? null);
  /** End of the round on this device's monotonic clock, derived from the server's remainingMs. */
  readonly deadline = signal(0);
  readonly answerStatus = signal<AnswerStatus>('idle');
  readonly notice = signal('');
  readonly failure = signal<{ code: string; message: string } | null>(null);
  readonly status = this.socket.status;
  readonly instanceId = this.socket.instanceId;

  constructor() {
    this.socket.snapshots$.pipe(takeUntilDestroyed()).subscribe((snapshot) => this.applySnapshot(snapshot));
    this.socket.events$.pipe(takeUntilDestroyed()).subscribe((event) => this.applyEvent(event));
    this.socket.failures$.pipe(takeUntilDestroyed()).subscribe((failure) => this.failure.set(failure));
    inject(DestroyRef).onDestroy(() => this.socket.close());
  }

  open(roomCode: string): void {
    this.state.set(null);
    this.failure.set(null);
    this.socket.open(roomCode);
  }

  /** Runs a host action and shows why it was refused, if it was. */
  async act(event: string): Promise<Ack> {
    this.notice.set('');
    const ack = await this.socket.send(event);
    if (!ack.ok) this.notice.set(ack.error.message);
    return ack;
  }

  /** Locks the choice on screen at once, then confirms it with the server or takes it back. */
  async submit(optionId: OptionId): Promise<void> {
    const room = this.state();
    if (room?.phase !== 'ACTIVE' || !room.me || room.me.answer || this.answerStatus() === 'late') return;
    const { qIndex } = room;
    this.notice.set('');
    this.setAnswer(optionId);
    this.answerStatus.set('sending');

    const ack = await this.socket.send<{ accepted: boolean; status: string }>('player:submit_answer', {
      qIndex,
      optionId,
    });
    if (this.state()?.qIndex !== qIndex) return;

    if (ack.ok && ack.accepted) {
      this.answerStatus.set('confirmed');
    } else if (ack.ok && ack.status === 'ROUND_CLOSED') {
      this.setAnswer(null);
      this.answerStatus.set('late');
    } else {
      // Unknown outcome or an earlier answer: the server's record decides.
      if (!ack.ok) this.notice.set(ack.error.message);
      this.setAnswer(null);
      this.answerStatus.set('idle');
      void this.socket.sync();
    }
  }

  private setAnswer(optionId: OptionId | null): void {
    this.patch((room) => ({
      me: room.me && { ...room.me, answer: optionId && { optionId, earned: null } },
    }));
  }

  private patch(change: (room: RoomSnapshot) => Partial<RoomSnapshot>): void {
    this.state.update((room) => room && { ...room, ...change(room) });
  }

  private applySnapshot(next: RoomSnapshot): void {
    const current = this.state();
    // A broadcast can overtake the reply to a sync; never step back to an older phase.
    if (
      current &&
      (next.qIndex < current.qIndex ||
        (next.qIndex === current.qIndex && PHASE_ORDER[next.phase] < PHASE_ORDER[current.phase]))
    ) {
      return;
    }
    this.state.set(next);
    this.deadline.set(performance.now() + next.remainingMs);
    if (next.me?.answer) this.answerStatus.set('confirmed');
    else if (this.answerStatus() !== 'late' || next.qIndex !== current?.qIndex) this.answerStatus.set('idle');
  }

  private applyEvent({ name, payload }: ServerEvent): void {
    const room = this.state();
    if (!room) return; // The first snapshot will include it.
    switch (name) {
      case 'question:started':
        this.deadline.set(performance.now() + payload.remainingMs);
        this.answerStatus.set('idle');
        this.notice.set('');
        this.patch((r) => ({
          ...payload,
          phase: 'ACTIVE',
          lock: null,
          board: null,
          me: r.me && { ...r.me, answer: null },
          host: r.host && {
            ...r.host,
            progress: { totalAnswered: 0, connectedPlayers: r.onlinePlayers },
          },
        }));
        break;
      case 'question:locked':
        if (room.phase !== 'ACTIVE' || room.qIndex !== payload.qIndex) break;
        this.patch(() => ({ phase: 'LOCKED', lock: payload }));
        // Points and rank are only released once the round is locked.
        if (room.me) setTimeout(() => void this.socket.sync(), Math.random() * RESYNC_JITTER_MS);
        break;
      case 'room:leaderboard':
        this.patch(() => ({ phase: 'LEADERBOARD', board: payload }));
        break;
      case 'room:finished':
        this.patch(() => ({ phase: 'FINISHED', board: payload }));
        break;
      case 'room:presence':
        this.patch(() => payload);
        break;
      case 'room:roster':
        this.patch((r) => ({ host: r.host && { ...r.host, roster: payload.players } }));
        break;
      case 'question:progress':
        if (payload.qIndex !== room.qIndex) break;
        this.patch((r) => ({ host: r.host && { ...r.host, progress: payload } }));
        break;
    }
  }
}
