import { Routes } from '@angular/router';
import { authGuard } from '../../core/guards/auth.guard';

export const WORKSPACE_ROUTES: Routes = [
    {
        path: '',
        canActivate: [authGuard],
        loadComponent: () =>
            import('./workspace-list/workspace-list.component').then(m => m.WorkspaceListComponent),
    },
    {
        path: 'create',
        canActivate: [authGuard],
        loadComponent: () =>
            import('./workspace-create/workspace-create.component').then(m => m.WorkspaceCreateComponent),
    },
    {
        path: 'edit/:id',
        canActivate: [authGuard],
        loadComponent: () =>
            import('./workspace-create/workspace-create.component').then(m => m.WorkspaceCreateComponent),
    }
];

export const WORKSPACE_DETAIL_ROUTES: Routes = [
    {
        path: 'overview',
        canActivate: [authGuard],
        loadComponent: () =>
            import('../overview/overview.component').then(m => m.OverviewComponent),
    },
    {
        path: 'reports',
        canActivate: [authGuard],
        loadComponent: () =>
            import('../reports/reports.component').then(m => m.ReportsComponent),
    },
    {
        path: 'members',
        canActivate: [authGuard],
        loadComponent: () =>
            import('../members/members.component').then(m => m.MembersComponent),
    },
    { path: '', redirectTo: 'overview', pathMatch: 'full' },
];
