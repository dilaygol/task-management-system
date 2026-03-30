import { Injectable, inject, signal } from '@angular/core';
import { StorageService } from './storage.service';
import { AuthService } from './auth.service';
import { Role } from '../../shared/models/user.model';
import type { Workspace, WorkspaceMember } from '../../shared/models/workspace.model';

export interface InviteCode {
    code: string;
    workspaceId: string;
    workspaceName: string;
    createdAt: string;
    usedBy: string | null;
}

@Injectable({ providedIn: 'root' })
export class WorkspaceService {
    private readonly storage = inject(StorageService);
    private readonly auth = inject(AuthService);

    private readonly WS_KEY = 'workspaces';
    private readonly INVITES_KEY = 'workspace_invites';

    private readonly _activeWorkspace = signal<Workspace | null>(null);
    readonly activeWorkspace = this._activeWorkspace.asReadonly();

    createWorkspace(data: { name: string; slug: string; description?: string; color: string; industry?: string }): Workspace {
        const user = this.auth.getCurrentUser()!;
        const now = new Date().toISOString();
        const member: WorkspaceMember = {
            userId: user.id, name: user.name, email: user.email,
            role: Role.Admin, avatarColor: user.avatarColor, joinedAt: now
        };

        const workspace: Workspace = {
            id: crypto.randomUUID(), name: data.name, slug: data.slug,
            description: data.description, ownerId: user.id, members: [member],
            inviteCode: '', color: data.color, industry: data.industry,
            createdAt: now, updatedAt: now
        };
        const workspaces = this.getWorkspaces();
        workspaces.push(workspace);
        this.storage.set(this.WS_KEY, workspaces);
        this.auth.updateUser({ workspaceId: workspace.id });
        return workspace;
    }

    getWorkspaces(): Workspace[] { return this.storage.get<Workspace[]>(this.WS_KEY) ?? []; }
    getWorkspaceById(id: string): Workspace | undefined { return this.getWorkspaces().find(w => w.id === id); }

    updateWorkspace(id: string, updates: Partial<Workspace>): void {
        const workspaces = this.getWorkspaces();
        const idx = workspaces.findIndex(w => w.id === id);
        if (idx !== -1) {
            workspaces[idx] = { ...workspaces[idx], ...updates, updatedAt: new Date().toISOString() };
            this.storage.set(this.WS_KEY, workspaces);
            if (this._activeWorkspace()?.id === id) {
                this._activeWorkspace.set(workspaces[idx]);
            }
        }
    }

    deleteWorkspace(id: string): void {
        const workspaces = this.getWorkspaces().filter(w => w.id !== id);
        this.storage.set(this.WS_KEY, workspaces);
        // Also delete related invites
        const invites = this.getInviteCodes().filter(i => i.workspaceId !== id);
        this.storage.set(this.INVITES_KEY, invites);
        
        if (this._activeWorkspace()?.id === id) {
            this._activeWorkspace.set(null);
        }
    }

    getUserWorkspaces(): Workspace[] {
        const user = this.auth.getCurrentUser();
        if (!user) return [];
        return this.getWorkspaces().filter(w => w.ownerId === user.id || w.members.some(m => m.userId === user.id));
    }

    setActiveWorkspace(workspace: Workspace): void {
        const now = new Date().toISOString();
        const updatedWs = { ...workspace, lastVisitedAt: now };
        
        // Update in central list
        const workspaces = this.getWorkspaces();
        const idx = workspaces.findIndex(w => w.id === workspace.id);
        if (idx !== -1) {
            workspaces[idx] = updatedWs;
            this.storage.set(this.WS_KEY, workspaces);
        }

        this._activeWorkspace.set(updatedWs);
        this.auth.updateUser({ workspaceId: workspace.id });
    }

    // ── Invite System ──
    generateInviteCode(workspaceId: string): InviteCode {
        const ws = this.getWorkspaceById(workspaceId);
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        let code = '';
        for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];

