import { Routes } from '@angular/router';
import { authGuard } from '../../core/guards/auth.guard';

export const TASKS_ROUTES: Routes = [
    { path: '', canActivate: [authGuard], loadComponent: () => import('./tasks.component').then(m => m.TasksComponent) },
];
