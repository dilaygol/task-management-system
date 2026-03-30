import { Injectable, inject } from '@angular/core';
import { StorageService } from './storage.service';

export interface WorkspaceActivity {
    id: string;
    workspaceId: string;
    type: 'status_update' | 'task_complete' | 'comment' | 'warning';
    user: string;
    target: string;
    message?: string;
    timestamp: number;
}

@Injectable({ providedIn: 'root' })
export class ActivityService {
    private readonly storage = inject(StorageService);
    private readonly KEY = 'workspace_activities';

    getActivities(workspaceId: string): WorkspaceActivity[] {
        const all = this.storage.get<WorkspaceActivity[]>(this.KEY) ?? [];
        const wsActivities = all.filter(a => a.workspaceId === workspaceId);
        if (wsActivities.length === 0) {
            this.seedActivities(workspaceId);
            return (this.storage.get<WorkspaceActivity[]>(this.KEY) ?? [])
                .filter(a => a.workspaceId === workspaceId);
        }
        return wsActivities.sort((a, b) => b.timestamp - a.timestamp);
    }

    addActivity(workspaceId: string, type: WorkspaceActivity['type'], user: string, target: string, message?: string): void {
        const activity: WorkspaceActivity = {
            id: crypto.randomUUID(),
            workspaceId,
            type,
            user,
            target,
            message,
            timestamp: Date.now()
        };
        const all = this.storage.get<WorkspaceActivity[]>(this.KEY) ?? [];
        all.unshift(activity);
        this.storage.set(this.KEY, all.slice(0, 100));
    }

    private seedActivities(workspaceId: string): void {
        const now = Date.now();
        const seed: WorkspaceActivity[] = [
            {
                id: crypto.randomUUID(), workspaceId, type: 'status_update',
                user: 'Sarah Jenkins', target: 'API Integration',
                timestamp: now - 10 * 60 * 1000
            },
            {
                id: crypto.randomUUID(), workspaceId, type: 'task_complete',
                user: 'Mike Ross', target: 'Homepage Hero',
                timestamp: now - 45 * 60 * 1000
            },
            {
                id: crypto.randomUUID(), workspaceId, type: 'comment',
                user: 'Jessica Lee', target: 'Mobile Nav',
                message: '"Should we consider the tablet breakpoint here?"',
                timestamp: now - 2 * 60 * 60 * 1000
            },
            {
                id: crypto.randomUUID(), workspaceId, type: 'warning',
                user: 'System', target: 'Database Migration',
                timestamp: now - 5 * 60 * 60 * 1000
            }
        ];
        const all = this.storage.get<WorkspaceActivity[]>(this.KEY) ?? [];
        all.push(...seed);
        this.storage.set(this.KEY, all);
    }

    getTimeAgo(timestamp: number): string {
        const diff = Date.now() - timestamp;
        const minutes = Math.floor(diff / 60000);
        if (minutes < 1) return 'Just now';
        if (minutes < 60) return `${minutes} minutes ago`;
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return `${hours} hours ago`;
        const days = Math.floor(hours / 24);
        return `${days} days ago`;
    }
}
