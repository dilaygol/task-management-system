import { Component, inject, signal, computed, Input, Output, EventEmitter, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BoardService } from '../../../core/services/board.service';
import { TaskService } from '../../../core/services/task.service';
import { AuthService } from '../../../core/services/auth.service';
import { WorkspaceService } from '../../../core/services/workspace.service';
import type { Task } from '../../../shared/models/task.model';
import type { Column } from '../../../shared/models/column.model';
import type { WorkspaceMember } from '../../../shared/models/workspace.model';
import { ProjectService } from '../../../core/services/project.service';
import { DialogService } from '../../../core/services/dialog.service';

@Component({
  selector: 'app-task-detail',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './task-detail.component.html',
  styleUrl: './task-detail.component.scss'
})
export class TaskDetailComponent implements OnInit {
  private readonly board = inject(BoardService);
  private readonly taskService = inject(TaskService);
  private readonly auth = inject(AuthService);
  private readonly ws = inject(WorkspaceService);
  private readonly projectService = inject(ProjectService);
  private readonly dialog = inject(DialogService);

  @Input() projectId = '';
  @Input() taskId = '';
  @Input() isNew = false;
  @Input() columns: Column[] = [];
  @Input() workspaceMembers: WorkspaceMember[] = [];
  @Output() closed = new EventEmitter<void>();
  @Output() confirmed = new EventEmitter<void>();

  protected task = signal<Task | null>(null);
  protected allTasks = signal<Task[]>([]);
  protected user = this.auth.currentUser;

  protected isAdminOrLead = computed(() => {
    const pid = this.projectId;
    if (!pid) return false;
    const workspace = this.ws.activeWorkspace();
    const userId = this.auth.currentUser()?.id;
    if (!workspace || !userId) return false;
    if (workspace.ownerId === userId) return true;
    const wsMember = workspace.members.find(m => m.userId === userId);
    if (wsMember?.role === 'Admin') return true;
    const p = this.projectService.getProjectById(pid);
    const pMember = p?.members.find(m => m.userId === userId);
    return pMember?.role === 'Admin' || pMember?.role === 'ProjectLead';
  });

  protected currentTitle = computed(() => {
    if (this.editingTitle()) return this.editTitleValue();
    const d = this.draft();
    return d['title'] || this.task()?.title || 'New Task';
  });

  protected isViewer = computed(() => {
    const pid = this.projectId;
    if (!pid) return true;

    const workspace = this.ws.activeWorkspace();
    const userId = this.auth.currentUser()?.id;
    if (!workspace || !userId) return true;
    
    // Workspace Admin or Owner always has access.
    const wsRole = workspace.members.find(m => m.userId === userId)?.role;
    if (wsRole === 'Admin' || workspace.ownerId === userId) return false;
    
    const p = this.projectService.getProjectById(pid);
    if (!p) return true;
    
    const pMember = p.members.find(m => m.userId === userId);
    if (pMember) {
      return pMember.role === 'Viewer';
    }

    return wsRole === 'Viewer';
  });




  // Inline title editing
  protected editingTitle = signal(false);
  protected editTitleValue = signal('');

  protected newSubtask = signal('');
  protected newComment = signal('');
  protected editingCommentId = signal<string | null>(null);
  protected editCommentText = signal('');
  protected manualHours = signal(0);
  protected showAssignDropdown = signal(false);

  // Draft for buffered editing
  protected draft = signal<Partial<any>>({});
  protected isDirty = computed(() => {
    if (Object.keys(this.draft()).length > 0) return true;
    if (this.editingTitle()) {
      const original = this.task()?.title ?? '';
      return this.editTitleValue().trim() !== original;
    }
    return false;
  });

  ngOnInit(): void {
    this.load();
    if (this.isTracking()) {
      this.startLocalInterval();
    }
  }

  private load(): void {
    const tasks = this.board.getTasks(this.projectId);
    const t = tasks.find(t => t.id === this.taskId);
    if (t) this.task.set({ ...t });
    this.allTasks.set(tasks.filter(t => t.id !== this.taskId));
  }

  protected close(): void { this.closed.emit(); }

  // ── Inline Title Edit ──
  protected startEditTitle(): void {
    const t = this.task();
    if (!t) return;
    this.editTitleValue.set(t.title);
    this.editingTitle.set(true);
  }

  protected saveTitle(): void {
    const title = this.editTitleValue().trim();
    if (title) {
      this.updateField('title', title);
    }
    this.editingTitle.set(false);
  }

