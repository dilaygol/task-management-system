import { Injectable, inject, signal, computed, effect } from '@angular/core';
import { Subject } from 'rxjs';
import { StorageService } from './storage.service';
import { AuthService } from './auth.service';
import { WorkspaceService } from './workspace.service';
import { Role } from '../../shared/models/user.model';
import type { Project, ProjectMember } from '../../shared/models/project.model';

@Injectable({ providedIn: 'root' })
export class ProjectService {
    private readonly storage = inject(StorageService);
    private readonly auth = inject(AuthService);
    private readonly ws = inject(WorkspaceService);

    public readonly openCreateModal = new Subject<void>();
    public readonly openEditModal = new Subject<Project>();

    private readonly _projects = signal<Project[]>([]);
    public readonly projects = this._projects.asReadonly();

    constructor() {
        // Automatically refresh projects whenever the active workspace changes
        effect(() => {
            this.ws.activeWorkspace();
            this.refresh();
        });
    }

    public refresh(): void {
        const workspace = this.ws.activeWorkspace();
        if (workspace) {
            this._projects.set(this.getFilteredProjects());
        } else {
            this._projects.set([]);
        }
    }

    private getStorageKey(): string {
        const workspace = this.ws.activeWorkspace();
        return workspace ? `${workspace.id}_projects` : 'projects';
    }

    createProject(data: {
        name: string;
        description: string;
        emoji: string;
        color: string;
        startDate: string;
        endDate: string;
        members: { userId: string; role: string }[];
        isPinned: boolean;
    }): Project {
        const user = this.auth.getCurrentUser()!;
        const workspace = this.ws.activeWorkspace()!;
        const now = new Date().toISOString();

        // Permission check: only Admin, ProjectLead, or workspace owner can create projects
        const wsRole = workspace.members.find(m => m.userId === user.id)?.role;
        const isOwner = workspace.ownerId === user.id;
        if (!isOwner && wsRole !== 'Admin' && wsRole !== 'ProjectLead') {
            throw new Error('You do not have permission to create projects.');
        }


        // Üyeleri workspace member listesinden bul
        const members: ProjectMember[] = data.members.map(m => {
            const wsMember = workspace.members.find(wm => wm.userId === m.userId);
            return {
                userId: m.userId,
                name: wsMember?.name ?? 'Unknown',
                avatarColor: wsMember?.avatarColor ?? '#6b7280',
                role: m.role || wsMember?.role || 'Developer'
            };
        });

        // Oluşturan kişiyi de ekle (yoksa)
        if (!members.some(m => m.userId === user.id)) {
            members.unshift({
                userId: user.id,
                name: user.name,
                avatarColor: user.avatarColor,
                role: 'ProjectLead'
            });
        }

        const project: Project = {
            id: crypto.randomUUID(),
            workspaceId: workspace.id,
            name: data.name,
            description: data.description,
            emoji: data.emoji,
            color: data.color,
            status: 'planning',
            progress: 0,
            startDate: data.startDate,
            endDate: data.endDate,
            members,
            isPinned: data.isPinned,
            createdAt: now,
            updatedAt: now
        };

        const projects = this.getProjects();
        projects.push(project);
        this.storage.set(this.getStorageKey(), projects);
        this.refresh();

        return project;
    }

    getProjects(): Project[] {
        return this.storage.get<Project[]>(this.getStorageKey()) ?? [];
    }

    getFilteredProjects(): Project[] {
        const user = this.auth.getCurrentUser();
        const ws = this.ws.activeWorkspace();
        if (!user || !ws) return [];

        const projects = this.getProjects().filter(p => p.workspaceId === ws.id);
        
        // Strict membership filtering: only return projects where user is a member
        return projects.filter(p =>
            p.members.some(m => m.userId === user.id)
        );
    }

    getProjectById(id: string): Project | undefined {
        return this.projects().find(p => p.id === id);
    }

