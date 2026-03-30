import { Injectable, signal, inject, NgZone } from '@angular/core';
import { StorageService } from './storage.service';
import { AuthService } from './auth.service';

export interface ActiveUser {
    userId: string;
    name: string;
    avatarColor: string;
    lastSeen: number;
}

@Injectable({ providedIn: 'root' })
export class RealtimeService {
    private readonly storage = inject(StorageService);
    private readonly auth = inject(AuthService);
    private readonly zone = inject(NgZone);

    private readonly ACTIVE_KEY = 'active_users';
    private heartbeatInterval: any;
    private storageListener: ((e: StorageEvent) => void) | null = null;

    private readonly _activeUsers = signal<ActiveUser[]>([]);
    readonly activeUsers = this._activeUsers.asReadonly();

    private readonly _onDataChange = signal<{ key: string; newValue: any } | null>(null);
    readonly onDataChange = this._onDataChange.asReadonly();

    startListening(): void {
        this.updateHeartbeat();
        this.heartbeatInterval = setInterval(() => this.updateHeartbeat(), 5000);

        this.storageListener = (e: StorageEvent) => {
            this.zone.run(() => {
                if (e.key === this.ACTIVE_KEY) {
                    this.refreshActiveUsers();
                } else if (e.key && e.newValue) {
                    try {
                        this._onDataChange.set({ key: e.key, newValue: JSON.parse(e.newValue) });
                    } catch { /* non-json value */ }
                }
            });
        };
        window.addEventListener('storage', this.storageListener);
        this.refreshActiveUsers();
    }

    stopListening(): void {
        if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
        if (this.storageListener) window.removeEventListener('storage', this.storageListener);
        this.removeCurrentUser();
    }

    private updateHeartbeat(): void {
        const user = this.auth.getCurrentUser();
        if (!user) return;
        const users = this.storage.get<ActiveUser[]>(this.ACTIVE_KEY) ?? [];
        const idx = users.findIndex(u => u.userId === user.id);
        const entry: ActiveUser = { userId: user.id, name: user.name, avatarColor: user.avatarColor, lastSeen: Date.now() };
        if (idx !== -1) users[idx] = entry; else users.push(entry);
        this.storage.set(this.ACTIVE_KEY, users);
        this.refreshActiveUsers();
    }

    private refreshActiveUsers(): void {
        const users = this.storage.get<ActiveUser[]>(this.ACTIVE_KEY) ?? [];
        const threshold = Date.now() - 30000;
        this._activeUsers.set(users.filter(u => u.lastSeen > threshold));
    }

    private removeCurrentUser(): void {
        const user = this.auth.getCurrentUser();
        if (!user) return;
        const users = this.storage.get<ActiveUser[]>(this.ACTIVE_KEY) ?? [];
        this.storage.set(this.ACTIVE_KEY, users.filter(u => u.userId !== user.id));
    }
}