  // ── Field Updates ──
  protected updateField(field: string, value: any): void {
    if (field === 'status') {
      const colId = value;
      const col = this.columns.find(c => c.id === colId);
      if (col) {
        // WIP Limit Check
        // Only block if we're moving INTO a new column that's full.
        // If it's already in that column (e.g. just opened), don't block yet.
        const currentTask = this.task();
        if (col.wipLimit > 0 && currentTask?.columnId !== colId) {
          const currentTasksCount = this.board.getTasks(this.projectId)
            .filter(t => t.columnId === colId).length;

          if (currentTasksCount >= col.wipLimit) {
            this.dialog.warning(`WIP Limit Reached: ${col.name} column is already at its limit of ${col.wipLimit} tasks.`);
            return;
          }
        }

        // Enforce blocked rule: blocked tasks can only be in 'Todo'
        if (col.name !== 'Todo' && this.board.isTaskBlocked(this.projectId, this.taskId)) {
          this.dialog.error('This task is blocked by other tasks and must remain in Todo status.');
          return;
        }

        this.draft.update(d => ({
          ...d,
          columnId: colId,
          status: col.name.toLowerCase().replace(' ', '-')
        }));
      }
      return;
    }

    this.draft.update(d => ({ ...d, [field]: value }));
  }

  protected saveChanges(): boolean {
    const changes = this.draft();
    const currentTask = this.task();

    // WIP Limit check for initial save of a "New Task" 
    // If it's new and still in its original col, check if it exceeds limit.
    if (this.isNew && currentTask) {
      const col = this.columns.find(c => c.id === currentTask.columnId);
      if (col && col.wipLimit > 0) {
        // Count includes the current draft task itself.
        const currentTasksCount = this.board.getTasks(this.projectId)
          .filter(t => t.columnId === col.id).length;

        // If there's 4 tasks and limit is 3, it should block.
        if (currentTasksCount > col.wipLimit) {
          this.dialog.warning(`WIP Limit Reached: Cannot confirm task in ${col.name} because it exceeds the limit of ${col.wipLimit} tasks.`);
          return false;
        }
      }
    }

    if (Object.keys(changes).length > 0) {
      this.board.updateTask(this.projectId, this.taskId, changes as any);
      this.draft.set({});
      this.load();
    }
    return true;
  }

  protected saveAndConfirm(): void {
    if (this.saveChanges()) {
      this.confirmed.emit();
    }
  }

  protected saveAndClose(): void {
    if (this.saveChanges()) {
      this.close();
    }
  }



  protected discardChanges(): void {
    this.draft.set({});
    this.load();
  }

  protected getFieldValue(field: string, fallback: any): any {
    const d = this.draft() as any;
    return field in d ? d[field] : fallback;
  }

  protected deleteTask(): void {
    this.dialog.confirm({
      message: 'Are you sure you want to delete this task?',
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      danger: true,
      onConfirm: () => {
        this.board.deleteTask(this.projectId, this.taskId);
        this.dialog.success('Task deleted.');
        this.closed.emit();
      }
    });
  }

  // ── Assignees ──
  protected toggleAssignee(userId: string): void {
    const currentIds = this.getFieldValue('assigneeIds', this.task()?.assigneeIds ?? []);
    const updated = currentIds.includes(userId)
      ? currentIds.filter((id: string) => id !== userId)
      : [...currentIds, userId];
    this.updateField('assigneeIds', updated);
  }

  protected isAssigned(userId: string): boolean {
    const currentIds = this.getFieldValue('assigneeIds', this.task()?.assigneeIds ?? []);
    return currentIds.includes(userId);
  }

  protected getAssignedMembers(): WorkspaceMember[] {
    const currentIds = this.getFieldValue('assigneeIds', this.task()?.assigneeIds ?? []);
    return this.workspaceMembers.filter(m => currentIds.includes(m.userId));
  }

  // ── Priority ──
  protected setPriority(p: string): void {
    this.updateField('priority', p);
  }

  // ── Subtasks ──
  protected subtaskInputs: { [id: string]: string } = {};
  protected subtaskInputVisible = signal<string | null>(null);

  protected showSubtaskInput(parentId: string): void {
    this.subtaskInputVisible.set(parentId);
    this.subtaskInputs[parentId] = '';
  }

  protected addNestedSubtask(parentId: string): void {
    const title = this.subtaskInputs[parentId]?.trim();
    if (!title) return;
    this.taskService.addSubTask(this.projectId, this.taskId, title, parentId);
    this.subtaskInputVisible.set(null);
    this.subtaskInputs[parentId] = '';
    this.load();
  }

  protected addSubtask(): void {
    const title = this.newSubtask().trim();
    if (!title) return;
    this.taskService.addSubTask(this.projectId, this.taskId, title);
    this.newSubtask.set('');
    this.load();
  }

  protected toggleSubtask(id: string): void {
    this.taskService.toggleSubTask(this.projectId, this.taskId, id);
    this.load();
  }

  protected toggleSubtaskExpand(id: string): void {
    this.taskService.toggleSubTaskExpand(this.projectId, this.taskId, id);
    this.load();
  }

