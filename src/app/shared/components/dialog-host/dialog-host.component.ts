import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DialogService } from '../../../core/services/dialog.service';

@Component({
    selector: 'app-dialog-host',
    standalone: true,
    imports: [CommonModule],
    template: `
    <!-- Toast notifications -->
    <div class="toast-container">
      @for (t of dialog.toasts(); track t.id) {
        <div class="toast" [class]="'toast-' + t.type" (click)="dialog.removeToast(t.id)">
          <span class="toast-icon material-symbols-outlined">
            {{ t.type === 'success' ? 'check_circle' : t.type === 'error' ? 'error' : t.type === 'warning' ? 'warning' : 'info' }}
          </span>
          <span class="toast-message">{{ t.message }}</span>
          <button class="toast-close" (click)="dialog.removeToast(t.id)">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>
      }
    </div>

    <!-- Confirm modal -->
    @if (dialog.confirmDialog(); as d) {
      <div class="confirm-backdrop" (click)="dialog.resolveConfirm(false)"></div>
      <div class="confirm-modal">
        <div class="confirm-icon" [class.danger]="d.danger">
          <span class="material-symbols-outlined">{{ d.danger ? 'delete_forever' : 'help' }}</span>
        </div>
        <p class="confirm-message">{{ d.message }}</p>
        <div class="confirm-actions">
          <button class="btn btn-ghost btn-sm" (click)="dialog.resolveConfirm(false)">
            {{ d.cancelLabel ?? 'Cancel' }}
          </button>
          <button class="btn btn-sm" [class]="d.danger ? 'btn-danger' : 'btn-primary'"
            (click)="dialog.resolveConfirm(true)">
            {{ d.confirmLabel ?? 'Confirm' }}
          </button>
        </div>
      </div>
    }
  `,
    styleUrl: './dialog-host.component.scss'
})
export class DialogHostComponent {
    readonly dialog = inject(DialogService);
}
