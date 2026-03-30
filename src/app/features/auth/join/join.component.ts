import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { WorkspaceService } from '../../../core/services/workspace.service';

@Component({
    selector: 'app-join',
    standalone: true,
    imports: [CommonModule, ReactiveFormsModule, RouterLink],
    templateUrl: './join.component.html',
    styleUrl: './join.component.scss'
})
export class JoinComponent implements OnInit {
    private readonly fb = inject(FormBuilder);
    private readonly auth = inject(AuthService);
    private readonly ws = inject(WorkspaceService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);

    protected readonly step = signal<'code' | 'register'>('code');
    protected readonly showPassword = signal(false);
    protected readonly errorMessage = signal('');
    protected readonly isLoading = signal(false);
    protected readonly inviteInfo = signal<{ code: string; workspaceName: string } | null>(null);

    protected readonly codeForm = this.fb.nonNullable.group({
        code: ['', [Validators.required, Validators.minLength(6)]]
    });

    protected readonly registerForm = this.fb.nonNullable.group({
        name: ['', [Validators.required, Validators.minLength(2)]],
        email: ['', [Validators.required, Validators.email]],
        password: ['', [Validators.required, Validators.minLength(8)]]
    });

    ngOnInit(): void {
        const code = this.route.snapshot.queryParamMap.get('code');
        if (code) {
            this.codeForm.patchValue({ code });
            this.validateCode();
        }
    }

    protected validateCode(): void {
        if (this.codeForm.invalid) { this.codeForm.markAllAsTouched(); return; }
        this.isLoading.set(true);
        this.errorMessage.set('');

        const code = this.codeForm.getRawValue().code.trim();
        const info = this.ws.getInviteInfo(code);

        setTimeout(() => {
            this.isLoading.set(false);
            if (info) {
                this.inviteInfo.set({ code, workspaceName: info.workspaceName });
                this.step.set('register');
            } else {
                this.errorMessage.set('Geçersiz veya kullanılmış davet kodu.');
            }
        }, 400);
    }

    protected onRegister(): void {
        if (this.registerForm.invalid) { this.registerForm.markAllAsTouched(); return; }
        const invite = this.inviteInfo();
        if (!invite) return;

        this.isLoading.set(true);
        this.errorMessage.set('');

        const { name, email, password } = this.registerForm.getRawValue();

        setTimeout(() => {
            // Register with the generic role from the invite code
            const result = this.auth.register(name, email, password);
            if (!result.success) {
                this.isLoading.set(false);
                this.errorMessage.set(result.error ?? 'Kayıt başarısız.');
                return;
            }

            // Accept the invite to join workspace
            const joinResult = this.ws.acceptInvite(invite.code);
            this.isLoading.set(false);

            if (joinResult.success) {
                this.router.navigate(['/workspaces']);
            } else {
                this.errorMessage.set(joinResult.error ?? 'Katılım başarısız.');
            }
        }, 600);
    }

    protected togglePassword(): void {
        this.showPassword.update(v => !v);
    }
}
