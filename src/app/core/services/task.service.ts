import { Injectable, inject, signal } from '@angular/core';
import { BoardService } from './board.service';
import { AuthService } from './auth.service';
import type { Task, SubTask, TaskComment, TaskAttachment, TimeEntry } from '../../shared/models/task.model';

@Injectable({ providedIn: 'root' })
export class TaskService {
    private readonly board = inject(BoardService);
    private readonly auth = inject(AuthService);

    private findSubTask(subtasks: SubTask[] | undefined, id: string): SubTask | undefined {
        if (!subtasks) return undefined;
        for (const st of subtasks) {
            if (st.id === id) return st;
            const found = this.findSubTask(st.subtasks, id);
            if (found) return found;
        }
        return undefined;
    }

    private deleteSubTaskFromTree(subtasks: SubTask[] | undefined, id: string): boolean {
        if (!subtasks) return false;
        const index = subtasks.findIndex(s => s.id === id);
        if (index !== -1) {
            subtasks.splice(index, 1);
            return true;
        }
        for (const st of subtasks) {
            if (this.deleteSubTaskFromTree(st.subtasks, id)) return true;
        }
        return false;
    }

    // ── Subtasks ──
    addSubTask(projectId: string, taskId: string, title: string, parentSubtaskId?: string): void {
        const tasks = this.board.getTasks(projectId);
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;

        const newSubtask: SubTask = { id: crypto.randomUUID(), title, completed: false, isExpanded: true, subtasks: [] };

        if (!parentSubtaskId) {
            if (!task.subtasks) task.subtasks = [];
            task.subtasks.push(newSubtask);
            task.isExpanded = true;
        } else {
            const parent = this.findSubTask(task.subtasks, parentSubtaskId);
            if (parent) {
                if (!parent.subtasks) parent.subtasks = [];
                parent.subtasks.push(newSubtask);
                parent.isExpanded = true;
            }
        }

        this.board.updateTask(projectId, taskId, { subtasks: task.subtasks, isExpanded: task.isExpanded });
        this.updateProgress(projectId, taskId);
    }

    toggleSubTask(projectId: string, taskId: string, subtaskId: string): void {
        const tasks = this.board.getTasks(projectId);
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;
        const st = this.findSubTask(task.subtasks, subtaskId);
        if (st) { st.completed = !st.completed; }
        this.board.updateTask(projectId, taskId, { subtasks: task.subtasks });
        this.updateProgress(projectId, taskId);
    }

    toggleSubTaskExpand(projectId: string, taskId: string, subtaskId: string): void {
        const tasks = this.board.getTasks(projectId);
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;
        const st = this.findSubTask(task.subtasks, subtaskId);
        if (st) { st.isExpanded = !st.isExpanded; }
        this.board.updateTask(projectId, taskId, { subtasks: task.subtasks });
    }

    deleteSubTask(projectId: string, taskId: string, subtaskId: string): void {
        const tasks = this.board.getTasks(projectId);
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;
        this.deleteSubTaskFromTree(task.subtasks, subtaskId);
        this.board.updateTask(projectId, taskId, { subtasks: task.subtasks });
        this.updateProgress(projectId, taskId);
    }

    private updateProgress(projectId: string, taskId: string): void {
        // Also update parent project progress
    }

    // ── Comments ──
    addComment(projectId: string, taskId: string, text: string): void {
        const user = this.auth.getCurrentUser();
        if (!user) return;
        const tasks = this.board.getTasks(projectId);
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;
        task.comments.push({
            id: crypto.randomUUID(), userId: user.id, userName: user.name,
            avatarColor: user.avatarColor, text, timestamp: new Date().toISOString()
        });
        this.board.updateTask(projectId, taskId, { comments: task.comments });
    }

    deleteComment(projectId: string, taskId: string, commentId: string): void {
        const tasks = this.board.getTasks(projectId);
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;
        task.comments = task.comments.filter(c => c.id !== commentId);
        this.board.updateTask(projectId, taskId, { comments: task.comments });
    }

    updateComment(projectId: string, taskId: string, commentId: string, text: string): void {
        const tasks = this.board.getTasks(projectId);
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;
        const comment = task.comments.find(c => c.id === commentId);
        if (comment) {
            comment.text = text;
            comment.editedAt = new Date().toISOString();
            this.board.updateTask(projectId, taskId, { comments: task.comments });
        }
    }

