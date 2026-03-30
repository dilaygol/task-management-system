import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { projectMemberGuard } from './core/guards/project-member.guard';

export const routes: Routes = [
    {
        path: 'auth',
        loadChildren: () =>
            import('./features/auth/auth.routes').then(m => m.AUTH_ROUTES),
    },
    {
        path: 'workspaces',
        canActivate: [authGuard],
        loadChildren: () =>
            import('./features/workspace/workspace.routes').then(m => m.WORKSPACE_ROUTES),
    },
    {
        path: 'workspace/:workspaceId',
        canActivate: [authGuard],
        loadChildren: () =>
            import('./features/workspace/workspace.routes').then(m => m.WORKSPACE_DETAIL_ROUTES),
    },
    {
        path: 'workspace/:workspaceId/projects/:projectId',
        canActivate: [authGuard, projectMemberGuard],
        loadChildren: () =>
            import('./features/projects/project.routes').then(m => m.PROJECT_ROUTES),
    },
    // {
    //     path: 'reports',
    //     canActivate: [authGuard],
    //     loadChildren: () =>
    //         import('./features/reports/reports.routes').then(m => m.REPORTS_ROUTES),
    // },
    { path: '', redirectTo: 'workspaces', pathMatch: 'full' },
    { path: '**', redirectTo: 'auth/login' },
];
