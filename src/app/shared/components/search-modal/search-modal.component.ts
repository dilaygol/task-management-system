import { Component, inject, signal, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { SearchService } from '../../../core/services/search.service';
import { ProjectService } from '../../../core/services/project.service';
import type { SearchResult } from '../../../core/services/search.service';

@Component({
    selector: 'app-search-modal',
    standalone: true,
    imports: [CommonModule, FormsModule],
    template: `
    @if (isOpen()) {
      <div class="search-backdrop" (click)="close()">
        <div class="search-modal" (click)="$event.stopPropagation()">
          <div class="search-input-row">
            <span class="material-symbols-outlined">search</span>
            <input #searchInput class="search-input" placeholder="Search workspaces, projects, tasks..."
              [ngModel]="query()" (ngModelChange)="onSearch($event)" />
            <kbd class="kbd">ESC</kbd>
          </div>
          @if (results().length > 0) {
            <div class="search-results">
              @for (r of results(); track r.id + r.type) {
                <button class="result-item" (click)="goTo(r)">
                  <span class="material-symbols-outlined result-icon">
                    {{ r.type === 'workspace' ? 'workspaces' : (r.type === 'project' ? 'folder' : 'task_alt') }}
                  </span>
                  <div class="result-info">
                    <span class="result-title">{{ r.title }}</span>
                    <span class="result-sub">{{ r.subtitle }}</span>
                  </div>
                  <span class="result-type-badge" [attr.data-type]="r.type">{{ r.type }}</span>
                </button>
              }
            </div>
          } @else if (query().length >= 2) {
            <div class="no-results">
              <span class="material-symbols-outlined">search_off</span>
              <p>No results found for "{{ query() }}"</p>
            </div>
          } @else {
            <div class="search-hint">
              <p>Type at least 2 characters to search</p>
            </div>
          }
        </div>
      </div>
    }
  `,
    styleUrl: './search-modal.component.scss'
})
export class SearchModalComponent {
    private readonly search = inject(SearchService);
    private readonly projects = inject(ProjectService);
    private readonly router = inject(Router);

    protected readonly isOpen = signal(false);
    protected readonly query = signal('');
    protected readonly results = signal<SearchResult[]>([]);

    private searchTimeout: any;

    open(): void { this.isOpen.set(true); this.query.set(''); this.results.set([]); }
    close(): void { this.isOpen.set(false); this.search.clear(); }

    @HostListener('document:keydown', ['$event'])
    onKeydown(e: KeyboardEvent): void {
        if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); this.open(); }
        if (e.key === 'Escape' && this.isOpen()) { this.close(); }
    }

    protected onSearch(q: string): void {
        this.query.set(q);
        clearTimeout(this.searchTimeout);
        this.searchTimeout = setTimeout(() => {
            const projects = this.projects.getFilteredProjects();
            this.results.set(this.search.search(q, projects));
        }, 300);
    }

    protected goTo(r: SearchResult): void {
        this.close();
        if (r.type === 'workspace') {
            this.router.navigate(['/workspace', r.id, 'overview']);
        } else if (r.type === 'project') {
            this.router.navigate(['/workspace', r.workspaceId, 'projects', r.id]);
        } else if (r.type === 'task') {
            this.router.navigate(['/workspace', r.workspaceId, 'projects', r.projectId], { 
                queryParams: { task: r.id } 
            });
        }
    }
}
