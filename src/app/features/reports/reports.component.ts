import { Component, inject, signal, OnInit, OnDestroy, AfterViewInit, effect, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { Chart, registerables } from 'chart.js';
Chart.register(...registerables);
import { Subject } from 'rxjs';
import { ProjectService } from '../../core/services/project.service';
import { WorkspaceService } from '../../core/services/workspace.service';
import { BoardService } from '../../core/services/board.service';
import { ThemeService } from '../../core/services/theme.service';
import type { Project } from '../../shared/models/project.model';
import type { FilterParams, AdvancedMetrics, WorkloadData, SmartInsights } from '../../core/services/report.service';
import { ReportService } from '../../core/services/report.service';

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './reports.component.html',
  styleUrl: './reports.component.scss',
})
export class ReportsComponent implements OnInit {
  private readonly report = inject(ReportService);
  private readonly board = inject(BoardService);
  private readonly projectService = inject(ProjectService);
  protected readonly ws = inject(WorkspaceService);
  private readonly theme = inject(ThemeService);
  private readonly router = inject(Router);
  protected readonly route = inject(ActivatedRoute);

  protected readonly projects = signal<Project[]>([]);
  protected readonly selectedProject = signal<Project | null>(null);
  protected readonly activeWorkspace = this.ws.activeWorkspace;
  protected readonly metrics = signal<AdvancedMetrics | null>(null);

  protected readonly isInProjectContext = computed(() => {
    return !!this.route.snapshot.params['projectId'] || !!this.route.parent?.snapshot.params['projectId'];
  });

  // Filter State
  protected filterPeriod = signal<'weekly' | 'monthly' | 'custom'>('monthly');
  protected filterWorkspaceId = signal<string>('');
  protected filterProjectId = signal<string | null>(null);

  // Carousel State
  protected currentInsightIndex = signal<number>(0);


  private destroy$ = new Subject<void>();
  private charts: Chart[] = [];
  private readonly startTime = Date.now();

  constructor() {
    console.log('ReportsComponent: CONSTRUCTOR START');
    (window as any)['DEBUG_REPORTS'] = this;

    // 1. Refresh data when tasks change
    effect(() => {
      if (this.board.tasksChanged() >= 0) {
        console.log('Reports: Tasks changed, refreshing data...');
        this.loadData();
      }
    }, { allowSignalWrites: true });

    // 2. Re-init and update charts when metrics change OR theme changes
    effect(() => {
      const m = this.metrics();
      const isDark = this.theme.isDark(); // Watch theme
      if (m) {
        console.log('Reports: Metrics or Theme updated, updating charts...');
        // Small delay to ensure DOM is ready
        setTimeout(() => {
          this.initCharts();
          this.updateCharts(m);
        }, 100);
      }
    });

    setTimeout(() => {
      console.log('Reports: Health Check', {
        chartsCount: this.charts.length,
        metricsSet: !!this.metrics()
      });
    }, 2000);
  }

  ngOnInit(): void {
    console.log('ReportsComponent: ngOnInit');
    this.route.params.subscribe(params => {
      let wsId = params['workspaceId'];
      let pId = params['projectId'];

      if (!wsId && this.route.parent) {
        wsId = this.route.parent.snapshot.params['workspaceId'];
        if (!pId) pId = this.route.parent.snapshot.params['projectId'];
      }

      if (wsId) {
        this.filterWorkspaceId.set(wsId);
        
        // Load projects for this workspace to populate dropdown if needed
        const p = this.projectService.getProjectsByWorkspaceId(wsId);
        this.projects.set(p);

        if (pId) {
          const project = p.find(prj => prj.id === pId);
          if (project) {
            this.selectProject(project);
          } else {
            this.loadData();
          }
        } else if (p.length > 0) {
          this.selectProject(p[0]);
        } else {
          this.loadData();
        }
      }
    });
  }

  ngAfterViewInit(): void {
    // Handled reactively
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.charts.forEach(c => c.destroy());
  }

  protected selectProject(p: Project): void {
    this.selectedProject.set(p);
    this.filterProjectId.set(p.id);
    this.loadData();
  }

  protected onProjectSelect(projectId: string): void {
    const p = this.projects().find(prj => prj.id === projectId);
    if (p) {
      this.selectProject(p);
    }
  }

  protected loadData(): void {
    const wsId = this.filterWorkspaceId();
    const pId = this.filterProjectId() || this.selectedProject()?.id;
    if (!wsId && !pId) {
      console.warn('Reports: No workspace or project selected');
      return;
    }

    // Use current date for end, and some arbitrary start date depending on period
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - 30); // simplistic monthly mock 

    const params: FilterParams = {
      workspaceId: wsId || undefined,
      projectId: pId,
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      period: this.filterPeriod()
    };

