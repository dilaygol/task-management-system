import { Injectable, signal, inject, NgZone } from '@angular/core';
import { AuthService } from './auth.service';
import { DialogService } from './dialog.service';
import type { User } from '../../shared/models/user.model';

export type RealTimeMessageType = 'DATA_UPDATED' | 'CURSOR_MOVED' | 'ACTIVITY';

export interface RealTimeMessage {
    type: RealTimeMessageType;
    userId: string;
    userName: string;
    avatarColor: string;
    payload: any;
}

export interface RemoteCursor {
    userId: string;
    userName: string;
    avatarColor: string;
    x: number;
    y: number;
    lastActive: number;
}

@Injectable({ providedIn: 'root' })
export class RealTimeService {
    private readonly auth = inject(AuthService);
    private readonly dialog = inject(DialogService);
    private readonly ngZone = inject(NgZone);
    private readonly channel = new BroadcastChannel('kanban_collaboration');

    // Signals for UI consumption
    readonly remoteCursors = signal<Map<string, RemoteCursor>>(new Map());
    readonly activeEditors = signal<Map<string, { userId: string; userName: string; taskId: string }>>(new Map());
    readonly remoteDataUpdates = signal<number>(0);

    constructor() {
        this.channel.onmessage = (event) => {
            this.ngZone.run(() => this.handleMessage(event.data));
        };
        
        // Cleanup old cursors periodically
        setInterval(() => {
            this.ngZone.run(() => {
                const now = Date.now();
                this.remoteCursors.update(current => {
                    const next = new Map(current);
                    let changed = false;
                    for (const [id, cursor] of next.entries()) {
                        if (now - cursor.lastActive > 3000) {
                            next.delete(id);
                            changed = true;
                        }
                    }
                    return changed ? next : current;
                });
            });
        }, 1000);
    }

    private handleMessage(msg: RealTimeMessage) {
        // BroadcastChannel does not send to sender, so we don't need to check userId for self-prevention.
        // Removing the userId check allows multiple tabs of the same user to sync correctly.

        switch (msg.type) {
            case 'CURSOR_MOVED':
                this.remoteCursors.update(current => {
                    const next = new Map(current);
                    next.set(msg.userId, {
                        userId: msg.userId,
                        userName: msg.userName,
                        avatarColor: msg.avatarColor,
                        x: msg.payload.x,
                        y: msg.payload.y,
                        lastActive: Date.now()
                    });
                    return next;
                });
                break;

            case 'DATA_UPDATED':
                this.remoteDataUpdates.update(v => v + 1);
                break;

            case 'ACTIVITY':
                if (msg.payload.action === 'editing') {
                    this.activeEditors.update(current => {
                        const next = new Map(current);
                        next.set(msg.userId, {
                            userId: msg.userId,
                            userName: msg.userName,
                            taskId: msg.payload.taskId
                        });
                        return next;
                    });
                    // Clear editor after some time
                    setTimeout(() => {
                        this.activeEditors.update(current => {
                            const next = new Map(current);
                            if (next.get(msg.userId)?.taskId === msg.payload.taskId) {
                                next.delete(msg.userId);
                                return next;
                            }
                            return current;
                        });
                    }, 5000);
                }
                break;
        }
    }

    broadcastCursor(x: number, y: number) {
        const user = this.auth.getCurrentUser();
        if (!user) return;
        this.channel.postMessage({
            type: 'CURSOR_MOVED',
            userId: user.id,
            userName: user.name,
            avatarColor: user.avatarColor,
            payload: { x, y }
        });
    }

    broadcastDataChange(projectId: string) {
        const user = this.auth.getCurrentUser();
        if (!user) return;
        
        // Small delay to ensure localStorage is committed and visible to other tabs before they receive the ping
        setTimeout(() => {
            this.channel.postMessage({
                type: 'DATA_UPDATED',
                userId: user.id,
                userName: user.name,
                avatarColor: user.avatarColor,
                payload: { projectId }
            });
        }, 50);
    }


    broadcastActivity(taskId: string, action: 'editing' | 'viewing') {
        const user = this.auth.getCurrentUser();
        if (!user) return;
        this.channel.postMessage({
            type: 'ACTIVITY',
            userId: user.id,
            userName: user.name,
            avatarColor: user.avatarColor,
            payload: { taskId, action }
        });
    }
}
