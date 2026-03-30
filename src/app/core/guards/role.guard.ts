import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { Role } from '../../shared/models/user.model';

export function roleGuard(...allowedRoles: Role[]): CanActivateFn {
    return () => {
        const auth = inject(AuthService);
        const router = inject(Router);

        if (!auth.isLoggedIn()) {
            router.navigate(['/auth/login']);
            return false;
        }

        if (auth.hasRole(...allowedRoles)) {
            return true;
        }

        // Yetkisiz erişim — workspace sayfasına yönlendir
        router.navigate(['/workspaces']);
        return false;
    };
}
