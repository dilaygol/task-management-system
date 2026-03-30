import { Injectable, inject, signal } from '@angular/core';
import { StorageService } from './storage.service';
import { WorkspaceService } from './workspace.service';
import { AuthService } from './auth.service';
import { RealTimeService } from './real-time.service';
import { Role } from '../../shared/models/user.model';
import type { Column } from '../../shared/models/column.model';
import type { Task } from '../../shared/models/task.model';
import type { ActivityLog } from '../../shared/models/activity-log.model';

@Injectable({ providedIn: 'root' })
export class BoardService {
    private readonly storage = inject(StorageService);
    private readonly ws = inject(WorkspaceService);
    private readonly auth = inject(AuthService);
    private readonly realTime = inject(RealTimeService);

    // Signal for reactivity across components
    public readonly tasksChanged = signal<number>(0);

    private triggerRefresh(): void {
        this.tasksChanged.update(v => v + 1);
    }

    private getKey(suffix: string): string {
        const wsId = this.ws.activeWorkspace()?.id ?? 'default';
        return `${wsId}_${suffix}`;
    }

    // ── Columns ──
    getColumns(projectId: string): Column[] {
        const key = this.getKey(`columns_${projectId}`);
        const cols = this.storage.get<Column[]>(key);
        if (cols && cols.length > 0) return cols;
        // Varsayılan sütunlar
        const defaults: Column[] = [
            { id: crypto.randomUUID(), projectId, name: 'Todo', order: 0, color: '#f59e0b', wipLimit: 0 },
            { id: crypto.randomUUID(), projectId, name: 'In Progress', order: 1, color: '#135BEC', wipLimit: 5 },
            { id: crypto.randomUUID(), projectId, name: 'Done', order: 2, color: '#10b981', wipLimit: 0 },
        ];
        this.storage.set(key, defaults);
        return defaults;
    }

    saveColumns(projectId: string, columns: Column[]): void {
        this.storage.set(this.getKey(`columns_${projectId}`), columns);
        this.triggerRefresh();
        this.realTime.broadcastDataChange(projectId);
    }

    addColumn(projectId: string, name: string, color: string): Column {
        const cols = this.getColumns(projectId);
        const col: Column = {
            id: crypto.randomUUID(), projectId, name, order: cols.length, color, wipLimit: 0
        };
        cols.push(col);
        this.saveColumns(projectId, cols);
        return col;
    }

    updateColumn(projectId: string, columnId: string, updates: Partial<Column>): void {
        const cols = this.getColumns(projectId);
        const idx = cols.findIndex(c => c.id === columnId);
        if (idx !== -1) {
            cols[idx] = { ...cols[idx], ...updates };
            this.saveColumns(projectId, cols);
        }
    }

    deleteColumn(projectId: string, columnId: string): void {
        let cols = this.getColumns(projectId);
        cols = cols.filter(c => c.id !== columnId);
        cols.forEach((c, i) => c.order = i);
        this.saveColumns(projectId, cols);
    }

    // ── Tasks ──
    getTasks(projectId: string): Task[] {
        return this.storage.get<Task[]>(this.getKey(`tasks_${projectId}`)) ?? [];
    }

    saveTasks(projectId: string, tasks: Task[]): void {
        this.storage.set(this.getKey(`tasks_${projectId}`), tasks);
        this.triggerRefresh();
        this.realTime.broadcastDataChange(projectId);
    }

    addTask(projectId: string, columnId: string, data: { title: string; description?: string; priority: string; assigneeIds?: string[]; dueDate?: string }): Task {
        const ws = this.ws.activeWorkspace();
        const user = this.auth.getCurrentUser();
        const tasks = this.getTasks(projectId);

        const task: Task = {
            id: crypto.randomUUID(),
            workspaceId: ws?.id ?? '',
            projectId,
            columnId,
            title: data.title,
            description: data.description ?? '',
            status: 'todo',
            priority: data.priority as any,
            assigneeIds: data.assigneeIds ?? [],
            tags: [],
            subtasks: [],
            comments: [],
            attachments: [],
            timeEntries: [],
            dependencies: [],
            blockedBy: [],
            blocks: [],
            order: tasks.filter(t => t.columnId === columnId).length,
            dueDate: data.dueDate,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            createdBy: user?.id ?? ''
        };

        tasks.push(task);
        this.saveTasks(projectId, tasks);

        this.logActivity(projectId, {
            taskId: task.id, action: 'created', fromColumn: '', toColumn: columnId,
            userId: user?.id ?? '', userName: user?.name ?? '', timestamp: new Date().toISOString()
        });

        return task;
    }

