import { Component, inject, signal, computed, OnInit, OnDestroy, effect, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { WorkspaceService } from '../../core/services/workspace.service';
import { ProjectService } from '../../core/services/project.service';
import { BoardService } from '../../core/services/board.service';
import { AuthService } from '../../core/services/auth.service';
import { DialogService } from '../../core/services/dialog.service';
import { Project } from '../../shared/models/project.model';

@Component({
  selector: 'app-overview',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  templateUrl: './overview.component.html',
  styleUrl: './overview.component.scss',
})
export class OverviewComponent implements OnInit, OnDestroy {
  private readonly workspaceService = inject(WorkspaceService);
  private readonly projectService = inject(ProjectService);
  private readonly boardService = inject(BoardService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(DialogService);
  private paramSub?: Subscription;

  protected readonly activeWorkspace = this.workspaceService.activeWorkspace;
  protected readonly currentUser = this.auth.currentUser;
  protected readonly projects = this.projectService.projects;

  // Sorting & Filtering
  protected readonly searchText = signal('');
  protected readonly statusFilter = signal('All');
  protected readonly sortBy = signal<'Deadline' | 'Progress' | 'Alphabetical'>('Deadline');
  protected readonly sortDirection = signal<'asc' | 'desc'>('asc');
  protected readonly isSortMenuOpen = signal(false);
  protected readonly isFilterMenuOpen = signal(false);

  // Pagination (Projects)
  protected readonly currentPage = signal(1);
  protected readonly itemsPerPage = signal(6);

  // Members Paging & Search
  protected readonly memberSearchText = signal('');
  protected readonly memberCurrentPage = signal(1);
  protected readonly memberItemsPerPage = signal(5);

  protected readonly filteredMembers = computed(() => {
    const ws = this.activeWorkspace();
    const search = this.memberSearchText().toLowerCase();
    if (!ws) return [];
    
    let list = ws.members;
    if (search) {
      list = list.filter(m => 
        m.name.toLowerCase().includes(search) || 
        m.email.toLowerCase().includes(search)
      );
    }
    return list;
  });

  protected readonly paginatedMembers = computed(() => {
    const start = (this.memberCurrentPage() - 1) * this.memberItemsPerPage();
    const end = start + this.memberItemsPerPage();
    return this.filteredMembers().slice(start, end);
  });

  protected readonly memberTotalPages = computed(() => 
    Math.ceil(this.filteredMembers().length / this.memberItemsPerPage()) || 1
  );

  protected readonly filteredProjects = computed(() => {
    const search = this.searchText().toLowerCase();
    const status = this.statusFilter();
    let list = this.projects();

    // Search filter
    if (search) {
      list = list.filter((p: Project) => 
        p.name.toLowerCase().includes(search) || 
        p.description?.toLowerCase().includes(search)
      );
    }

    // Status filter
    if (status !== 'All') {
      list = list.filter((p: Project) => this.getStatusBadge(p).text === status);
    }

    return list;
  });

  protected readonly sortedProjects = computed(() => {
    let list = [...this.filteredProjects()];
    const sort = this.sortBy();
    const dir = this.sortDirection();

    list.sort((a, b) => {
      let comparison = 0;

      if (sort === 'Alphabetical') {
        comparison = a.name.localeCompare(b.name);
      } 
      else if (sort === 'Deadline') {
        const dateA = a.endDate ? new Date(a.endDate).getTime() : Infinity;
        const dateB = b.endDate ? new Date(b.endDate).getTime() : Infinity;
        comparison = dateA - dateB;
      }
      else if (sort === 'Progress') {
        comparison = this.getProgress(a) - this.getProgress(b);
      }

      return dir === 'asc' ? comparison : -comparison;
    });

    return list;
  });

  protected readonly paginatedProjects = computed(() => {
    const start = (this.currentPage() - 1) * this.itemsPerPage();
    const end = start + this.itemsPerPage();
    return this.sortedProjects().slice(start, end);
  });

  protected readonly totalPages = computed(() => 
    Math.ceil(this.sortedProjects().length / this.itemsPerPage()) || 1
  );

  protected readonly pageNumbers = computed(() => {
    const total = this.totalPages();
    const current = this.currentPage();
    const maxVisible = 3;

    let start = Math.max(1, current - Math.floor(maxVisible / 2));
    let end = Math.min(total, start + maxVisible - 1);

    if (end - start + 1 < maxVisible) {
      start = Math.max(1, end - maxVisible + 1);
    }

    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  });

  // Invite Modal
  protected readonly showInviteModal = signal(false);
  protected readonly inviteEmail = signal('');
  protected readonly generatedCode = signal('');

  constructor() {
    // Reset pagination when workspace or filters change
    effect(() => {
      this.activeWorkspace();
      this.searchText();
      this.statusFilter();
      this.sortBy();
      untracked(() => this.currentPage.set(1));
    });

    effect(() => {
      this.memberSearchText();
      untracked(() => this.memberCurrentPage.set(1));
    });
  }

  protected readonly isAdminOrLead = computed(() => {
    const ws = this.activeWorkspace();
    const userId = this.currentUser()?.id;
    if (!ws || !userId) return false;
    // Workspace owner always has full access
    if (ws.ownerId === userId) return true;
    const role = ws.members.find(m => m.userId === userId)?.role;
    return role === 'Admin' || role === 'ProjectLead';
  });

  protected canManageProject(project: Project): boolean {
    const userId = this.currentUser()?.id;
    if (!userId) return false;
    if (this.isAdminOrLead()) return true;
    
    const pMember = project.members.find(m => m.userId === userId);
    return pMember?.role === 'ProjectLead' || pMember?.role === 'Admin';
  }


  ngOnInit(): void {
    // Listen for workspaceId param changes to refresh data when switching workspaces
    this.paramSub = this.route.parent?.params.subscribe(params => {
      const wsId = params['workspaceId'];
      if (wsId) {
        const ws = this.workspaceService.getWorkspaceById(wsId);
        if (ws) {
          this.workspaceService.setActiveWorkspace(ws);
          this.loadData(wsId);
        } else {
          this.router.navigate(['/workspaces']);
        }
      } else if (!this.activeWorkspace()) {
        this.router.navigate(['/workspaces']);
      } else {
        this.loadData(this.activeWorkspace()!.id);
      }
    });

    // Fallback if no parent params (direct access)
    if (!this.route.parent) {
      if (!this.activeWorkspace()) {
        this.router.navigate(['/workspaces']);
        return;
      }
      this.loadData(this.activeWorkspace()!.id);
    }
  }

  ngOnDestroy(): void {
    this.paramSub?.unsubscribe();
  }

  private loadData(workspaceId: string): void {
    const ws = this.workspaceService.getWorkspaceById(workspaceId);
    if (ws) this.workspaceService.setActiveWorkspace(ws);
  }

  protected removeMember(userId: string): void {
    const ws = this.activeWorkspace();
    if (!ws) return;
    this.dialog.confirm({
      message: 'Are you sure you want to remove this member?',
      confirmLabel: 'Remove Member',
      danger: true,
      onConfirm: () => {
        this.workspaceService.removeMember(ws.id, userId);
        this.loadData(ws.id);
      }
    });
  }

  protected openInviteModal(): void {
    this.inviteEmail.set('');
    this.generatedCode.set('');
    this.showInviteModal.set(true);
  }

  protected closeInviteModal(): void {
    this.showInviteModal.set(false);
  }

  protected generateInviteCode(): void {
    const ws = this.activeWorkspace();
    if (!ws) return;
    const invite = this.workspaceService.generateInviteCode(ws.id);
    this.generatedCode.set(invite.code);
  }

  protected getInitials(name: string): string {
    return name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
  }

  protected getProgress(project: Project): number {
    // Access the signal to trigger reactivity
    this.boardService.tasksChanged();
    
    const tasks = this.boardService.getTasks(project.id);
    if (!tasks || tasks.length === 0) return 0;
    const completed = tasks.filter((t: any) => t.status === 'done').length;
    return Math.round((completed / tasks.length) * 100);
  }

  protected getStatusBadge(project: Project): { text: string, class: string } {
    const now = new Date();
    const startDate = project.startDate ? new Date(project.startDate) : null;
    const endDate = project.endDate ? new Date(project.endDate) : null;

    if (endDate && now > endDate) {
      return { text: 'Delayed', class: 'status-delayed' };
    }

    if (startDate && now < startDate) {
      return { text: 'Upcoming', class: 'status-upcoming' };
    }

    return { text: 'In Progress', class: 'status-in-progress' };
  }

  protected getProjectUserRole(project: Project): string {
    const userId = this.currentUser()?.id;
    const ws = this.activeWorkspace();
    
    // Workspace owner is effectively Admin in all projects
    if (ws && ws.ownerId === userId) return 'Admin';
    
    const member = project.members?.find(m => m.userId === userId);
    return member?.role || 'Viewer';
  }

  protected getRoleBadgeClass(role: string): string {
    switch (role) {
      case 'Admin': return 'badge-admin';
      case 'ProjectLead': return 'badge-lead';
      case 'Developer': return 'badge-dev';
      case 'Viewer': return 'badge-viewer';
      default: return 'badge-viewer';
    }
  }

  protected getRoleLabel(role: string): string {
    switch (role) {
      case 'Admin': return 'Admin';
      case 'ProjectLead': return 'Project Lead';
      case 'Developer': return 'Developer';
      case 'Viewer': return 'Viewer';
      default: return role;
    }
  }

  protected editProject(project: Project, event: Event): void {
    event.stopPropagation();
    this.projectService.openEditModal.next(project);
  }

  protected deleteProject(id: string, event: Event): void {
    event.stopPropagation();
    const ws = this.activeWorkspace();
    if (!ws) return;

    this.dialog.confirm({
      message: 'Are you sure you want to delete this project? All tasks and data will be permanently removed.',
      confirmLabel: 'Delete Project',
      danger: true,
      onConfirm: () => {
        this.projectService.deleteProject(id);
        this.loadData(ws.id);
      }
    });
  }

  protected setPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) {
      this.currentPage.set(page);
    }
  }

  protected nextPage(): void {
    if (this.currentPage() < this.totalPages()) {
      this.currentPage.update(p => p + 1);
    }
  }

  protected prevPage(): void {
    if (this.currentPage() > 1) {
      this.currentPage.update(p => p - 1);
    }
  }

  protected firstPage(): void {
    this.currentPage.set(1);
  }

  protected lastPage(): void {
    this.currentPage.set(this.totalPages());
  }

  // Member Pagination Methods
  protected setMemberPage(page: number): void {
    if (page >= 1 && page <= this.memberTotalPages()) {
      this.memberCurrentPage.set(page);
    }
  }

  protected nextMemberPage(): void {
    if (this.memberCurrentPage() < this.memberTotalPages()) {
      this.memberCurrentPage.update(p => p + 1);
    }
  }

  protected prevMemberPage(): void {
    if (this.memberCurrentPage() > 1) {
      this.memberCurrentPage.update(p => p - 1);
    }
  }

  protected openCreateProject(): void {
    this.projectService.openCreateModal.next();
  }

  protected setStatusFilter(status: string): void {
    this.statusFilter.set(status);
  }

  protected setSortBy(sort: 'Deadline' | 'Progress' | 'Alphabetical'): void {
    if (this.sortBy() === sort) {
      this.sortDirection.update(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      this.sortBy.set(sort);
      this.sortDirection.set('asc');
    }
    this.isSortMenuOpen.set(false);
  }

  protected toggleSortMenu(): void {
    this.isSortMenuOpen.update(v => !v);
    this.isFilterMenuOpen.set(false);
  }

  protected toggleFilterMenu(): void {
    this.isFilterMenuOpen.update(v => !v);
    this.isSortMenuOpen.set(false);
  }
}
