import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormsModule, FormBuilder, Validators } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { WorkspaceService } from '../../../core/services/workspace.service';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import type { InviteCode } from '../../../core/services/workspace.service';
import { Role } from '../../../shared/models/user.model';
import type { WorkspaceMember } from '../../../shared/models/workspace.model';

@Component({
    selector: 'app-workspace-create',
    standalone: true,
    imports: [CommonModule, ReactiveFormsModule, FormsModule],
    templateUrl: './workspace-create.component.html',
    styleUrl: './workspace-create.component.scss'
})
export class WorkspaceCreateComponent implements OnInit {
    private readonly fb = inject(FormBuilder);
    private readonly ws = inject(WorkspaceService);
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);
    private readonly notifications = inject(NotificationService);

    protected readonly currentStep = signal(1);
    protected readonly user = this.auth.currentUser;
    protected readonly createdWorkspaceId = signal<string | null>(null);
    protected readonly isEditing = signal(false);
    protected readonly showInviteModal = signal(false);
    protected readonly inviteCodes = signal<InviteCode[]>([]);
    protected readonly copiedCode = signal<string | null>(null);

    protected readonly presetColors = ['#135BEC', '#10b981', '#8b5cf6', '#ec4899', '#f59e0b', '#1e293b'];
    protected readonly industries = ['Technology & Software', 'Marketing & Advertising', 'Finance & Banking', 'Healthcare', 'Education', 'E-commerce', 'Design & Creative', 'Other'];

    protected readonly form = this.fb.nonNullable.group({
        name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(30)]],
        slug: ['', [Validators.required, Validators.pattern(/^[a-z0-9-]+$/)]],
        industry: ['Technology & Software'],
        color: ['#135BEC'],
        customColor: ['#135BEC'],
        description: ['', [Validators.maxLength(150)]]
    });

    ngOnInit(): void {
        const id = this.route.snapshot.paramMap.get('id');
        if (id) {
            const ws = this.ws.getWorkspaceById(id);
            if (ws) {
                this.isEditing.set(true);
                this.createdWorkspaceId.set(id);
                this.form.patchValue({
                    name: ws.name,
                    slug: ws.slug,
                    industry: ws.industry || 'Technology & Software',
                    color: ws.color,
                    customColor: ws.color,
                    description: ws.description || ''
                });
                this.workspaceMembers.set(ws.members);
            }
        }
    }

    protected readonly inviteForm = this.fb.nonNullable.group({
        inviteName: [''],
        inviteEmail: ['']
    });

    protected readonly urlAvailable = signal(true);
    protected readonly generatedCode = signal<string | null>(null);
    protected readonly workspaceMembers = signal<WorkspaceMember[]>([]);

    protected selectColor(color: string): void {
        this.form.patchValue({ color, customColor: color });
    }

    protected onCustomColorChange(value: string): void {
        if (/^#[0-9a-fA-F]{6}$/.test(value)) this.form.patchValue({ color: value });
    }

    protected autoSlug(): void {
        if (this.isEditing()) return;
        const name = this.form.get('name')?.value ?? '';
        const slug = name.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, '-').slice(0, 30);
        this.form.patchValue({ slug });
        this.urlAvailable.set(true);
    }

    protected nextStep(): void {
        if (this.currentStep() === 2) {
            // Create or update workspace at end of step 2
            if (this.form.invalid) { this.form.markAllAsTouched(); return; }
            const { name, slug, color, industry, description } = this.form.getRawValue();
            
            if (this.isEditing()) {
                const id = this.createdWorkspaceId()!;
                this.ws.updateWorkspace(id, { name, slug, color, industry, description });
                const workspace = this.ws.getWorkspaceById(id);
                if (workspace) this.workspaceMembers.set(workspace.members);
                this.notifications.success('Workspace updated successfully.');
            } else {
                const workspace = this.ws.createWorkspace({ name, slug, color, industry, description });
                this.createdWorkspaceId.set(workspace.id);
                this.ws.setActiveWorkspace(workspace);
                this.workspaceMembers.set(workspace.members);
                this.notifications.success('Workspace created successfully!');
            }
            this.loadInviteCodes();
        }
        if (this.currentStep() < 3) this.currentStep.update(s => s + 1);
    }

    protected prevStep(): void {
        if (this.currentStep() > 1) this.currentStep.update(s => s - 1);
    }

    protected openInviteModal(): void {
        this.inviteForm.reset({ inviteName: '', inviteEmail: '' });
        this.generatedCode.set(null);
        this.showInviteModal.set(true);
    }

    protected closeInviteModal(): void {
        this.showInviteModal.set(false);
        this.generatedCode.set(null);
    }

    protected generateCode(): void {
        const wsId = this.createdWorkspaceId();
        if (!wsId) return;
        const invite = this.ws.generateInviteCode(wsId);
        this.generatedCode.set(invite.code);
        this.loadInviteCodes();
    }

    protected copyCode(code: string): void {
        navigator.clipboard.writeText(code);
        this.copiedCode.set(code);
        setTimeout(() => this.copiedCode.set(null), 2000);
    }

    protected loadInviteCodes(): void {
        const wsId = this.createdWorkspaceId();
        if (wsId) this.inviteCodes.set(this.ws.getWorkspaceInvites(wsId));
    }

    protected changeMemberRole(userId: string, event: Event): void {
        const wsId = this.createdWorkspaceId();
        if (!wsId) return;
        const newRole = (event.target as HTMLSelectElement).value as Role;
        this.ws.updateMemberRole(wsId, userId, newRole);
        const ws = this.ws.getWorkspaceById(wsId);
        if (ws) this.workspaceMembers.set(ws.members);
    }

    protected finish(): void {
        const wsId = this.createdWorkspaceId();
        this.router.navigate(['/workspace', wsId, 'overview']);
    }

    protected goBack(): void {
        this.router.navigate(['/workspaces']);
    }
}
