import { Component, signal, computed, effect, inject, OnInit, OnDestroy, HostListener, ViewChild } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive, Router, NavigationEnd } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { filter } from 'rxjs/operators';
import { AuthService } from './core/services/auth.service';
import { ThemeService } from './core/services/theme.service';
import { RealtimeService } from './core/services/realtime.service';
import { KeyboardShortcutService } from './core/services/keyboard-shortcut.service';
import { WorkspaceService } from './core/services/workspace.service';
import { ProjectService } from './core/services/project.service';
import { SearchModalComponent } from './shared/components/search-modal/search-modal.component';
import { NotificationToastComponent } from './shared/components/notification-toast/notification-toast.component';
import { DialogHostComponent } from './shared/components/dialog-host/dialog-host.component';
import type { Workspace } from './shared/models/workspace.model';
import type { Project } from './shared/models/project.model';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive, FormsModule, SearchModalComponent, NotificationToastComponent, DialogHostComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App implements OnInit, OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  protected readonly theme = inject(ThemeService);
  private readonly realtime = inject(RealtimeService);
  protected readonly keyboard = inject(KeyboardShortcutService);
  protected readonly wsService = inject(WorkspaceService);
  protected readonly projectService = inject(ProjectService);

  protected readonly showShell = signal(false);
  protected readonly user = this.auth.currentUser;
  protected readonly activeWorkspaceId = signal<string | null>(null);
  protected readonly activeProjectId = signal<string | null>(null);

  protected readonly activeWorkspace = computed(() => {
    const id = this.activeWorkspaceId();
    return id ? this.wsService.getWorkspaceById(id) : undefined;
  });

  protected readonly activeProject = computed(() => {
    const id = this.activeProjectId();
    return id ? this.projectService.getProjectById(id) : undefined;
  });

  // Workspace dropdown
  protected readonly wsDropdownOpen = signal(false);
  protected readonly userWorkspaces = signal<Workspace[]>([]);
  protected readonly recentWorkspaces = computed(() => {
    return [...this.userWorkspaces()]
      .sort((a, b) => {
        const timeA = new Date(a.lastVisitedAt || a.updatedAt || a.createdAt).getTime();
        const timeB = new Date(b.lastVisitedAt || b.updatedAt || b.createdAt).getTime();
        return timeB - timeA;
      })
      .slice(0, 3);
  });

  // Projects list
  protected readonly sidebarProjects = computed(() => 
    this.projectService.projects().filter(p => p.isPinned)
  );

  // Create Project Modal
  protected readonly showCreateProject = signal(false);
  protected readonly editingProjectId = signal<string | null>(null);
  protected readonly isEditMode = computed(() => !!this.editingProjectId());
  protected readonly newProjectName = signal('');
  protected readonly newProjectDesc = signal('');
  protected readonly newProjectColor = signal('#135BEC');
  protected readonly newProjectStartDate = signal('');
  protected readonly newProjectEndDate = signal('');
  protected readonly newProjectIsPinned = signal(false);
  protected readonly projectColors = ['#135BEC', '#10b981', '#8b5cf6', '#f59e0b', '#ef4444', '#06b6d4'];
  protected readonly newProjectMembers = signal<{ userId: string, role: string }[]>([]);
  protected readonly newProjectStep = signal(1);

  protected readonly workspaceMembers = computed(() => {
    const members = this.getSelectedWorkspace()?.members || [];
    const currentUserId = this.user()?.id;
    return members.filter(m => m.userId !== currentUserId);
  });

  // Role Helpers
  protected hasWorkspaceRole(allowedRoles: string[]): boolean {
    const ws = this.wsService.activeWorkspace();
    const userId = this.user()?.id;
    if (!ws || !userId) return false;
    if (ws.ownerId === userId) return true;
    const role = ws.members.find(m => m.userId === userId)?.role;
    return role ? allowedRoles.includes(role) : false;
  }


  protected hasProjectRole(projectId: string, allowedRoles: string[]): boolean {
    const project = this.projectService.getProjectById(projectId);
    const userId = this.user()?.id;
    if (!project || !userId) return false;

    // Workspace-level admin always overrides
    if (this.hasWorkspaceRole(['Admin'])) return true;

    const role = project.members.find(m => m.userId === userId)?.role;
    return role ? allowedRoles.includes(role) : false;
  }

  // Project context menu
  protected readonly projectMenuOpen = signal<string | null>(null);
  protected readonly renamingProject = signal<string | null>(null);
  protected readonly renameProjectName = signal('');

  @ViewChild(SearchModalComponent) searchModal!: SearchModalComponent;

  ngOnInit(): void {
    this.theme.init();

    this.projectService.openCreateModal.subscribe(() => {
      this.openCreateProject();
    });

    this.projectService.openEditModal.subscribe((project) => {
      this.openEditProject(project);
    });

    if (isPlatformBrowser(this.platformId)) {
      this.realtime.startListening();
    }

    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd)
    ).subscribe(event => {
      const url = event.urlAfterRedirects;
      // Show shell on /workspaces now
      const hideShellRoutes = ['/auth'];
      this.showShell.set(!hideShellRoutes.some(r => url.startsWith(r)));

      const wsMatch = url.match(/\/workspace\/([^\/]+)/);
      const newWsId = wsMatch ? wsMatch[1] : null;
      this.activeWorkspaceId.set(newWsId);

      const projMatch = url.match(/\/projects\/([^\/]+)/);
      this.activeProjectId.set(projMatch ? projMatch[1] : null);

      // Sync workspace service when navigating
      if (newWsId) {
        const ws = this.wsService.getWorkspaceById(newWsId);
        if (ws) {
          this.wsService.setActiveWorkspace(ws);
        }
        this.refreshSidebarData();
      }
    });
  }

  ngOnDestroy(): void {
    this.realtime.stopListening();
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(e: KeyboardEvent): void {
    if (e.key === '?' && !this.isInputFocused()) {
      e.preventDefault();
      this.keyboard.toggleHelp();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocClick(e: Event): void {
    // Close dropdowns on outside click
    const target = e.target as HTMLElement;
    if (!target.closest('.ws-dropdown-container')) {
      this.wsDropdownOpen.set(false);
    }
    if (!target.closest('.project-item-wrapper')) {
      this.projectMenuOpen.set(null);
    }
  }

  private isInputFocused(): boolean {
    const tag = document.activeElement?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  // ── Sidebar Data ──
  protected refreshSidebarData(): void {
    this.userWorkspaces.set(this.wsService.getUserWorkspaces());
    // No need to manually set sidebarProjects, it's reactive
  }

  // ── Workspace Dropdown ──
  protected toggleWsDropdown(): void {
    this.refreshSidebarData();
    this.wsDropdownOpen.update(v => !v);
  }

  protected selectWorkspace(ws: Workspace): void {
    this.wsService.setActiveWorkspace(ws);
    this.activeWorkspaceId.set(ws.id);
    this.wsDropdownOpen.set(false);
    this.refreshSidebarData();
    this.router.navigate(['/workspace', ws.id, 'overview']);
  }

  protected getSelectedWorkspace(): Workspace | undefined {
    const id = this.activeWorkspaceId();
    if (!id) return undefined;
    return this.wsService.getWorkspaceById(id);
  }

  // ── Create Project Modal ──
  protected openCreateProject(): void {
    this.editingProjectId.set(null);
    this.newProjectName.set('');
    this.newProjectDesc.set('');
    this.newProjectColor.set('#135BEC');
    this.newProjectStartDate.set('');
    this.newProjectEndDate.set('');
    this.newProjectIsPinned.set(false);
    const user = this.auth.getCurrentUser();
    this.newProjectMembers.set(user ? [{ userId: user.id, role: 'ProjectLead' }] : []);
    this.newProjectStep.set(1);
    this.showCreateProject.set(true);
  }

  protected openEditProject(project: Project): void {
    this.editingProjectId.set(project.id);
    this.newProjectName.set(project.name);
    this.newProjectDesc.set(project.description || '');
    this.newProjectColor.set(project.color);
    this.newProjectStartDate.set(project.startDate?.split('T')[0] || '');
    this.newProjectEndDate.set(project.endDate?.split('T')[0] || '');
    this.newProjectIsPinned.set(project.isPinned || false);
    this.newProjectMembers.set(project.members.map(m => ({ userId: m.userId, role: m.role })));
    this.newProjectStep.set(1);
    this.showCreateProject.set(true);
  }

  protected nextStep(): void {
    if (this.newProjectStep() < 3) this.newProjectStep.update((v: number) => v + 1);
  }

  protected prevStep(): void {
    if (this.newProjectStep() > 1) this.newProjectStep.update((v: number) => v - 1);
  }

  protected toggleProjectMember(userId: string, role: string): void {
    const current = this.newProjectMembers();
    const idx = current.findIndex(m => m.userId === userId);
    if (idx !== -1) {
      this.newProjectMembers.set(current.filter(m => m.userId !== userId));
    } else {
      this.newProjectMembers.set([...current, { userId, role }]);
    }
  }

  protected setProjectMemberRole(userId: string, role: string): void {
    const current = this.newProjectMembers();
    this.newProjectMembers.set(current.map(m => m.userId === userId ? { ...m, role } : m));
  }

  protected isMemberSelected(userId: string): boolean {
    return this.newProjectMembers().some(m => m.userId === userId);
  }

  protected getMemberRole(userId: string): string {
    return this.newProjectMembers().find(m => m.userId === userId)?.role || 'Developer';
  }

  protected closeCreateProject(): void {
    this.showCreateProject.set(false);
  }

  protected createProject(): void {
    const name = this.newProjectName().trim();
    if (!name) return;
    const wsId = this.activeWorkspaceId() || this.wsService.activeWorkspace()?.id;
    if (!wsId) return;

    // Ensure workspace is active
    const ws = this.wsService.getWorkspaceById(wsId);
    if (ws) this.wsService.setActiveWorkspace(ws);

    if (this.isEditMode()) {
      const id = this.editingProjectId()!;
      this.projectService.updateProject(id, {
        name,
        description: this.newProjectDesc(),
        color: this.newProjectColor(),
        startDate: this.newProjectStartDate(),
        endDate: this.newProjectEndDate(),
        isPinned: this.newProjectIsPinned(),
        members: this.newProjectMembers().map(m => {
          const wsMember = ws?.members.find(wm => wm.userId === m.userId);
          return {
            userId: m.userId,
            name: wsMember?.name ?? 'Unknown',
            avatarColor: wsMember?.avatarColor ?? '#6b7280',
            role: m.role
          };
        })
      });
      this.refreshSidebarData();
    } else {
      const project = this.projectService.createProject({
        name,
        description: this.newProjectDesc(),
        emoji: '📋',
        color: this.newProjectColor(),
        startDate: this.newProjectStartDate(),
        endDate: this.newProjectEndDate(),
        isPinned: this.newProjectIsPinned(),
        members: this.newProjectMembers()
      });
      const targetWsId = wsId || this.wsService.activeWorkspace()?.id;
      if (targetWsId) {
        this.router.navigate(['/workspace', targetWsId, 'projects', project.id, 'tasks']);
      }

    }

    this.showCreateProject.set(false);
    this.refreshSidebarData();
  }

  // ── Project Context Menu ──
  protected toggleProjectMenu(e: Event, projectId: string): void {
    e.stopPropagation();
    this.projectMenuOpen.set(this.projectMenuOpen() === projectId ? null : projectId);
  }

  protected startRenameProject(project: Project): void {
    this.renamingProject.set(project.id);
    this.renameProjectName.set(project.name);
    this.projectMenuOpen.set(null);
  }

  protected saveRenameProject(projectId: string): void {
    const name = this.renameProjectName().trim();
    if (name) {
      this.projectService.updateProject(projectId, { name });
      this.refreshSidebarData();
    }
    this.renamingProject.set(null);
  }

  protected deleteProject(projectId: string): void {
    this.projectService.deleteProject(projectId);
    this.projectMenuOpen.set(null);
    this.refreshSidebarData();

    // If we just deleted the active project, go to projects list
    if (this.activeProjectId() === projectId) {
      const wsId = this.activeWorkspaceId();
      if (wsId) this.router.navigate(['/workspace', wsId, 'overview']);
    }
  }

  protected unpinProject(projectId: string): void {
    this.projectService.updateProject(projectId, { isPinned: false });
    this.projectMenuOpen.set(null);
    this.refreshSidebarData();
  }

  // ── Navigation ──
  protected navigateToProject(project: Project): void {
    const wsId = this.activeWorkspaceId();
    if (wsId) {
      this.router.navigate(['/workspace', wsId, 'projects', project.id]);
    }
  }

  protected toggleTheme(): void { this.theme.toggle(); }
  protected logout(): void { this.auth.logout(); this.realtime.stopListening(); }

  protected getInitials(name: string | undefined): string {
    if (!name) return '?';
    return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
  }
}
