import { Component, inject, signal, OnInit, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { WorkspaceService } from '../../core/services/workspace.service';
import { ProjectService } from '../../core/services/project.service';
import { AuthService } from '../../core/services/auth.service';
import { DialogService } from '../../core/services/dialog.service';

import { Role } from '../../shared/models/user.model';
import type { WorkspaceMember } from '../../shared/models/workspace.model';
import { Subscription } from 'rxjs';

interface MemberDisplay extends WorkspaceMember {
  status: 'Active' | 'Invited' | 'Offline';
  lastActive: string;
}

@Component({
  selector: 'app-members',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule],
  templateUrl: './members.component.html',
  styleUrl: './members.component.scss',
})
export class MembersComponent implements OnInit {
  private readonly workspaceService = inject(WorkspaceService);
  private readonly projectService = inject(ProjectService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly dialog = inject(DialogService);

  protected readonly activeWorkspace = this.workspaceService.activeWorkspace;
  protected readonly currentUser = this.auth.currentUser;
  
  protected readonly projectId = signal<string | null>(null);
  private paramSub?: Subscription;

  protected readonly activeProject = computed(() => {
    const id = this.projectId();
    const projects = this.projectService.projects();
    return id ? projects.find(p => p.id === id) : undefined;
  });

  protected readonly hasWorkspaceAdmin = computed(() => {
    const ws = this.activeWorkspace();
    const userId = this.currentUser()?.id;
    if (!ws || !userId) return false;
    return ws.members.find(m => m.userId === userId)?.role === Role.Admin;
  });

  protected readonly canRemoveMember = computed(() => {
    if (this.hasWorkspaceAdmin()) return true;
    
    const project = this.activeProject();
    const userId = this.currentUser()?.id;
    if (!project || !userId) return false;
    
    const role = project.members.find(m => m.userId === userId)?.role;
    return role === 'ProjectLead';
  });

  protected readonly canChangeRole = computed(() => {
    return this.canRemoveMember();
  });

  protected readonly canInvite = computed(() => {
    return this.canRemoveMember();
  });

  protected readonly searchQuery = signal('');
  protected readonly roleFilter = signal('All Roles');
  protected readonly statusFilter = signal('All Status');
  protected readonly timeRefreshTrigger = signal(0);
  private refreshInterval?: any;

  // Pagination
  protected readonly currentPage = signal(1);
  protected readonly itemsPerPage = signal(10);

    protected readonly editingMemberId = signal<string | null>(null);
    protected readonly temporaryRole = signal<string>('');
    protected readonly showInviteModal = signal(false);
    protected readonly modalSearchQuery = signal('');
    protected readonly modalMemberRoles = signal<Record<string, string>>({});

    protected readonly inviteForm = this.fb.nonNullable.group({
        selectedUserId: ['']
    });

    protected readonly availableRoles = ['ProjectLead', 'Developer', 'Viewer'];

    protected startEditingRole(member: MemberDisplay): void {
        this.editingMemberId.set(member.userId);
        this.temporaryRole.set(member.role);
    }

    protected cancelEditingRole(): void {
        this.editingMemberId.set(null);
        this.temporaryRole.set('');
    }

    protected saveRole(member: MemberDisplay): void {
        const pid = this.projectId();
        const newRole = this.temporaryRole();
        if (pid && newRole && newRole !== member.role) {
            this.projectService.updateProjectMemberRole(pid, member.userId, newRole);
            this.dialog.success('Member role updated successfully.');
        }
        this.cancelEditingRole();
    }

  protected readonly members = computed<MemberDisplay[]>(() => {
    const project = this.activeProject();
    const ws = this.activeWorkspace();
    const allUsers = this.auth.users();
    // Dependency on refresh trigger for time labels
    this.timeRefreshTrigger();

    if (!project || !ws) return [];
    
    return project.members.map(m => {
      const wsMember = ws.members.find(wm => wm.userId === m.userId);
      const user = allUsers.find(u => u.id === m.userId);
      
      const lastActiveAt = user?.lastActiveAt;
      const statusInfo = this.calculateStatus(lastActiveAt);

      return {
        ...m,
        email: wsMember?.email ?? '',
        joinedAt: wsMember?.joinedAt ?? new Date().toISOString(),
        role: m.role as Role,
        status: statusInfo.status,
        lastActive: statusInfo.label
      } as MemberDisplay;
    });
  });

  private calculateStatus(lastActiveAt?: string): { status: MemberDisplay['status'], label: string } {
    if (!lastActiveAt) return { status: 'Offline', label: 'Never' };
    
    const now = new Date();
    const activeDate = new Date(lastActiveAt);
    const diffMs = now.getTime() - activeDate.getTime();
    const diffMins = Math.floor(diffMs / 60000);

    if (diffMins < 2) {
      return { status: 'Active', label: 'Just now' };
    }

    if (diffMins < 60) {
      return { status: 'Offline', label: `${diffMins}m ago` };
    }

    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) {
      return { status: 'Offline', label: `${diffHours}h ago` };
    }

    const diffDays = Math.floor(diffHours / 24);
    return { status: 'Offline', label: `${diffDays}d ago` };
  }

