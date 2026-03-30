import { Injectable, inject, signal } from '@angular/core';
import { StorageService } from './storage.service';
import { WorkspaceService } from './workspace.service';
import { BoardService } from './board.service';
import type { Task } from '../../shared/models/task.model';
import type { Project } from '../../shared/models/project.model';

export interface SearchResult {
    type: 'project' | 'task' | 'workspace';
    id: string;
    title: string;
    subtitle: string;
    projectId?: string;
    workspaceId?: string; // For linking to workspace overview
}

@Injectable({ providedIn: 'root' })
export class SearchService {
    private readonly storage = inject(StorageService);
    private readonly ws = inject(WorkspaceService);
    private readonly board = inject(BoardService);

    private readonly _results = signal<SearchResult[]>([]);
    readonly results = this._results.asReadonly();

    search(query: string, projects: Project[]): SearchResult[] {
        if (!query || query.length < 2) { this._results.set([]); return []; }
        const q = query.toLowerCase();
        const results: SearchResult[] = [];

        // Search Workspaces
        const userWorkspaces = this.ws.getUserWorkspaces();
        for (const w of userWorkspaces) {
            if (w.name.toLowerCase().includes(q) || w.description?.toLowerCase().includes(q)) {
                results.push({ 
                    type: 'workspace', 
                    id: w.id, 
                    title: w.name, 
                    subtitle: 'Workspace',
                    workspaceId: w.id 
                });
            }
        }

        // Search projects
        for (const p of projects) {
            if (p.name.toLowerCase().includes(q) || p.description?.toLowerCase().includes(q)) {
                results.push({ 
                    type: 'project', 
                    id: p.id, 
                    title: p.name, 
                    subtitle: `Project in ${p.workspaceId}`, // Improved subtitle
                    projectId: p.id,
                    workspaceId: p.workspaceId
                });
            }
            // Search tasks
            const tasks = this.board.getTasks(p.id);
            for (const t of tasks) {
                if (t.title.toLowerCase().includes(q) || t.description?.toLowerCase().includes(q)) {
                    results.push({ 
                        type: 'task', 
                        id: t.id, 
                        title: t.title, 
                        subtitle: `Task in ${p.name}`, 
                        projectId: p.id,
                        workspaceId: p.workspaceId
                    });
                }
                // Search comments
                for (const c of t.comments ?? []) {
                    if (c.text.toLowerCase().includes(q)) {
                        results.push({ 
                            type: 'task', 
                            id: t.id, 
                            title: t.title, 
                            subtitle: `Comment: "${c.text.slice(0, 40)}..."`, 
                            projectId: p.id,
                            workspaceId: p.workspaceId
                        });
                        break;
                    }
                }
            }
        }
        const finalResults = results.slice(0, 20);
        this._results.set(finalResults);
        return finalResults;
    }

    clear(): void { this._results.set([]); }
}
