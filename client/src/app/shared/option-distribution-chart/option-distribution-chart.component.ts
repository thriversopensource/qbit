import { Component, computed, input } from '@angular/core';
import { OPTION_IDS, OptionCounts, OptionId, QuizOption } from '../../core/models';

@Component({
  selector: 'app-option-distribution-chart',
  templateUrl: './option-distribution-chart.component.html',
  styleUrl: './option-distribution-chart.component.scss',
})
export class OptionDistributionChartComponent {
  readonly counts = input.required<OptionCounts>();
  readonly correctOptionId = input.required<OptionId>();
  readonly options = input<QuizOption[]>([]);
  readonly chosen = input<OptionId | null>(null);

  protected readonly bars = computed(() => {
    const counts = this.counts();
    const total = OPTION_IDS.reduce((sum, id) => sum + counts[id], 0);
    return OPTION_IDS.map((id) => {
      const percent = total === 0 ? 0 : (counts[id] / total) * 100;
      return {
        id,
        text: this.options().find((option) => option.id === id)?.text ?? '',
        count: counts[id],
        width: percent,
        percent: Math.round(percent),
        correct: id === this.correctOptionId(),
        chosen: id === this.chosen(),
      };
    });
  });
}