        const invite: InviteCode = {
            code, workspaceId,
            workspaceName: ws?.name ?? 'Workspace',
            createdAt: new Date().toISOString(),
            usedBy: null
        };
        const invites = this.getInviteCodes();
        invites.push(invite);
        this.storage.set(this.INVITES_KEY, invites);
        return invite;
    }

    getInviteCodes(): InviteCode[] { return this.storage.get<InviteCode[]>(this.INVITES_KEY) ?? []; }

    getWorkspaceInvites(workspaceId: string): InviteCode[] {
        return this.getInviteCodes().filter(i => i.workspaceId === workspaceId);
    }

    getInviteInfo(code: string): { workspaceName: string; workspaceId: string } | null {
        const invite = this.getInviteCodes().find(i => i.code === code && i.usedBy === null);
        if (!invite) return null;
        return { workspaceName: invite.workspaceName, workspaceId: invite.workspaceId };
    }

    acceptInvite(code: string): { success: boolean; error?: string; workspace?: Workspace } {
        const invites = this.getInviteCodes();
        const invite = invites.find(i => i.code === code && i.usedBy === null);
        if (!invite) return { success: false, error: 'Invalid or already used invite code.' };

        const user = this.auth.getCurrentUser();
        if (!user) return { success: false, error: 'You must be logged in.' };

        const workspaces = this.getWorkspaces();
        const workspace = workspaces.find(w => w.id === invite.workspaceId);
        if (!workspace) return { success: false, error: 'Workspace not found.' };

        if (!workspace.members.some(m => m.userId === user.id)) {
            workspace.members.push({
                userId: user.id, name: user.name, email: user.email,
                role: Role.Viewer, avatarColor: user.avatarColor,
                joinedAt: new Date().toISOString()
            });
            workspace.updatedAt = new Date().toISOString();
            this.storage.set(this.WS_KEY, workspaces);
        }

        // Mark invite as used
        invite.usedBy = user.id;
        this.storage.set(this.INVITES_KEY, invites);
        return { success: true, workspace };
    }

    updateMemberRole(workspaceId: string, userId: string, newRole: Role): void {
        const workspaces = this.getWorkspaces();
        const ws = workspaces.find(w => w.id === workspaceId);
        if (!ws) return;
        const member = ws.members.find(m => m.userId === userId);
        if (member) {
            member.role = newRole;
            ws.updatedAt = new Date().toISOString();
            this.storage.set(this.WS_KEY, workspaces);
        }
    }

    removeMember(workspaceId: string, userId: string): void {
        const workspaces = this.getWorkspaces();
        const ws = workspaces.find(w => w.id === workspaceId);
        if (!ws) return;
        ws.members = ws.members.filter(m => m.userId !== userId);
        ws.updatedAt = new Date().toISOString();
        this.storage.set(this.WS_KEY, workspaces);
    }

    addTestMembers(workspaceId: string): void {
        const workspaces = this.getWorkspaces();
        const ws = workspaces.find(w => w.id === workspaceId);
        if (!ws) return;

        const testMembers = [
            { userId: 'u_test1', name: 'Laura Martinez', email: 'laura@test.com', role: Role.ProjectLead, avatarColor: '#3b82f6', joinedAt: new Date().toISOString() },
            { userId: 'u_test2', name: 'Kenji Sato', email: 'kenji@test.com', role: Role.Developer, avatarColor: '#10b981', joinedAt: new Date().toISOString() },
            { userId: 'u_test3', name: 'Sam Williams', email: 'sam@test.com', role: Role.Viewer, avatarColor: '#f59e0b', joinedAt: new Date().toISOString() },
            { userId: 'u_test4', name: 'Emma Brown', email: 'emma@test.com', role: Role.Admin, avatarColor: '#8b5cf6', joinedAt: new Date().toISOString() }
        ];

        ws.members = [...ws.members, ...testMembers];
        ws.updatedAt = new Date().toISOString();
        this.storage.set(this.WS_KEY, workspaces);
        this._activeWorkspace.set(ws);
    }
}
