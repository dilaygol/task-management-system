import { Injectable, signal, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { StorageService } from './storage.service';
import { Role } from '../../shared/models/user.model';
import type { User } from '../../shared/models/user.model';

interface StoredCredentials {
    email: string;
    password: string;
    user: User;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
    private readonly storage = inject(StorageService);
    private readonly router = inject(Router);

    private readonly TOKEN_KEY = 'auth_token';
    private readonly USER_KEY = 'auth_user';
    private readonly USERS_KEY = 'registered_users';

    private readonly _currentUser = signal<User | null>(this.loadUser());
    readonly currentUser = this._currentUser.asReadonly();
    readonly isLoggedIn = computed(() => this._currentUser() !== null);

    private readonly _users = signal<User[]>([]);
    readonly users = this._users.asReadonly();

    constructor() {
        this.initTestUsers();
        this.refreshUsers();
    }

    private refreshUsers(): void {
        const creds = this.storage.get<StoredCredentials[]>(this.USERS_KEY) ?? [];
        this._users.set(creds.map(c => c.user));
    }

    private readonly AVATAR_COLORS = [
        '#135BEC', '#10b981', '#8b5cf6', '#f59e0b', '#ef4444',
        '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#6366f1'
    ];

    login(email: string, password: string): { success: boolean; error?: string } {
        const users = this.storage.get<StoredCredentials[]>(this.USERS_KEY) ?? [];
        const found = users.find(u => u.email === email);
        if (!found) return { success: false, error: 'Bu e-posta adresi ile kayıtlı kullanıcı bulunamadı.' };
        if (found.password !== btoa(password)) return { success: false, error: 'Şifre hatalı.' };

        const token = this.generateToken(found.user);
        this.storage.set(this.TOKEN_KEY, token);
        this.storage.set(this.USER_KEY, found.user);
        this._currentUser.set(found.user);
        return { success: true };
    }

    /** İlk kullanıcı otomatik Admin olur, sonrakiler davet kodundan rol alır */
    register(name: string, email: string, password: string, role?: Role): { success: boolean; error?: string } {
        const users = this.storage.get<StoredCredentials[]>(this.USERS_KEY) ?? [];
        if (users.some(u => u.email === email)) return { success: false, error: 'Bu e-posta adresi zaten kayıtlı.' };

        // İlk kayıt → Admin, yoksa verilen rol veya Developer
        const assignedRole = users.length === 0 ? Role.Admin : (role ?? Role.Developer);

        const user: User = {
            id: crypto.randomUUID(),
            name,
            email,
            role: assignedRole,
            avatarColor: this.AVATAR_COLORS[Math.floor(Math.random() * this.AVATAR_COLORS.length)],
            createdAt: new Date().toISOString()
        };

        users.push({ email, password: btoa(password), user });
        this.storage.set(this.USERS_KEY, users);

        const token = this.generateToken(user);
        this.storage.set(this.TOKEN_KEY, token);
        this.storage.set(this.USER_KEY, user);
        this._currentUser.set(user);
        this.refreshUsers();
        return { success: true };
    }

    logout(): void {
        this.storage.delete(this.TOKEN_KEY);
        this.storage.delete(this.USER_KEY);
        this._currentUser.set(null);
        this.router.navigate(['/auth/login']);
    }

    getCurrentUser(): User | null { return this._currentUser(); }

    hasRole(...roles: Role[]): boolean {
        const user = this._currentUser();
        return user ? roles.includes(user.role) : false;
    }

    getToken(): string | null { return this.storage.get<string>(this.TOKEN_KEY); }

    updateUser(updates: Partial<User>): void {
        const user = this._currentUser();
        if (!user) return;
        const updatedUser = { ...user, ...updates };
        this.storage.set(this.USER_KEY, updatedUser);
        this._currentUser.set(updatedUser);

        const users = this.storage.get<StoredCredentials[]>(this.USERS_KEY) ?? [];
        const idx = users.findIndex(u => u.email === user.email);
        if (idx !== -1) {
            users[idx].user = updatedUser;
            this.storage.set(this.USERS_KEY, users);
            this.refreshUsers();
        }
    }

    getAllUsers(): User[] {
        const creds = this.storage.get<StoredCredentials[]>(this.USERS_KEY) ?? [];
        return creds.map(c => c.user);
    }

    private loadUser(): User | null {
        const token = localStorage.getItem(this.TOKEN_KEY);
        if (!token) return null;
        const raw = localStorage.getItem(this.USER_KEY);
        if (!raw) return null;
        try { return JSON.parse(raw) as User; } catch { return null; }
    }

    updateUserActivity(): void {
        const user = this._currentUser();
        if (user) {
            this.updateUser({ lastActiveAt: new Date().toISOString() });
        }
    }

    private initTestUsers(): void {
        const users = this.storage.get<StoredCredentials[]>(this.USERS_KEY) ?? [];
        if (users.some(u => u.email === 'laura@test.com')) return; // Zaten ekli

        const now = new Date();
        const testAccounts = [
            { 
                id: 'u_test1',
                name: 'Laura Martinez', 
                email: 'laura@test.com', 
                role: Role.ProjectLead,
                lastActiveAt: new Date(now.getTime() - 2 * 60000).toISOString() // 2m ago
            },
            { 
                id: 'u_test2',
                name: 'Kenji Sato', 
                email: 'kenji@test.com', 
                role: Role.Developer,
                lastActiveAt: new Date(now.getTime() - 45 * 60000).toISOString() // 45m ago
            },
            { 
                id: 'u_test3',
                name: 'Sam Williams', 
                email: 'sam@test.com', 
                role: Role.Viewer,
                lastActiveAt: new Date(now.getTime() - 24 * 3600000).toISOString() // 1d ago
            }
        ];

        testAccounts.forEach(acc => {
            const user: User = {
                id: acc.id,
                name: acc.name,
                email: acc.email,
                role: acc.role,
                avatarColor: this.AVATAR_COLORS[Math.floor(Math.random() * this.AVATAR_COLORS.length)],
                createdAt: new Date().toISOString(),
                lastActiveAt: acc.lastActiveAt
            };
            users.push({ email: acc.email, password: btoa('password123'), user });
        });

        this.storage.set(this.USERS_KEY, users);
    }

    private generateToken(user: User): string {
        const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
        const payload = btoa(JSON.stringify({ sub: user.id, email: user.email, role: user.role, iat: Date.now(), exp: Date.now() + 86400000 }));
        const signature = btoa(`${user.id}-${Date.now()}-secret`);
        return `${header}.${payload}.${signature}`;
    }
}
