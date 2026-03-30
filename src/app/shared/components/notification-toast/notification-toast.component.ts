import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NotificationService } from '../../../core/services/notification.service';

@Component({
    selector: 'app-notification-toast',
    standalone: true,
    imports: [CommonModule],
    template: `
    <div class="toast-container">
      @for (n of notifications(); track n.id) {
        <div class="toast" [class]="'toast-' + n.type" (click)="dismiss(n.id)">
          <span class="material-symbols-outlined toast-icon">
            @switch (n.type) {
              @case ('success') { check_circle }
              @case ('error') { error }
              @case ('warning') { warning }
              @default { info }
            }
          </span>
          <span class="toast-msg">{{ n.message }}</span>
          <button class="toast-close" (click)="dismiss(n.id)">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>
      }
    </div>
  `,
    styles: [`
    .toast-container { position: fixed; top: 16px; right: 16px; z-index: 700; display: flex; flex-direction: column; gap: 8px; max-width: 380px; }
    .toast {
      display: flex; align-items: center; gap: 10px; padding: 12px 16px;
      background: var(--bg-card); border: 1px solid var(--border-color); border-radius: var(--radius-lg);
      box-shadow: 0 8px 24px rgba(0,0,0,0.15); animation: toastIn 0.25s ease-out;
      cursor: pointer; min-width: 280px;
    }
    @keyframes toastIn { from { opacity: 0; transform: translateX(20px); } to { opacity: 1; transform: translateX(0); } }
    .toast-icon { font-size: 20px; }
    .toast-success .toast-icon { color: #10b981; }
    .toast-error .toast-icon { color: #ef4444; }
    .toast-warning .toast-icon { color: #f59e0b; }
    .toast-info .toast-icon { color: #135BEC; }
    .toast-msg { flex: 1; font-size: 0.875rem; font-weight: 500; color: var(--text-primary); }
    .toast-close { border: none; background: none; color: var(--text-tertiary); cursor: pointer; padding: 2px;
      .material-symbols-outlined { font-size: 16px; }
    }
  `]
})
export class NotificationToastComponent {
    private readonly ns = inject(NotificationService);
    protected readonly notifications = this.ns.notifications;
    protected dismiss(id: string): void { this.ns.dismiss(id); }
}
