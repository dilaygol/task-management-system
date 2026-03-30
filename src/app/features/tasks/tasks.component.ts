import { Component, OnInit, inject, signal, computed, ViewChild, ElementRef, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { CdkDragDrop, DragDropModule, moveItemInArray, transferArrayItem } from '@angular/cdk/drag-drop';
import { FormsModule } from '@angular/forms';
import { BoardService } from '../../core/services/board.service';
import { WorkspaceService } from '../../core/services/workspace.service';
import { ProjectService } from '../../core/services/project.service';
import { TaskDetailComponent } from './task-detail/task-detail.component';
import type { Column } from '../../shared/models/column.model';
import type { Task } from '../../shared/models/task.model';
import type { WorkspaceMember } from '../../shared/models/workspace.model';
import { AuthService } from '../../core/services/auth.service';
import { DialogService } from '../../core/services/dialog.service';
import { TaskService } from '../../core/services/task.service';
import { RealTimeService } from '../../core/services/real-time.service';
import { effect, HostListener } from '@angular/core';

@Component({
    selector: 'app-tasks',
    standalone: true,
    imports: [CommonModule, DragDropModule, FormsModule, TaskDetailComponent, RouterModule],
    templateUrl: './tasks.component.html',
    styleUrl: './tasks.component.scss'
})
export class TasksComponent implements OnInit {
    private readonly route = inject(ActivatedRoute);
    private readonly boardService = inject(BoardService);
    private readonly wsService = inject(WorkspaceService);
    private readonly projectService = inject(ProjectService);
    private readonly auth = inject(AuthService);
    private readonly dialog = inject(DialogService);
    private readonly taskService = inject(TaskService);
    private readonly cdr = inject(ChangeDetectorRef);
    protected readonly rt = inject(RealTimeService);

    @ViewChild('boardCanvas') boardCanvas?: ElementRef<HTMLDivElement>;

    projectId = signal<string>('');
    projectName = signal<string>('Project Tasks');

    columns = signal<Column[]>([]);
    tasks = signal<Task[]>([]);
    workspaceMembers = signal<WorkspaceMember[]>([]);
    activeWorkspace = this.wsService.activeWorkspace;

    editingColumnId = signal<string | null>(null);
    editColumnName = signal('');

    isAddingColumn = signal(false);
    newColumnName = signal('');

    wipEditColumnId = signal<string | null>(null);
    wipEditValue = signal<number>(0);

    selectedTaskId = signal<string | null>(null);
    isNewTask = signal(false);

    searchQuery = signal('');
    priorityFilter = signal<string>('all');

    viewMode = signal<'board' | 'list'>('board');
    isDragging = signal(false);
    private lastCursorBroadcast = 0;
    private refreshTimeout: any;

    isViewer = computed(() => {
        const pid = this.projectId();
        if (!pid) return true;

        const ws = this.wsService.activeWorkspace();
        const userId = this.auth.currentUser()?.id;
        if (!ws || !userId) return true;
        
        // Workspace Admin or Owner always has access.
        const wsRole = ws.members.find(m => m.userId === userId)?.role;
        if (wsRole === 'Admin' || ws.ownerId === userId) return false;

        const p = this.projectService.getProjectById(pid);
        if (!p) return true;
        
        const pMember = p.members.find(m => m.userId === userId);
        if (pMember) {
            return pMember.role === 'Viewer';
        }

        // Fallback to workspace-level viewer check if not explicitly in project
        return wsRole === 'Viewer';
    });

    isAdminOrLead = computed(() => {
        const ws = this.wsService.activeWorkspace();
        const userId = this.auth.currentUser()?.id;
        if (!ws || !userId) return false;

        const wsRole = ws.members.find(m => m.userId === userId)?.role;
        if (wsRole === 'Admin' || wsRole === 'ProjectLead') return true;

        const p = this.projectService.getProjectById(this.projectId());
        if (!p) return false;
        const pRole = p.members.find(m => m.userId === userId)?.role;
        return pRole === 'Admin' || pRole === 'ProjectLead';
    });

    tasksByColumn = computed(() => {
        const query = this.searchQuery().toLowerCase();
        const priority = this.priorityFilter();
        const allTasks = this.tasks();

        const filtered = allTasks.filter(t => {
            const matchesQuery = !query ||
                t.title.toLowerCase().includes(query) ||
                t.description.toLowerCase().includes(query);
            const matchesPriority = priority === 'all' || t.priority === priority;
            return matchesQuery && matchesPriority;
        }).sort((a, b) => a.order - b.order);

        const map = new Map<string, Task[]>();
        this.columns().forEach(c => map.set(c.id, []));
        filtered.forEach(t => {
            const list = map.get(t.columnId);
            if (list) list.push(t);
        });
        return map;
    });

    getTasksByColumn(columnId: string): Task[] {
        return this.tasksByColumn().get(columnId) || [];
    }

    ngOnInit() {
        this.route.paramMap.subscribe(params => {
            let pid = params.get('projectId');

            // Fallback to parent if not in current route segment
            if (!pid && this.route.parent) {
                pid = this.route.parent.snapshot.paramMap.get('projectId');
                if (!pid && this.route.parent.parent) {
                    pid = this.route.parent.parent.snapshot.paramMap.get('projectId');
                }
            }

            if (pid) {
                this.projectId.set(pid);
                this.loadBoard();
            }
        });

        const ws = this.wsService.activeWorkspace();
        if (ws) {
            this.workspaceMembers.set(ws.members);
        }
    }

    ngOnDestroy() {
    }

    constructor() {
        // Sync board when remote data changes (BroadcastChannel)
        effect(() => {
            if (this.rt.remoteDataUpdates() > 0) {
                this.loadBoard();
                this.cdr.detectChanges();
            }
        });
    }

    // Native storage event fires when ANOTHER tab changes localStorage.
    // This is the fastest and most reliable way to sync data between tabs of the same origin.
    @HostListener('window:storage', ['$event'])
    onStorageChange(event: StorageEvent) {
        if (event.key && (event.key.includes('_tasks_') || event.key.includes('_columns_'))) {
            this.loadBoard();
            this.cdr.detectChanges();
        }
    }

    @HostListener('mousemove', ['$event'])
    onMouseMove(event: MouseEvent) {
        if (this.viewMode() !== 'board' || !this.boardCanvas) return;

        const el = this.boardCanvas.nativeElement;
        const rect = el.getBoundingClientRect();

        const now = Date.now();
        if (now - this.lastCursorBroadcast < 40) return; // Throttle to ~25fps

        // Account for scroll position and document the coordinates relative to the full board width
        const x = ((event.clientX - rect.left + el.scrollLeft) / el.scrollWidth) * 100;
        const y = ((event.clientY - rect.top + el.scrollTop) / el.scrollHeight) * 100;

        // Only broadcast if within the board canvas visible or scrollable area
        if (x >= -2 && x <= 102 && y >= -2 && y <= 102) {
            this.rt.broadcastCursor(x, y);
            this.lastCursorBroadcast = now;
        }
    }

    loadBoard() {
        const pid = this.projectId();
        if (!pid) return;

        // Debounce refreshes to avoid UI flickering during multi-step updates
        if (this.refreshTimeout) clearTimeout(this.refreshTimeout);
        this.refreshTimeout = setTimeout(() => {
            this.columns.set(this.boardService.getColumns(pid).sort((a, b) => a.order - b.order));
            this.tasks.set(this.boardService.getTasks(pid));

            const p = this.projectService.getProjectById(pid);
            if (p) {
                this.projectName.set(p.name);
            }
            this.cdr.detectChanges();
        }, 30);
    }

    getSubtaskProgress(task: Task): number {
        return this.taskService.getSubtaskProgress(task);
    }

    getTotalTime(task: Task): string {
        const mins = this.taskService.getTotalTime(task);
        return this.taskService.formatDuration(mins);
    }

    isTimerActive(taskId: string): boolean {
        return this.taskService.getActiveTimer()?.taskId === taskId;
    }


    drop(event: CdkDragDrop<Task[]>) {
        if (event.previousContainer === event.container) {
            // Reordering within the same column
            const colTasks = event.container.data;
            moveItemInArray(colTasks, event.previousIndex, event.currentIndex);

            // Update orders in storage with a single bulk call
            const taskIds = colTasks.map(t => t.id);
            this.boardService.updateTasksOrder(this.projectId(), taskIds);
            this.loadBoard();
        } else {
            // Moving to a different column
            const task = event.previousContainer.data[event.previousIndex];
            const toColumnId = event.container.id;

            // WIP Limit Check
            const toColumn = this.columns().find(c => c.id === toColumnId);
            if (toColumn && toColumn.wipLimit > 0) {
                const currentTasksCount = this.getTasksByColumn(toColumnId).length;
                if (currentTasksCount >= toColumn.wipLimit) {
                    this.dialog.warning(`WIP Limit Reached: ${toColumn.name} column is already at its limit of ${toColumn.wipLimit} tasks.`);
                    return;
                }
            }

            // Block drag if task is blocked and not moving within same column
            if (this.boardService.isTaskBlocked(this.projectId(), task.id)) {
                this.dialog.warning('This task is blocked. Complete its dependencies first.');
                return;
            }

            this.boardService.moveTask(
                this.projectId(),
                task.id,
                task.columnId,
                toColumnId,
                event.currentIndex
            );
            this.loadBoard();
        }
    }


    openTask(taskId: string, isNew = false) {
        this.isNewTask.set(isNew);
        this.selectedTaskId.set(taskId);
        if (taskId) {
            this.rt.broadcastActivity(taskId, 'editing');
        }
    }

    toggleTaskExpand(taskId: string, event: Event) {
        event.stopPropagation();
        const t = this.tasks().find(x => x.id === taskId);
        if (t) {
            this.boardService.updateTask(this.projectId()!, taskId, { isExpanded: t.isExpanded === false ? true : false });
            this.loadBoard();
        }
    }

    toggleSubTaskExpand(taskId: string, subtaskId: string, event: Event) {
        event.stopPropagation();
        this.taskService.toggleSubTaskExpand(this.projectId()!, taskId, subtaskId);
        this.loadBoard();
    }

    toggleSubTask(taskId: string, subtaskId: string, event: Event) {
        event.stopPropagation();
        if (this.isViewer()) return;
        this.taskService.toggleSubTask(this.projectId()!, taskId, subtaskId);
        this.loadBoard();
    }

    closeTask() {
        // If user closes without confirming a new task, delete the draft
        if (this.isNewTask() && this.selectedTaskId()) {
            this.boardService.deleteTask(this.projectId(), this.selectedTaskId()!);
        }
        this.selectedTaskId.set(null);
        this.isNewTask.set(false);
        this.loadBoard();
    }

    confirmNewTask() {
        // Called when Add Task is confirmed — just reload
        this.selectedTaskId.set(null);
        this.isNewTask.set(false);
        this.loadBoard();
    }

    addTask(columnId?: string) {
        let colId = columnId;
        const cols = this.columns();

        if (!colId) {
            if (cols.length > 0) {
                colId = cols[0].id;
            } else {
                this.dialog.warning('Please add a column first.');
                return;
            }
        }

        // Create task without reloading board (task is a draft until confirmed)
        const newTask = this.boardService.addTask(this.projectId(), colId, { title: 'New Task', priority: 'medium' });
        this.openTask(newTask.id, true);
    }



    addColumn() {
        this.isAddingColumn.set(true);
        this.newColumnName.set('');
    }

    saveNewColumn() {
        const name = this.newColumnName().trim();
        if (name) {
            this.boardService.addColumn(this.projectId(), name, '#135BEC');
            this.loadBoard();
        }
        this.isAddingColumn.set(false);
    }

    cancelAddColumn() {
        this.isAddingColumn.set(false);
    }

    startRenameColumn(columnId: string, name: string) {
        this.editingColumnId.set(columnId);
        this.editColumnName.set(name);
    }

    saveRenameColumn(columnId: string) {
        const newName = this.editColumnName().trim();
        if (newName) {
            this.boardService.updateColumn(this.projectId(), columnId, { name: newName });
            this.loadBoard();
        }
        this.editingColumnId.set(null);
    }

    isStandardColumn(column: Column): boolean {
        const standardNames = ['Todo', 'In Progress', 'Done'];
        return standardNames.includes(column.name);
    }

    deleteColumn(columnId: string) {
        const col = this.columns().find(c => c.id === columnId);
        if (col && this.isStandardColumn(col)) {
            this.dialog.warning('Core columns (Todo, In Progress, Done) cannot be deleted.');
            return;
        }

        this.dialog.confirm({
            message: 'Are you sure you want to delete this column and ALL its tasks?',
            confirmLabel: 'Delete',
            cancelLabel: 'Cancel',
            danger: true,
            onConfirm: () => {
                const pid = this.projectId();
                const tasksInCol = this.getTasksByColumn(columnId);
                tasksInCol.forEach(t => this.boardService.deleteTask(pid, t.id));
                this.boardService.deleteColumn(pid, columnId);
                this.loadBoard();
                this.dialog.success('Column deleted.');
            }
        });
    }

    // ── WIP Limits ──
    isOverWipLimit(columnId: string): boolean {
        const col = this.columns().find(c => c.id === columnId);
        if (!col || col.wipLimit <= 0) return false;
        return this.getTasksByColumn(columnId).length > col.wipLimit;
    }

    openWipEdit(columnId: string, currentLimit: number) {
        this.wipEditColumnId.set(columnId);
        this.wipEditValue.set(currentLimit);
    }

    saveWipLimit(columnId: string) {
        const limit = Number(this.wipEditValue());
        if (!isNaN(limit) && limit >= 0) {
            this.boardService.updateColumn(this.projectId(), columnId, { wipLimit: limit });
            this.loadBoard();
        }
        this.wipEditColumnId.set(null);
    }

    // ── Dependency helpers for the board view ──
    isBlocked(task: Task): boolean {
        return this.boardService.isTaskBlocked(this.projectId(), task.id);
    }

    blockingCount(task: Task): number {
        return (task.blocks ?? []).length;
    }

    blockingTooltip(task: Task): string {
        const blockers = this.boardService.getBlockingTasks(this.projectId(), task.id);
        return blockers.map(t => t.title).join(', ');
    }

    // ── Member Helpers ──
    getMemberById(userId: string): any {
        return this.workspaceMembers().find(m => m.userId === userId);
    }

    getMemberInitials(name: string): string {
        return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
    }
}
