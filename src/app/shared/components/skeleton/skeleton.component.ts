import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
    selector: 'app-skeleton',
    standalone: true,
    imports: [CommonModule],
    template: `
    <div class="skeleton-container">
      @for (item of items; track item) {
        <div class="skeleton-card">
          <div class="skeleton-line wide"></div>
          <div class="skeleton-line medium"></div>
          <div class="skeleton-line narrow"></div>
          <div class="skeleton-row">
            <div class="skeleton-circle"></div>
            <div class="skeleton-circle"></div>
            <div class="skeleton-line short"></div>
          </div>
        </div>
      }
    </div>
  `,
    styles: [`
    .skeleton-container { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; }
    .skeleton-card { background: var(--bg-card); border: 1px solid var(--border-color-light); border-radius: var(--radius-lg); padding: 20px; }
    .skeleton-line { height: 12px; border-radius: 6px; background: linear-gradient(90deg, var(--bg-hover) 25%, var(--border-color-light) 50%, var(--bg-hover) 75%); background-size: 200% 100%; animation: shimmer 1.5s infinite; margin-bottom: 10px; }
    .skeleton-line.wide { width: 80%; }
    .skeleton-line.medium { width: 60%; }
    .skeleton-line.narrow { width: 40%; }
    .skeleton-line.short { width: 50px; height: 10px; }
    .skeleton-row { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
    .skeleton-circle { width: 24px; height: 24px; border-radius: 50%; background: linear-gradient(90deg, var(--bg-hover) 25%, var(--border-color-light) 50%, var(--bg-hover) 75%); background-size: 200% 100%; animation: shimmer 1.5s infinite; }
    @keyframes shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
  `]
})
export class SkeletonComponent {
    @Input() count = 4;
    get items(): number[] { return Array.from({ length: this.count }, (_, i) => i); }
}
