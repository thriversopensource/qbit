import { afterNextRender, Component, DestroyRef, ElementRef, inject, viewChild } from '@angular/core';

interface Cell {
  x: number;
  y: number;
  /** Light the cell keeps at rest, so the field is never flat. */
  rest: number;
  light: number;
}

interface Pulse {
  x: number;
  y: number;
  start: number;
}

const PULSE_MS = 1400;
const SWEEP_MS = 2600;
const SWEEP_EVERY_MS = 9000;
/** Horizontal run per unit of height of the emerald slash in the Qbit mark. */
const SLASH = 0.7;
const CORNERS = Array.from({ length: 6 }, (_, i) => (Math.PI / 3) * i - Math.PI / 2);

/**
 * Decorative field of the hexagons in the Qbit mark. Facets turn towards the pointer, and emerald
 * pulses cross it when the page calls `pulse`. Frames are drawn only while something is changing.
 */
@Component({
  selector: 'app-hex-field',
  templateUrl: './hex-field.component.html',
  styleUrl: './hex-field.component.scss',
})
export class HexFieldComponent {
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');

  private ctx: CanvasRenderingContext2D | null = null;
  private cells: Cell[] = [];
  /** The outlines never change, so they are drawn once per size and copied into each frame. */
  private readonly grid = document.createElement('canvas');
  private radius = 0;
  private width = 0;
  private height = 0;
  private colors = { line: '', facet: '', accent: '' };
  private pointer: { x: number; y: number } | null = null;
  private pulses: Pulse[] = [];
  private sweepStart: number | null = null;
  private frame = 0;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const canvas = this.canvas().nativeElement;
      this.ctx = canvas.getContext('2d');
      const css = getComputedStyle(canvas);
      this.colors = {
        line: css.getPropertyValue('--qbit-border').trim(),
        facet: css.getPropertyValue('--qbit-text-secondary').trim(),
        accent: css.getPropertyValue('--qbit-accent').trim(),
      };

      const events = new AbortController();
      const options = { passive: true, signal: events.signal };
      window.addEventListener('pointermove', (e) => this.aim(e.clientX, e.clientY), options);
      window.addEventListener('pointerdown', (e) => this.pulse(e.clientX, e.clientY), options);
      document.documentElement.addEventListener('pointerleave', () => this.release(), options);

      const resize = new ResizeObserver(() => this.build());
      resize.observe(canvas);
      const firstSweep = setTimeout(() => this.sweep(), 500);
      const sweeps = setInterval(() => this.sweep(), SWEEP_EVERY_MS);

