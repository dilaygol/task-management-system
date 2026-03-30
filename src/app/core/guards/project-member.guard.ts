import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ProjectService } from '../services/project.service';
import { AuthService } from '../services/auth.service';

export const projectMemberGuard: CanActivateFn = (route) => {
    const projectService = inject(ProjectService);
    const auth = inject(AuthService);
    const router = inject(Router);

    const workspaceId = route.params['workspaceId'];
    const projectId = route.params['projectId'];
    const user = auth.getCurrentUser();

    if (!user || !projectId) {
        router.navigate(['/workspaces']);
        return false;
    }

    const project = projectService.getProjectById(projectId);
    
    // Check if user is a member of the project
    const isMember = project?.members.some(m => m.userId === user.id);

    if (isMember) {
        return true;
    }

    // Access denied - redirect to workspace overview
    if (workspaceId) {
        router.navigate(['/workspace', workspaceId, 'overview']);
    } else {
        router.navigate(['/workspaces']);
    }
    return false;
};
