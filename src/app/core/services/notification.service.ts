import { Injectable, signal } from '@angular/core';

export interface AppNotification {
    id: string;
    message: string;
    type: 'success' | 'info' | 'warning' | 'error';
    timestamp: number;
}

@Injectable({ providedIn: 'root' })
export class NotificationService {
    private readonly _notifications = signal<AppNotification[]>([]);
    readonly notifications = this._notifications.asReadonly();

    show(message: string, type: AppNotification['type'] = 'info'): void {
        const n: AppNotification = { id: crypto.randomUUID(), message, type, timestamp: Date.now() };
        this._notifications.update(list => [n, ...list].slice(0, 20));
        setTimeout(() => this.dismiss(n.id), 4000);
    }

    dismiss(id: string): void {
        this._notifications.update(list => list.filter(n => n.id !== id));
    }

    success(message: string): void { this.show(message, 'success'); }
    error(message: string): void { this.show(message, 'error'); }
    warning(message: string): void { this.show(message, 'warning'); }
}
