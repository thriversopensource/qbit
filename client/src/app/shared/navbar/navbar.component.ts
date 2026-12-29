import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-navbar',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './navbar.component.html',
  styleUrl: './navbar.component.scss',
  host: {
    '(document:click)': 'closeFromOutside($event)',
    '(document:keydown.escape)': 'closeWithKey()',
    '(focusout)': 'closeWhenFocusLeaves($event)',
  },
})
export class NavbarComponent {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toggle = viewChild<ElementRef<HTMLButtonElement>>('toggle');

  protected readonly open = signal(false);

  protected closeFromOutside(event: Event): void {
    if (this.open() && !this.inProfile(event.target)) this.open.set(false);
  }

  protected closeWithKey(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.toggle()?.nativeElement.focus();
  }

  /** Tabbing past the last item closes the menu. A tap on plain text moves focus nowhere. */
  protected closeWhenFocusLeaves(event: FocusEvent): void {
    if (event.relatedTarget && !this.inProfile(event.relatedTarget)) this.open.set(false);
  }

  protected logout(): void {
    this.open.set(false);
    this.auth.logout();
    void this.router.navigate(['/']);
  }

  private inProfile(target: EventTarget | null): boolean {
    return this.toggle()?.nativeElement.parentElement?.contains(target as Node | null) ?? false;
  }
}
