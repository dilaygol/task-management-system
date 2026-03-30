import { Injectable, inject, signal } from '@angular/core';
import { StorageService } from './storage.service';
import { WorkspaceService } from './workspace.service';
import type { Task } from '../../shared/models/task.model';

export interface Tag {
    id: string;
    name: string;
    color: string;
}

export interface SavedView {
    id: string;
    name: string;
    filters: TaskFilter;
}

export interface TaskFilter {
    assigneeIds?: string[];
    priorities?: string[];
    tags?: string[];
    columnIds?: string[];
    dueBefore?: string;
}

@Injectable({ providedIn: 'root' })
export class FilterService {
    private readonly storage = inject(StorageService);
    private readonly ws = inject(WorkspaceService);

    private getKey(suffix: string): string {
        return `${this.ws.activeWorkspace()?.id ?? 'default'}_${suffix}`;
    }

    // ── Tags ──
    private readonly defaultTags: Tag[] = [
        { id: '1', name: 'Bug', color: '#ef4444' },
        { id: '2', name: 'Feature', color: '#135BEC' },
        { id: '3', name: 'High Priority', color: '#f59e0b' },
        { id: '4', name: 'Low Priority', color: '#10b981' },
        { id: '5', name: 'Design', color: '#8b5cf6' },
        { id: '6', name: 'Backend', color: '#06b6d4' },
    ];

    getTags(): Tag[] {
        return this.storage.get<Tag[]>(this.getKey('tags')) ?? [...this.defaultTags];
    }

    saveTags(tags: Tag[]): void {
        this.storage.set(this.getKey('tags'), tags);
    }

    addTag(name: string, color: string): Tag {
        const tags = this.getTags();
        const tag: Tag = { id: crypto.randomUUID(), name, color };
        tags.push(tag);
        this.saveTags(tags);
        return tag;
    }

    deleteTag(id: string): void {
        this.saveTags(this.getTags().filter(t => t.id !== id));
    }

    // ── Filtering ──
    applyFilters(tasks: Task[], filter: TaskFilter): Task[] {
        let result = [...tasks];
        if (filter.assigneeIds?.length) {
            result = result.filter(t => t.assigneeIds?.some(a => filter.assigneeIds!.includes(a)));
        }
        if (filter.priorities?.length) {
            result = result.filter(t => filter.priorities!.includes(t.priority));
        }
        if (filter.tags?.length) {
            result = result.filter(t => t.tags?.some(tag => filter.tags!.includes(tag)));
        }
        if (filter.columnIds?.length) {
            result = result.filter(t => filter.columnIds!.includes(t.columnId));
        }
        if (filter.dueBefore) {
            const d = new Date(filter.dueBefore).getTime();
            result = result.filter(t => t.dueDate && new Date(t.dueDate).getTime() <= d);
        }
        return result;
    }

    // ── Saved Views ──
    getSavedViews(): SavedView[] {
        return this.storage.get<SavedView[]>(this.getKey('saved_views')) ?? [];
    }

    saveView(name: string, filters: TaskFilter): SavedView {
        const views = this.getSavedViews();
        const view: SavedView = { id: crypto.randomUUID(), name, filters };
        views.push(view);
        this.storage.set(this.getKey('saved_views'), views);
        return view;
    }

    deleteView(id: string): void {
        this.storage.set(this.getKey('saved_views'), this.getSavedViews().filter(v => v.id !== id));
    }
}