  protected readonly filteredMembers = computed(() => {
    let result = this.members();

    const q = this.searchQuery().toLowerCase();
    if (q) {
      result = result.filter(m => m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q));
    }

    if (this.roleFilter() !== 'All Roles') {
      result = result.filter(m => m.role === this.roleFilter());
    }

    if (this.statusFilter() !== 'All Status') {
      result = result.filter(m => m.status === this.statusFilter());
    }

    return result;
  });

  protected readonly paginatedMembers = computed(() => {
    const start = (this.currentPage() - 1) * this.itemsPerPage();
    const end = start + this.itemsPerPage();
    return this.filteredMembers().slice(start, end);
  });

  protected readonly totalPages = computed(() =>
    Math.ceil(this.filteredMembers().length / this.itemsPerPage()) || 1
  );

  protected readonly availableWorkspaceMembers = computed(() => {
    const ws = this.activeWorkspace();
    const project = this.activeProject();
    if (!ws || !project) return [];
    
    const projectUserIds = new Set(project.members.map(m => m.userId));
    return ws.members.filter(m => !projectUserIds.has(m.userId));
  });

  protected readonly filteredWorkspaceMembers = computed(() => {
    const members = this.availableWorkspaceMembers();
    const q = this.modalSearchQuery().toLowerCase();
    
    // Initialize default roles for new members in the list
    const currentRoles = this.modalMemberRoles();
    let updated = false;
    members.forEach(m => {
      if (!currentRoles[m.userId]) {
        currentRoles[m.userId] = 'Developer';
        updated = true;
      }
    });
    if (updated) this.modalMemberRoles.set({...currentRoles});

    if (!q) return members;
    return members.filter(m => 
      m.name.toLowerCase().includes(q) || 
      m.email.toLowerCase().includes(q)
    );
  });

  private lastActivityUpdate = 0;

  ngOnInit(): void {
    this.paramSub = this.route.params.subscribe(params => {
      this.projectId.set(params['projectId']);
      this.currentPage.set(1);
    });

    // Update current user activity immediately
    this.auth.updateUserActivity();
    this.lastActivityUpdate = Date.now();

    // Refresh time relative strings every 10 seconds for more instant feedback
    this.refreshInterval = setInterval(() => {
      this.timeRefreshTrigger.update(n => n + 1);
    }, 10000);

    // Track activity on interactions
    window.addEventListener('mousedown', this.onInteraction);
    window.addEventListener('keypress', this.onInteraction);
  }

  private onInteraction = () => {
    const now = Date.now();
    // Throttle activity updates to once every 1 minute
    if (now - this.lastActivityUpdate > 60000) {
      this.auth.updateUserActivity();
      this.lastActivityUpdate = now;
    }
  };

  ngOnDestroy(): void {
    this.paramSub?.unsubscribe();
    if (this.refreshInterval) {
      clearInterval(this.refreshInterval);
    }
    window.removeEventListener('mousedown', this.onInteraction);
    window.removeEventListener('keypress', this.onInteraction);
  }

  protected setPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) {
      this.currentPage.set(page);
    }
  }

  protected next() : void {
    if(this.currentPage() < this.totalPages()){
      this.currentPage.update(p => p + 1);
    }
  }

  protected prev() : void {
    if(this.currentPage() > 1){
      this.currentPage.update(p => p - 1);
    }
  }

  protected getInitials(name: string): string {
    return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
  }

  protected getRoleLabel(role: string): string {
    switch (role) {
      case 'ProjectLead': return 'Project Lead';
      default: return role;
    }
  }

  protected updateRole(member: MemberDisplay, newRole: string): void {
    const pid = this.projectId();
    if (pid) {
      this.projectService.updateProjectMemberRole(pid, member.userId, newRole);
    }
  }

  protected removeMember(userId: string): void {
    const pid = this.projectId();
    if (pid) {
      this.dialog.confirm({
        message: 'Are you sure you want to remove this member from the project?',
        confirmLabel: 'Remove',
        cancelLabel: 'Cancel',
        danger: true,
        onConfirm: () => {
          this.projectService.removeMemberFromProject(pid, userId);
          this.dialog.success('Member removed from project.');
        }
      });
    }
  }

  protected openInviteModal(): void {
    this.inviteForm.reset({ selectedUserId: '' });
    this.modalSearchQuery.set('');
    this.modalMemberRoles.set({});
    this.showInviteModal.set(true);
  }

  protected closeInviteModal(): void {
    this.showInviteModal.set(false);
  }

  protected updateModalMemberRole(userId: string, role: string): void {
    this.modalMemberRoles.update(roles => ({
      ...roles,
      [userId]: role
    }));
  }

  protected addMemberToProject(): void {
    const pid = this.projectId();
    const selectedUserId = this.inviteForm.get('selectedUserId')?.value;
    const role = selectedUserId ? this.modalMemberRoles()[selectedUserId] : 'Developer';
    const ws = this.activeWorkspace();
    
    if (pid && selectedUserId && ws) {
      const wsMember = ws.members.find(m => m.userId === selectedUserId);
      if (wsMember) {
        this.projectService.addMember(pid, {
          userId: wsMember.userId,
          name: wsMember.name,
          avatarColor: wsMember.avatarColor,
          role: role
        });
        this.closeInviteModal();
        this.dialog.success('Member added to project.');
      }
    }
  }

  protected readonly Math = Math;
}