    updateProject(id: string, updates: Partial<Project>): void {
        this._projects.update(projects => {
            const idx = projects.findIndex(p => p.id === id);
            if (idx !== -1) {
                const updatedProject = { ...projects[idx], ...updates, updatedAt: new Date().toISOString() };
                
                // Update in storage
                const allProjects = this.getProjects();
                const allIdx = allProjects.findIndex(p => p.id === id);
                if (allIdx !== -1) {
                    allProjects[allIdx] = updatedProject;
                    this.storage.set(this.getStorageKey(), allProjects);
                }

                const updatedProjects = [...projects];
                updatedProjects[idx] = updatedProject;
                return updatedProjects;
            }
            return projects;
        });
    }

    deleteProject(id: string): void {
        this._projects.update(projects => {
            const allProjects = this.getProjects().filter(p => p.id !== id);
            this.storage.set(this.getStorageKey(), allProjects);
            return projects.filter(p => p.id !== id);
        });
    }

    getProjectsByWorkspaceId(workspaceId: string): Project[] {
        return this.storage.get<Project[]>(`${workspaceId}_projects`) ?? [];
    }

    addMember(projectId: string, member: ProjectMember): void {
        this._projects.update(projects => {
            const projectIdx = projects.findIndex(p => p.id === projectId);
            if (projectIdx === -1) return projects;

            const project = projects[projectIdx];
            if (project.members.some(m => m.userId === member.userId)) return projects;

            const updatedProject = {
                ...project,
                members: [...project.members, member],
                updatedAt: new Date().toISOString()
            };

            // Update storage
            const allProjects = this.getProjects();
            const allIdx = allProjects.findIndex(p => p.id === projectId);
            if (allIdx !== -1) {
                allProjects[allIdx] = updatedProject;
                this.storage.set(this.getStorageKey(), allProjects);
            }

            const updatedProjects = [...projects];
            updatedProjects[projectIdx] = updatedProject;
            return updatedProjects;
        });
    }

    updateProjectMemberRole(projectId: string, userId: string, newRole: string): void {
        this._projects.update(projects => {
            const projectIdx = projects.findIndex(p => p.id === projectId);
            if (projectIdx === -1) return projects;

            const project = projects[projectIdx];
            const memberIdx = project.members.findIndex(m => m.userId === userId);
            if (memberIdx === -1) return projects;

            // Immutable update for project and its members
            const updatedMembers = [...project.members];
            updatedMembers[memberIdx] = { ...updatedMembers[memberIdx], role: newRole as any };

            const updatedProject = {
                ...project,
                members: updatedMembers,
                updatedAt: new Date().toISOString()
            };

            // Update storage
            const allProjects = this.getProjects();
            const allIdx = allProjects.findIndex(p => p.id === projectId);
            if (allIdx !== -1) {
                allProjects[allIdx] = updatedProject;
                this.storage.set(this.getStorageKey(), allProjects);
            }

            const updatedProjects = [...projects];
            updatedProjects[projectIdx] = updatedProject;
            return updatedProjects;
        });
    }

    removeMemberFromProject(projectId: string, userId: string): void {
        this._projects.update(projects => {
            const projectIdx = projects.findIndex(p => p.id === projectId);
            if (projectIdx === -1) return projects;

            const project = projects[projectIdx];
            const updatedProject = {
                ...project,
                members: project.members.filter(m => m.userId !== userId),
                updatedAt: new Date().toISOString()
            };

            // Update storage
            const allProjects = this.getProjects();
            const allIdx = allProjects.findIndex(p => p.id === projectId);
            if (allIdx !== -1) {
                allProjects[allIdx] = updatedProject;
                this.storage.set(this.getStorageKey(), allProjects);
            }
            
            // If current user was removed, they shouldn't see it anymore
            const currentUser = this.auth.getCurrentUser();
            if (currentUser && userId === currentUser.id) {
                return projects.filter(p => p.id !== projectId);
            }
            
            const updatedProjects = [...projects];
            updatedProjects[projectIdx] = updatedProject;
            return updatedProjects;
        });
    }
}