    try {
      console.log('Reports: Loading metrics for params:', params);
      const result = this.report.getAdvancedMetrics(params);
      console.log('Reports: Metrics loaded successfully:', result);
      this.metrics.set(result);
      this.currentInsightIndex.set(0); // Reset carousel on new data

      if (this.charts.length >= 2) {
        this.updateCharts(result);
      } else {
        console.log('Reports: Charts not yet items, will be updated via effect');
      }
    } catch (err) {
      console.error('Reports: Error loading metrics:', err);
    }
  }

  private initCharts(): void {
    console.log('Reports: initCharts');
    const wCtx = document.getElementById('workloadChart') as HTMLCanvasElement;
    const tCtx = document.getElementById('throughputChart') as HTMLCanvasElement;

    this.charts.forEach(c => c.destroy());
    this.charts = [];

    if (wCtx) {
      this.charts.push(new Chart(wCtx, {
        type: 'doughnut',
        data: { labels: [], datasets: [] },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '75%',
          plugins: {
            legend: {
              position: 'right',
              labels: { usePointStyle: true, boxWidth: 6, font: { size: 12 } }
            }
          }
        },
        plugins: [{
          id: 'centerText',
          afterDraw: (chart) => {
            const { ctx, chartArea: { top, bottom, left, right, width, height } } = chart;
            ctx.save();
            const total = chart.data.datasets[0]?.data?.reduce((a: any, b: any) => a + b, 0) || 0;
            const isDark = this.theme.isDark();

            ctx.font = 'bold 24px Inter';
            ctx.fillStyle = isDark ? '#f1f5f9' : '#1e293b';
            ctx.textAlign = 'center';
            ctx.fillText(total.toString(), left + width / 2, top + height / 2);

            ctx.font = '12px Inter';
            ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
            ctx.fillText('TASKS', left + width / 2, top + height / 2 + 20);
            ctx.restore();
          }
        }]
      }));
    }

    if (tCtx) {
      const isDark = this.theme.isDark();
      const textColor = isDark ? '#94a3b8' : '#64748b';
      const gridColor = isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.05)';

      this.charts.push(new Chart(tCtx, {
        type: 'bar',
        data: { labels: [], datasets: [] },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: {
              beginAtZero: true,
              grid: { display: true, color: gridColor },
              ticks: { color: textColor, font: { size: 10 } }
            },
            x: {
              grid: { display: false },
              ticks: { color: textColor, font: { size: 10 } }
            }
          },
          plugins: {
            legend: { display: false }
          }
        }
      }));
    }
  }

  private updateCharts(metrics: AdvancedMetrics | null): void {
    if (!metrics || this.charts.length < 2) {
      console.warn('Reports: updateCharts skipped, metrics null or charts not ready', {
        metrics: !!metrics,
        chartsCount: this.charts.length
      });
      return;
    }

    const [wChart, tChart] = this.charts;

    // Update Workload Chart
    wChart.data.labels = metrics.workload.map(w => w.user || 'Unassigned');
    wChart.data.datasets = [{
      data: metrics.workload.map(w => w.count),
      backgroundColor: ['#135BEC', '#34C759', '#FF9F0A', '#FF3B30', '#AF52DE'],
      borderWidth: 0,
      hoverOffset: 4
    }];
    wChart.update();

    // Update Throughput Chart
    tChart.data.labels = metrics.weeklyThroughput.map(w => w.week);
    tChart.data.datasets = [{
      label: 'Completed Tasks',
      data: metrics.weeklyThroughput.map(w => w.count),
      backgroundColor: '#135BEC',
      borderRadius: 4,
      barThickness: 24
    }];
    tChart.update();
  }


  protected formatTime(mins: number): string {
    if (mins < 60) return mins + ' m';
    const h = Math.floor(mins / 60);
    return h + 'h ' + (mins % 60) + ' m';
  }


  protected getTrend(current: number, prev: number): { value: string; isPositive: boolean; isNeutral: boolean } {
    if (prev === 0) return { value: '0%', isPositive: true, isNeutral: true };
    const diff = ((current - prev) / prev) * 100;
    const absDiff = Math.abs(diff).toFixed(0);
    return {
      value: (diff > 0 ? '+' : '-') + absDiff + '%',
      isPositive: diff > 0,
      isNeutral: diff === 0
    };
  }

  protected formatDays(days: number): string {
    if (days >= 1) return `${days.toFixed(1)}d`;
    if (days > 1 / 24) return `${Math.round(days * 24)}h`;
    if (days > 1 / 1440) return `${Math.round(days * 1440)}m`;
    return '0m';
  }

  protected nextInsight(): void {
    const total = this.metrics()?.smartInsights?.detailedInsights?.length || 0;
    if (total === 0) return;
    this.currentInsightIndex.update(i => (i + 1) % total);
  }

  protected prevInsight(): void {
    const total = this.metrics()?.smartInsights?.detailedInsights?.length || 0;
    if (total === 0) return;
    this.currentInsightIndex.update(i => (i - 1 + total) % total);
  }

  protected setInsight(index: number): void {
    this.currentInsightIndex.set(index);
  }
}

