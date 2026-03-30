import { Component, inject, signal, computed, OnInit, effect, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../core/services/auth.service';
import { WorkspaceService } from '../../../core/services/workspace.service';
import { NotificationService } from '../../../core/services/notification.service';
import { DialogService } from '../../../core/services/dialog.service';
import type { Workspace } from '../../../shared/models/workspace.model';

@Component({
  selector: 'app-workspace-list',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './workspace-list.component.html',
  styleUrl: './workspace-list.component.scss'
})
export class WorkspaceListComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly workspaceService = inject(WorkspaceService);
  private readonly router = inject(Router);
  private readonly notifications = inject(NotificationService);
  private readonly dialog = inject(DialogService);

  protected readonly user = this.auth.currentUser;
  protected readonly inviteCode = signal('');
  protected readonly inviteError = signal('');
  protected readonly viewMode = signal<'grid' | 'list'>('grid');

  protected readonly workspaces = signal<Workspace[]>([]);

  // Search & Sort
  protected readonly searchQuery = signal('');
  protected readonly industryFilter = signal<string>('all');
  protected readonly sortOption = signal<'name-asc' | 'name-desc' | 'newest' | 'oldest'>('newest');
  protected readonly isSortMenuOpen = signal(false);
  protected readonly isFilterMenuOpen = signal(false);

  protected readonly allIndustries = computed(() => {
    const industries = this.workspaces()
      .map(ws => ws.industry)
      .filter((industry): industry is string => !!industry);
    return ['all', ...new Set(industries)];
  });

  protected readonly filteredWorkspaces = computed(() => {
    let list = [...this.workspaces()];
    const query = this.searchQuery().toLowerCase().trim();
    const industry = this.industryFilter();

    // 1. Filter by Search
    if (query) {
      list = list.filter(ws =>
        ws.name.toLowerCase().includes(query) ||
        (ws.description || '').toLowerCase().includes(query)
      );
    }

    // 2. Filter by Industry
    if (industry !== 'all') {
      list = list.filter(ws => ws.industry === industry);
    }

    // 3. Sort
    list.sort((a, b) => {
      switch (this.sortOption()) {
        case 'name-asc':
          return a.name.localeCompare(b.name);
        case 'name-desc':
          return b.name.localeCompare(a.name);
        case 'newest':
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        case 'oldest':
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        default:
          return 0;
      }
    });

    return list;
  });

  // Pagination
  protected readonly currentPage = signal(1);
  protected readonly itemsPerPage = signal(4);

  constructor() {
    // Reset page when search, sort or filter changes
    effect(() => {
      this.searchQuery();
      this.industryFilter();
      this.sortOption();
      untracked(() => this.currentPage.set(1));
    });
  }

  protected readonly paginatedWorkspaces = computed(() => {
    const start = (this.currentPage() - 1) * this.itemsPerPage();
    const end = start + this.itemsPerPage();
    return this.filteredWorkspaces().slice(start, end);
  });

  protected readonly totalPages = computed(() =>
    Math.ceil(this.filteredWorkspaces().length / this.itemsPerPage())
  );

  protected readonly pageNumbers = computed(() => {
    const total = this.totalPages();
    const current = this.currentPage();
    const maxVisible = 3; // Show 3 pages as requested

    let start = Math.max(1, current - Math.floor(maxVisible / 2));
    let end = Math.min(total, start + maxVisible - 1);

    if (end - start + 1 < maxVisible) {
      start = Math.max(1, end - maxVisible + 1);
    }

    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  });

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

  ngOnInit(): void {
    this.loadWorkspaces();
  }

  protected loadWorkspaces(): void {
    this.workspaces.set(this.workspaceService.getUserWorkspaces());
  }

  protected selectWorkspace(workspace: Workspace): void {
    this.workspaceService.setActiveWorkspace(workspace);
    this.router.navigate(['/workspace', workspace.id, 'overview']);
  }

  protected editWorkspace(event: Event, workspace: Workspace): void {
    event.stopPropagation();
    this.router.navigate(['/workspaces/edit', workspace.id]);
  }

  protected deleteWorkspace(event: Event, workspaceId: string): void {
    event.stopPropagation();
    this.dialog.confirm({
      message: 'Are you sure you want to delete this workspace? This action cannot be undone and all projects within it will be lost.',
      confirmLabel: 'Delete Workspace',
      danger: true,
      onConfirm: () => {
        this.workspaceService.deleteWorkspace(workspaceId);
        this.notifications.success('Workspace deleted successfully.');
        this.loadWorkspaces();
      }
    });
  }

  protected joinWorkspace(): void {
    const code = this.inviteCode().trim();
    if (!code) return;

    const result = this.workspaceService.acceptInvite(code);
    if (result.success) {
      this.inviteCode.set('');
      this.inviteError.set('');
      this.loadWorkspaces();
    } else {
      this.inviteError.set(result.error ?? 'Hata oluştu.');
    }
  }

  protected getInitials(name: string): string {
    return name?.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2) || '';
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
      case 'ProjectLead': return 'Owner';
      case 'Developer': return 'Member';
      case 'Viewer': return 'Viewer';
      default: return role;
    }
  }

  protected getTimeAgo(dateStr: string): string {
    const diff = Date.now() - new Date(dateStr).getTime();
    const hours = Math.floor(diff / 3600000);
    if (hours < 1) return 'Just now';
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  }

  protected getIndustryColor(industry?: string): string {
    if (!industry) return 'var(--text-tertiary)';
    const colors: { [key: string]: string } = {
      'Technology & Software': '#3b82f6', // Blue
      'Marketing & Advertising': '#ec4899', // Pink
      'Design & Creative': '#8b5cf6', // Violet
      'Finance & Banking': '#10b981', // Emerald
      'Education & E-learning': '#f59e0b', // Amber
      'Healthcare & Medical': '#ef4444', // Red
      'Real Estate': '#06b6d4', // Cyan
      'E-commerce': '#f97316', // Orange
    };
    return colors[industry] || '#6366f1'; // Default Indigo
  }

  protected getIndustryBackground(industry?: string): string {
    const color = this.getIndustryColor(industry);
    // If it's a hex color, add 12% opacity (1f)
    if (color.startsWith('#')) {
      return color + '1f';
    }
    return 'rgba(148, 163, 184, 0.12)'; // Fallback for variables
  }

  protected getUserRole(workspace: Workspace): string {
    const userId = this.user()?.id;
    if (!userId) return 'Viewer';
    if (workspace.ownerId === userId) return 'Admin';
    const member = workspace.members.find(m => m.userId === userId);
    return member?.role ?? 'Viewer';
  }

  protected toggleSortMenu(): void {
    this.isSortMenuOpen.update(v => !v);
    this.isFilterMenuOpen.set(false);
  }

  protected toggleFilterMenu(): void {
    this.isFilterMenuOpen.update(v => !v);
    this.isSortMenuOpen.set(false);
  }

  protected setSortOption(option: 'name-asc' | 'name-desc' | 'newest' | 'oldest'): void {
    this.sortOption.set(option);
    this.isSortMenuOpen.set(false);
  }

  protected setIndustryFilter(industry: string): void {
    this.industryFilter.set(industry);
    this.isFilterMenuOpen.set(false);
  }
}
