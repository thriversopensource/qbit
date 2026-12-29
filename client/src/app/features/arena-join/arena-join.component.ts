import { Component, ElementRef, inject, input, OnInit, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { apiErrorMessage } from '../../core/api-error';
import { AuthService } from '../../core/auth.service';
import { HexFieldComponent } from '../../shared/hex-field/hex-field.component';

@Component({
  selector: 'app-arena-join',
  imports: [HexFieldComponent, ReactiveFormsModule, RouterLink],
  templateUrl: './arena-join.component.html',
  styleUrl: './arena-join.component.scss',
})
export class ArenaJoinComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** Route parameter of an invite link. */
  readonly roomCode = input<string>();

  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    code: ['', [Validators.required, Validators.pattern(/^[A-HJ-NP-Za-hj-np-z2-9]{6}$/)]],
    displayName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(24)]],
  });

  protected readonly slots = [0, 1, 2, 3, 4, 5];
  protected readonly code = toSignal(this.form.controls.code.valueChanges, { initialValue: '' });
  private readonly field = viewChild.required(HexFieldComponent);
  private readonly codeCells = viewChild.required<ElementRef<HTMLElement>>('codeCells');
  private codeLength = 0;

  ngOnInit(): void {
    const user = this.auth.user();
    this.form.patchValue({
      code: (this.roomCode() ?? '').toUpperCase(),
      displayName: user?.role === 'player' ? user.displayName : '',
    });
    this.codeLength = this.code().length;
  }

  /** Each new character sends a pulse out from the cell it landed in. */
  protected onCodeInput(): void {
    const length = this.code().length;
    if (length > this.codeLength) {
      const cell = this.codeCells().nativeElement.children[length - 1]!.getBoundingClientRect();
      this.field().pulse(cell.left + cell.width / 2, cell.top + cell.height / 2);
    }
    this.codeLength = length;
  }

  protected async join(): Promise<void> {
    if (this.form.invalid || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const { code, displayName } = this.form.getRawValue();
      const user = this.auth.user();
      // Keep the same guest when they rejoin under the same name, so their score is kept too.
      if (user?.role !== 'player' || user.displayName !== displayName.trim()) await this.auth.guest(displayName);
      await this.router.navigate(['/play', code.toUpperCase()]);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
