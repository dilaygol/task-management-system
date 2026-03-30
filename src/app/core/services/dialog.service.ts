import { Injectable, signal } from '@angular/core';

export interface Toast {
    id: string;
    type: 'success' | 'error' | 'warning' | 'info';
    message: string;
}

export interface ConfirmDialog {
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    danger?: boolean;
    onConfirm: () => void;
    onCancel?: () => void;
}

@Injectable({ providedIn: 'root' })
export class DialogService {
    toasts = signal<Toast[]>([]);
    confirmDialog = signal<ConfirmDialog | null>(null);

    toast(message: string, type: Toast['type'] = 'info', duration = 3500) {
        const id = crypto.randomUUID();
        this.toasts.update(t => [...t, { id, type, message }]);
        setTimeout(() => this.removeToast(id), duration);
    }

    success(message: string) { this.toast(message, 'success'); }
    error(message: string) { this.toast(message, 'error', 5000); }
    warning(message: string) { this.toast(message, 'warning'); }
    info(message: string) { this.toast(message, 'info'); }

    removeToast(id: string) {
        this.toasts.update(t => t.filter(x => x.id !== id));
    }

    confirm(dialog: ConfirmDialog) {
        this.confirmDialog.set(dialog);
    }

    resolveConfirm(confirmed: boolean) {
        const d = this.confirmDialog();
        if (!d) return;
        this.confirmDialog.set(null);
        if (confirmed) d.onConfirm();
        else d.onCancel?.();
    }
}
