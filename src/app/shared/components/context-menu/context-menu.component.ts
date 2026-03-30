import { Component, signal, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface ContextMenuItem {
    label: string;
    icon: string;
    action: string;
    danger?: boolean;
}

@Component({
    selector: 'app-context-menu',
    standalone: true,
    imports: [CommonModule],
    template: `
    @if (isOpen()) {
      <div class="ctx-backdrop" (click)="close()"></div>
      <div class="ctx-menu" [style.left.px]="x()" [style.top.px]="y()">
        @for (item of items(); track item.action) {
          <button class="ctx-item" [class.danger]="item.danger" (click)="onSelect(item)">
            <span class="material-symbols-outlined">{{ item.icon }}</span>
            {{ item.label }}
          </button>
        }
      </div>
    }
  `,
    styles: [`
    .ctx-backdrop { position: fixed; inset: 0; z-index: 400; }
    .ctx-menu {
      position: fixed; z-index: 401; min-width: 180px; padding: 4px;
      background: var(--bg-card); border: 1px solid var(--border-color);
      border-radius: var(--radius-md); box-shadow: var(--shadow-lg);
      animation: ctxIn 0.1s ease-out;
    }
    @keyframes ctxIn { from { opacity: 0; transform: scale(0.95); } }
    .ctx-item {
      display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 12px;
      border: none; background: none; font-size: 0.8125rem; color: var(--text-primary);
      cursor: pointer; border-radius: var(--radius-sm); text-align: left;
      &:hover { background: var(--bg-hover); }
      &.danger { color: #ef4444; &:hover { background: rgba(239,68,68,0.08); } }
      .material-symbols-outlined { font-size: 16px; }
    }
  `]
})
export class ContextMenuComponent {
    readonly isOpen = signal(false);
    readonly x = signal(0);
    readonly y = signal(0);
    readonly items = signal<ContextMenuItem[]>([]);
    private callback: ((action: string) => void) | null = null;

    open(event: MouseEvent, items: ContextMenuItem[], onSelect: (action: string) => void): void {
        event.preventDefault();
        const maxX = window.innerWidth - 200;
        const maxY = window.innerHeight - (items.length * 36 + 16);
        this.x.set(Math.min(event.clientX, maxX));
        this.y.set(Math.min(event.clientY, maxY));
        this.items.set(items);
        this.callback = onSelect;
        this.isOpen.set(true);
    }

    close(): void { this.isOpen.set(false); this.callback = null; }

    onSelect(item: ContextMenuItem): void {
        this.callback?.(item.action);
        this.close();
    }

    @HostListener('document:keydown.escape')
    onEscape(): void { this.close(); }
}
