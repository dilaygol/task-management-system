import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';

@Component({
    selector: 'app-register',
    standalone: true,
    imports: [CommonModule, ReactiveFormsModule, RouterLink],
    templateUrl: './register.component.html',
    styleUrl: './register.component.scss'
})
export class RegisterComponent {
    private readonly fb = inject(FormBuilder);
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);

    protected readonly showPassword = signal(false);
    protected readonly errorMessage = signal('');
    protected readonly isLoading = signal(false);

    protected readonly form = this.fb.nonNullable.group({
        name: ['', [Validators.required, Validators.minLength(2)]],
        email: ['', [Validators.required, Validators.email]],
        password: ['', [Validators.required, Validators.minLength(8)]]
    });

    protected togglePassword(): void {
        this.showPassword.update(v => !v);
    }

    protected onSubmit(): void {
        if (this.form.invalid) { this.form.markAllAsTouched(); return; }
        this.isLoading.set(true);
        this.errorMessage.set('');

        const { name, email, password } = this.form.getRawValue();
        const result = this.auth.register(name, email, password);

        setTimeout(() => {
            this.isLoading.set(false);
            if (result.success) {
                this.router.navigate(['/workspaces']);
            } else {
                this.errorMessage.set(result.error ?? 'Kayıt başarısız.');
            }
        }, 600);
    }
}
