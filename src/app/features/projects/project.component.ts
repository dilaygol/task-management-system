import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet, RouterLink, RouterLinkActive, ActivatedRoute } from '@angular/router';
import { ProjectService } from '../../core/services/project.service';
import { WorkspaceService } from '../../core/services/workspace.service';
import type { Project } from '../../shared/models/project.model';

@Component({
  selector: 'app-project',
  standalone: true,
  imports: [CommonModule, RouterOutlet],
  templateUrl: './project.component.html',
  styleUrl: './project.component.scss'
})
export class ProjectComponent implements OnInit {
  private readonly projectService = inject(ProjectService);
  private readonly wsService = inject(WorkspaceService);
  private readonly route = inject(ActivatedRoute);

  protected readonly project = signal<Project | null>(null);
  protected readonly workspace = this.wsService.activeWorkspace;

  ngOnInit(): void {
    this.route.paramMap.subscribe(params => {
      const projectId = params.get('projectId');
      if (projectId) {
        const p = this.projectService.getProjectById(projectId);
        this.project.set(p || null);
      }
    });
  }
}