      destroyRef.onDestroy(() => {
        events.abort();
        resize.disconnect();
        clearTimeout(firstSweep);
        clearInterval(sweeps);
        cancelAnimationFrame(this.frame);
      });
    });
  }

  /** Sends an emerald ring outwards from a point given in viewport coordinates. */
  pulse(clientX: number, clientY: number): void {
    if (this.still.matches || !this.ctx) return;
    const box = this.canvas().nativeElement.getBoundingClientRect();
    this.pulses = [...this.pulses.slice(-2), { x: clientX - box.left, y: clientY - box.top, start: performance.now() }];
    this.wake();
  }

  private aim(clientX: number, clientY: number): void {
    if (this.still.matches) return;
    const box = this.canvas().nativeElement.getBoundingClientRect();
    this.pointer = { x: clientX - box.left, y: clientY - box.top };
    this.wake();
  }

  private release(): void {
    this.pointer = null;
    this.wake();
  }

  private sweep(): void {
    if (this.still.matches || document.hidden) return;
    this.sweepStart = performance.now();
    this.wake();
  }

  private build(): void {
    const canvas = this.canvas().nativeElement;
    const scale = Math.min(devicePixelRatio || 1, 2);
    this.width = canvas.clientWidth;
    this.height = canvas.clientHeight;
    canvas.width = Math.round(this.width * scale);
    canvas.height = Math.round(this.height * scale);
    this.ctx?.setTransform(scale, 0, 0, scale, 0, 0);

    this.radius = parseFloat(getComputedStyle(document.documentElement).fontSize) * 2.6;
    const step = Math.sqrt(3) * this.radius;
    this.cells = [];
    const outline = new Path2D();
    for (let row = 0; row * 1.5 * this.radius < this.height + this.radius; row++) {
      for (let col = 0; col * step < this.width + step; col++) {
        const noise = Math.abs(Math.sin(row * 127.1 + col * 311.7) * 43758.5453) % 1;
        const rest = noise > 0.8 ? (noise - 0.8) * 2.2 : 0;
        const cell = { x: col * step + (row % 2 ? step / 2 : 0), y: row * 1.5 * this.radius, rest, light: rest };
        this.cells.push(cell);
        CORNERS.forEach((angle, i) => {
          const x = cell.x + Math.cos(angle) * this.radius;
          const y = cell.y + Math.sin(angle) * this.radius;
          if (i === 0) outline.moveTo(x, y);
          else outline.lineTo(x, y);
        });
        outline.closePath();
      }
    }
    this.grid.width = canvas.width;
    this.grid.height = canvas.height;
    const lines = this.grid.getContext('2d');
    if (lines) {
      lines.setTransform(scale, 0, 0, scale, 0, 0);
      lines.globalAlpha = 0.65;
      lines.strokeStyle = this.colors.line;
      lines.stroke(outline);
    }
    // Resizing clears a canvas, so draw at once instead of flashing an empty frame.
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.draw(performance.now());
  }

  private wake(): void {
    if (!this.frame) this.frame = requestAnimationFrame((now) => this.draw(now));
  }

  private draw(now: number): void {
    this.frame = 0;
    const ctx = this.ctx;
    if (!ctx) return;

    this.pulses = this.pulses.filter((p) => now - p.start < PULSE_MS);
    if (this.sweepStart !== null && now - this.sweepStart > SWEEP_MS) this.sweepStart = null;
    let moving = this.pulses.length > 0 || this.sweepStart !== null;

    ctx.clearRect(0, 0, this.width, this.height);
    ctx.globalAlpha = 1;
    if (this.grid.width && this.grid.height) ctx.drawImage(this.grid, 0, 0, this.width, this.height);

    const reach = this.radius * 5.5;
    for (const cell of this.cells) {
      const dx = this.pointer ? this.pointer.x - cell.x : -1;
      const dy = this.pointer ? this.pointer.y - cell.y : -1;
      const near = this.pointer ? Math.max(0, 1 - Math.hypot(dx, dy) / reach) : 0;
      const target = Math.max(cell.rest, near);
      const change = target - cell.light;
      cell.light += change * 0.14;
      if (Math.abs(change) > 0.004) moving = true;

      const lightAngle = Math.atan2(dy, dx);
      if (cell.light > 0.01) this.facets(ctx, cell, this.colors.facet, cell.light * 0.24, lightAngle);
      const accent = this.accentAt(cell, now);
      if (accent > 0.02) this.facets(ctx, cell, this.colors.accent, accent * 0.45, lightAngle);
    }
    ctx.globalAlpha = 1;
    if (moving) this.wake();
  }

  private accentAt(cell: Cell, now: number): number {
    let accent = 0;
    for (const p of this.pulses) {
      const age = (now - p.start) / PULSE_MS;
      const front = (1 - (1 - age) ** 2) * this.radius * 10;
      const offset = (Math.hypot(cell.x - p.x, cell.y - p.y) - front) / (this.radius * 0.9);
      accent = Math.max(accent, Math.exp(-offset * offset) * (1 - age));
    }
    if (this.sweepStart !== null) {
      const lean = this.height * SLASH;
      const margin = this.radius * 4;
      const front = -lean - margin + ((now - this.sweepStart) / SWEEP_MS) * (this.width + lean + margin * 2);
      const offset = (cell.x - cell.y * SLASH - front) / (this.radius * 1.4);
      accent = Math.max(accent, Math.exp(-offset * offset) * 0.45);
    }
    return accent;
  }

  /** Six triangles, each brighter the more it faces the light, like the facets of the mark. */
  private facets(ctx: CanvasRenderingContext2D, cell: Cell, color: string, strength: number, lightAngle: number): void {
    const size = this.radius - 1;
    ctx.fillStyle = color;
    for (let i = 0; i < 6; i++) {
      const from = CORNERS[i]!;
      const to = from + Math.PI / 3;
      ctx.globalAlpha = strength * (0.55 + 0.45 * Math.cos(from + Math.PI / 6 - lightAngle));
      ctx.beginPath();
      ctx.moveTo(cell.x, cell.y);
      ctx.lineTo(cell.x + Math.cos(from) * size, cell.y + Math.sin(from) * size);
      ctx.lineTo(cell.x + Math.cos(to) * size, cell.y + Math.sin(to) * size);
      ctx.fill();
    }
  }
}