  protected deleteSubtask(id: string): void {
    this.taskService.deleteSubTask(this.projectId, this.taskId, id);
    this.load();
  }

  protected getSubtaskProgress(): number {
    return this.taskService.getSubtaskProgress(this.task());
  }

  // ── Comments ──
  protected addComment(): void {
    const text = this.newComment().trim();
    if (!text) return;
    this.taskService.addComment(this.projectId, this.taskId, text);
    this.newComment.set('');
    this.load();
  }

  protected deleteComment(commentId: string): void {
    this.dialog.confirm({
      message: 'Are you sure you want to delete this comment?',
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      danger: true,
      onConfirm: () => {
        this.taskService.deleteComment(this.projectId, this.taskId, commentId);
        this.load();
        this.dialog.success('Comment deleted.');
      }
    });
  }

  protected startEditComment(comment: any): void {
    this.editingCommentId.set(comment.id);
    this.editCommentText.set(comment.text);
  }

  protected saveEditComment(commentId: string): void {
    const text = this.editCommentText().trim();
    if (!text) return;
    this.taskService.updateComment(this.projectId, this.taskId, commentId, text);
    this.editingCommentId.set(null);
    this.editCommentText.set('');
    this.load();
  }

  protected cancelEditComment(): void {
    this.editingCommentId.set(null);
    this.editCommentText.set('');
  }

  // ── Time Tracking ──
  protected isTracking = computed(() => {
    return this.taskService.getActiveTimer()?.taskId === this.taskId;
  });

  protected trackingSeconds = signal(0);
  private trackingInterval: any;

  protected startTracking(): void {
    this.taskService.startTimer(this.projectId, this.taskId);
    this.startLocalInterval();
  }

  protected stopTracking(): void {
    this.taskService.stopTimer(this.projectId, this.taskId);
    this.stopLocalInterval();
    this.load();
  }

  private startLocalInterval(): void {
    this.stopLocalInterval();
    this.trackingSeconds.set(0);
    this.trackingInterval = setInterval(() => {
      const active = this.taskService.getActiveTimer();
      if (active && active.taskId === this.taskId) {
        this.trackingSeconds.set(Math.floor((Date.now() - active.startTime) / 1000));
      } else {
        this.stopLocalInterval();
      }
    }, 1000);
  }

  private stopLocalInterval(): void {
    if (this.trackingInterval) {
      clearInterval(this.trackingInterval);
      this.trackingInterval = null;
    }
  }

  protected logManualTime(): void {
    const h = this.manualHours();
    if (h > 0) {
      this.taskService.logTime(this.projectId, this.taskId, h * 60);
      this.manualHours.set(0);
      this.load();
    }
  }

  protected getTotalTime(): string {
    const t = this.task();
    if (!t) return '0h';
    const mins = this.taskService.getTotalTime(t);
    return this.taskService.formatDuration(mins) || '0m';
  }

  protected formatSeconds(s: number): string {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  }

  // ── File Upload ──
  protected async onFileSelect(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 512000) { this.dialog.error('File size cannot exceed 500KB.'); return; }
    await this.taskService.attachFile(this.projectId, this.taskId, file);
    this.load();
  }

  // ── Dependencies ──
  protected searchQuery = signal('');
  protected showDepDropdown = signal(false);

  protected blockingTasks = computed(() => {
    return this.board.getBlockingTasks(this.projectId, this.taskId);
  });

  protected blockedTasks = computed(() => {
    return this.board.getBlockedTasks(this.projectId, this.taskId);
  });

  protected searchTasksForDep(): Task[] {
    const q = this.searchQuery().toLowerCase().trim();
    const t = this.task();
    if (!t || !q) return [];
    const blockedBy = t.blockedBy || [];
    return this.allTasks().filter(at =>
      at.id !== this.taskId &&
      !blockedBy.includes(at.id) &&
      at.title.toLowerCase().includes(q)
    );
  }

  protected addDependency(depId: string): void {
    this.board.addDependency(this.projectId, this.taskId, depId);
    this.searchQuery.set('');
    this.showDepDropdown.set(false);
    this.load();
  }

  protected removeDependency(depId: string): void {
    this.board.removeDependency(this.projectId, this.taskId, depId);
    this.load();
  }

  protected hideDropdownAfterDelay(): void {
    setTimeout(() => this.showDepDropdown.set(false), 200);
  }

  protected isTaskDone(taskId: string): boolean {
    const t = this.allTasks().find(at => at.id === taskId);
    if (!t) return false;
    const cols = this.board.getColumns(this.projectId);
    const col = cols.find(c => c.id === t.columnId);
    return col?.name === 'Done';
  }

  protected getTimeAgo(ts: string): string {
    const diff = Date.now() - new Date(ts).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  }

  protected getMemberInitials(name: string): string {
    return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
  }
}