    moveTask(projectId: string, taskId: string, fromColumnId: string, toColumnId: string, newIndex: number): void {
        const tasks = this.getTasks(projectId);
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;

        task.columnId = toColumnId;
        task.updatedAt = new Date().toISOString();

        // Reorder within target column
        const colTasks = tasks.filter(t => t.columnId === toColumnId && t.id !== taskId);
        colTasks.splice(newIndex, 0, task);
        colTasks.forEach((t, i) => t.order = i);

        // Update status based on column
        const cols = this.getColumns(projectId);
        const toCol = cols.find(c => c.id === toColumnId);
        if (toCol) {
            if (toCol.name === 'Done') task.status = 'done';
            else if (toCol.name === 'In Progress') task.status = 'in-progress';
            else if (toCol.name === 'Review') task.status = 'review';
            else task.status = 'todo';
        }

        this.saveTasks(projectId, tasks);

        const user = this.auth.getCurrentUser();
        this.logActivity(projectId, {
            taskId, action: 'moved', fromColumn: fromColumnId, toColumn: toColumnId,
            userId: user?.id ?? '', userName: user?.name ?? '', timestamp: new Date().toISOString()
        });
    }

    updateTask(projectId: string, taskId: string, updates: Partial<Task>): void {
        const tasks = this.getTasks(projectId);
        const idx = tasks.findIndex(t => t.id === taskId);
        if (idx !== -1) {
            tasks[idx] = { ...tasks[idx], ...updates, updatedAt: new Date().toISOString() };
            this.saveTasks(projectId, tasks);
        }
    }

    updateTasksOrder(projectId: string, taskIds: string[]): void {
        const tasks = this.getTasks(projectId);
        let changed = false;

        taskIds.forEach((id, index) => {
            const task = tasks.find(t => t.id === id);
            if (task && task.order !== index) {
                task.order = index;
                task.updatedAt = new Date().toISOString();
                changed = true;
            }
        });

        if (changed) {
            this.saveTasks(projectId, tasks);
        }
    }

    deleteTask(projectId: string, taskId: string): void {
        const tasks = this.getTasks(projectId);
        // Clean up dependency references before deleting
        tasks.forEach(t => {
            t.blockedBy = (t.blockedBy ?? []).filter(id => id !== taskId);
            t.blocks = (t.blocks ?? []).filter(id => id !== taskId);
        });
        this.saveTasks(projectId, tasks.filter(t => t.id !== taskId));
    }

    // ── Dependency Management ──
    isTaskBlocked(projectId: string, taskId: string): boolean {
        const tasks = this.getTasks(projectId);
        const task = tasks.find(t => t.id === taskId);
        if (!task || !(task.blockedBy ?? []).length) return false;
        const cols = this.getColumns(projectId);
        const doneColIds = new Set(cols.filter(c => c.name === 'Done').map(c => c.id));
        return (task.blockedBy ?? []).some(depId => {
            const dep = tasks.find(t => t.id === depId);
            return dep && !doneColIds.has(dep.columnId);
        });
    }

    getBlockingTasks(projectId: string, taskId: string): Task[] {
        const tasks = this.getTasks(projectId);
        const task = tasks.find(t => t.id === taskId);
        if (!task) return [];
        return (task.blockedBy ?? []).map(id => tasks.find(t => t.id === id)!).filter(Boolean);
    }

    getBlockedTasks(projectId: string, taskId: string): Task[] {
        const tasks = this.getTasks(projectId);
        const task = tasks.find(t => t.id === taskId);
        if (!task) return [];
        return (task.blocks ?? []).map(id => tasks.find(t => t.id === id)!).filter(Boolean);
    }

    addDependency(projectId: string, taskId: string, blockedByTaskId: string): void {
        const tasks = this.getTasks(projectId);
        const task = tasks.find(t => t.id === taskId);
        const blocker = tasks.find(t => t.id === blockedByTaskId);
        if (!task || !blocker || taskId === blockedByTaskId) return;
        task.blockedBy = [...new Set([...(task.blockedBy ?? []), blockedByTaskId])];
        blocker.blocks = [...new Set([...(blocker.blocks ?? []), taskId])];
        this.saveTasks(projectId, tasks);
    }

    removeDependency(projectId: string, taskId: string, blockedByTaskId: string): void {
        const tasks = this.getTasks(projectId);
        const task = tasks.find(t => t.id === taskId);
        const blocker = tasks.find(t => t.id === blockedByTaskId);
        if (!task || !blocker) return;
        task.blockedBy = (task.blockedBy ?? []).filter(id => id !== blockedByTaskId);
        blocker.blocks = (blocker.blocks ?? []).filter(id => id !== taskId);
        this.saveTasks(projectId, tasks);
    }

    onTaskCompleted(projectId: string, taskId: string): void {
        // When a task is moved to Done, re-evaluate blocked states of tasks that depend on it
        // blockedBy lists will be checked live in isTaskBlocked()
        // Nothing extra to store - the computed state handles it
    }

    // ── Activity Log ──
    getActivities(projectId: string): ActivityLog[] {
        return this.storage.get<ActivityLog[]>(this.getKey(`activities_${projectId}`)) ?? [];
    }

    logActivity(projectId: string, entry: Omit<ActivityLog, 'id'>): void {
        const activities = this.getActivities(projectId);
        activities.unshift({ id: crypto.randomUUID(), projectId, ...entry } as ActivityLog);
        // Keep last 100
        if (activities.length > 100) activities.length = 100;
        this.storage.set(this.getKey(`activities_${projectId}`), activities);
    }
}
