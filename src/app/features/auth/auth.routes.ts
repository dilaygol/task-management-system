import { Routes } from '@angular/router';

export const AUTH_ROUTES: Routes = [
    { path: 'login', loadComponent: () => import('./login/login.component').then(m => m.LoginComponent) },
    { path: 'register', loadComponent: () => import('./register/register.component').then(m => m.RegisterComponent) },
    { path: 'join', loadComponent: () => import('./join/join.component').then(m => m.JoinComponent) },
    { path: '', redirectTo: 'login', pathMatch: 'full' },
];
