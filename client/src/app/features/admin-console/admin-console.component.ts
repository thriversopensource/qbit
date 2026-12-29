import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AdminApiService } from '../../core/admin-api.service';
import { apiErrorMessage } from '../../core/api-error';
import { Category } from '../../core/models';

@Component({
  selector: 'app-admin-console',
  imports: [ReactiveFormsModule],
  templateUrl: './admin-console.component.html',
  styleUrl: './admin-console.component.scss',
})
export class AdminConsoleComponent {
  private readonly api = inject(AdminApiService);

  protected readonly categories = signal<Category[] | null>(null);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  /** The category whose remove button was pressed once and is waiting for confirmation. */
  protected readonly confirming = signal<string | null>(null);
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.pattern(/\S.*\S/), Validators.maxLength(40)]],
  });

  constructor() {
    void this.run(async () => this.categories.set(await firstValueFrom(this.api.categories())));
  }

  protected add(): Promise<void> {
    if (this.form.invalid) return Promise.resolve();
    return this.run(async () => {
      const added = await firstValueFrom(this.api.addCategory(this.form.getRawValue().name));
      this.categories.update((list) =>
        [...(list ?? []), added].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())),
      );
      this.form.reset();
    });
  }

  protected remove(id: string): Promise<void> {
    if (this.confirming() !== id) {
      this.confirming.set(id);
      return Promise.resolve();
    }
    return this.run(async () => {
      await firstValueFrom(this.api.removeCategory(id));
      this.categories.update((list) => list?.filter((category) => category.id !== id) ?? null);
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.confirming.set(null);
    try {
      await action();
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
