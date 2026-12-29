import { Component, computed, effect, input, signal } from '@angular/core';

const WARNING_MS = 5_000;

@Component({
  selector: 'app-countdown-bar',
  templateUrl: './countdown-bar.component.html',
  styleUrl: './countdown-bar.component.scss',
})
export class CountdownBarComponent {
  /** On the performance.now() clock, so a wrong system clock cannot affect it. */
  readonly deadline = input.required<number>();
  readonly durationMs = input.required<number>();

  private readonly now = signal(performance.now());

  protected readonly remainingMs = computed(() => Math.max(0, this.deadline() - this.now()));
  protected readonly seconds = computed(() => (Math.ceil(this.remainingMs() / 100) / 10).toFixed(1));
  protected readonly fraction = computed(() => Math.min(1, this.remainingMs() / Math.max(1, this.durationMs())));
  protected readonly level = computed(() => {
    const remaining = this.remainingMs();
    if (remaining === 0) return 'over';
    return remaining < WARNING_MS ? 'warning' : 'running';
  });

  constructor() {
    effect((onCleanup) => {
      const deadline = this.deadline();
      let frame = 0;
      const tick = () => {
        const now = performance.now();
        this.now.set(now);
        if (now < deadline) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      onCleanup(() => cancelAnimationFrame(frame));
    });
  }
}
