import { Routes } from '@angular/router';
import { authGuard } from '../../core/guards/auth.guard';

export const PROJECT_ROUTES: Routes = [
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./project.component').then(m => m.ProjectComponent),
    children: [
      {
        path: 'tasks',
        loadComponent: () => import('../tasks/tasks.component').then(m => m.TasksComponent)
      },
      {
        path: 'reports',
        loadComponent: () => import('../reports/reports.component').then(m => m.ReportsComponent)
      },
      {
        path: 'members',
        loadComponent: () => import('../members/members.component').then(m => m.MembersComponent)
      },
      {
        path: '',
        redirectTo: 'tasks',
        pathMatch: 'full'
      }
    ]
  }
];