    // ── Time Tracking ──
    private activeTimer = signal<{ taskId: string, startTime: number } | null>(null);

    startTimer(projectId: string, taskId: string): void {
        const current = this.activeTimer();
        if (current && current.taskId !== taskId) {
            this.stopTimer(projectId, current.taskId);
        }
        this.activeTimer.set({ taskId, startTime: Date.now() });
    }

    stopTimer(projectId: string, taskId: string): void {
        const timer = this.activeTimer();
        if (timer && timer.taskId === taskId) {
            const durationMs = Date.now() - timer.startTime;
            const minutes = Math.ceil(durationMs / 60000);
            if (minutes > 0) {
                this.logTime(projectId, taskId, minutes);
            }
            this.activeTimer.set(null);
        }
    }

    getActiveTimer(): { taskId: string, startTime: number } | null {
        return this.activeTimer();
    }

    logTime(projectId: string, taskId: string, duration: number): void {
        const user = this.auth.getCurrentUser();
        if (!user) return;
        const tasks = this.board.getTasks(projectId);
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;
        task.timeEntries.push({
            id: crypto.randomUUID(), taskId, userId: user.id,
            startTime: new Date().toISOString(), duration
        });
        this.board.updateTask(projectId, taskId, { timeEntries: task.timeEntries });
    }

    getTotalTime(task: Task): number {
        let total = task.timeEntries.reduce((sum, e) => sum + e.duration, 0);

        // If this task is being tracked, add the current session
        const active = this.activeTimer();
        if (active && active.taskId === task.id) {
            const currentSessionMins = Math.floor((Date.now() - active.startTime) / 60000);
            total += currentSessionMins;
        }

        return total;
    }

    formatDuration(minutes: number): string {
        if (minutes === 0) return '';
        const h = Math.floor(minutes / 60);
        const m = minutes % 60;
        if (h > 0) return `${h}h ${m}m`;
        return `${m}m`;
    }

    // ── File Attachments ──
    attachFile(projectId: string, taskId: string, file: File): Promise<boolean> {
        return new Promise(resolve => {
            if (file.size > 512000) { resolve(false); return; }
            const reader = new FileReader();
            reader.onload = () => {
                const tasks = this.board.getTasks(projectId);
                const task = tasks.find(t => t.id === taskId);
                if (!task) { resolve(false); return; }
                task.attachments.push({
                    id: crypto.randomUUID(), name: file.name, size: file.size,
                    type: file.type, data: reader.result as string,
                    uploadedAt: new Date().toISOString()
                });
                this.board.updateTask(projectId, taskId, { attachments: task.attachments });
                resolve(true);
            };
            reader.readAsDataURL(file);
        });
    }

    // ── Dependencies ──
    addDependency(projectId: string, taskId: string, depTaskId: string): void {
        const tasks = this.board.getTasks(projectId);
        const task = tasks.find(t => t.id === taskId);
        if (!task || task.dependencies.includes(depTaskId)) return;
        task.dependencies.push(depTaskId);
        this.board.updateTask(projectId, taskId, { dependencies: task.dependencies });
    }

    removeDependency(projectId: string, taskId: string, depTaskId: string): void {
        const tasks = this.board.getTasks(projectId);
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;
        task.dependencies = task.dependencies.filter(d => d !== depTaskId);
        this.board.updateTask(projectId, taskId, { dependencies: task.dependencies });
    }

    // ── Progress Helpers ──
    getAllSubtasks(subtasks: SubTask[] | undefined): SubTask[] {
        if (!subtasks) return [];
        let result: SubTask[] = [];
        for (const st of subtasks) {
            result.push(st);
            if (st.subtasks) result = result.concat(this.getAllSubtasks(st.subtasks));
        }
        return result;
    }

    getSubtaskProgress(task: Task | undefined | null): number {
        if (!task || !task.subtasks || task.subtasks.length === 0) return 0;
        const all = this.getAllSubtasks(task.subtasks);
        if (all.length === 0) return 0;
        return Math.round((all.filter(s => s.completed).length / all.length) * 100);
    }
}
