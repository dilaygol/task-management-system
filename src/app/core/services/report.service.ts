import { Injectable, inject } from '@angular/core';
import { BoardService } from './board.service';
import { WorkspaceService } from './workspace.service';
import { ActivityService } from './activity.service';
import { ProjectService } from './project.service';
import { AuthService } from './auth.service';
import type { Task } from '../../shared/models/task.model';
import type { ActivityLog } from '../../shared/models/activity-log.model';

export interface FilterParams {
    workspaceId?: string;
    projectId?: string;
    startDate: string;
    endDate: string;
    period?: 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';
}

export interface ProjectMetrics {
    totalTasks: number;
    completedTasks: number;
    overdueTasks: number;
    totalTimeSpent: number;
    avgCycleTime: number;
    avgLeadTime: number;
}

export interface WeeklyThroughput {
    week: string;
    count: number;
}

export interface AdvancedMetrics {
    cycleTime: number;
    cycleTimePrev: number;
    leadTime: number;
    leadTimePrev: number;
    throughput: number;
    throughputPrev: number;
    totalTimeSpent: number; // in mins
    totalTimeSpentPrev: number; // in mins
    activeTasks: number;
    activeTasksPrev: number;
    workload: WorkloadData[];
    smartInsights: SmartInsights;
    weeklyThroughput: WeeklyThroughput[];
}


export interface WorkloadData {
    user: string;
    count: number;
    percentage: number;
    color: string;
}


export interface DetailedInsight {
    type: 'bottleneck' | 'workload' | 'prediction' | 'stale' | 'overdue';

    message: string;
    actionItem?: string;
    priority: 'low' | 'medium' | 'high';
}

export interface SmartInsights {
    estimatedCompletion: string; // e.g. "2 days 4 hours"
    isOnTrack: boolean;
    suggestion: string;
    detailedInsights: DetailedInsight[];
}


@Injectable({ providedIn: 'root' })
export class ReportService {
    private readonly board = inject(BoardService);
    private readonly ws = inject(WorkspaceService);
    private readonly projectService = inject(ProjectService);
    private readonly auth = inject(AuthService);
    private readonly activityService = inject(ActivityService);

    getProjectMetrics(projectId: string): ProjectMetrics {
        const tasks = this.board.getTasks(projectId);
        const activities = this.board.getActivities(projectId);
        const columns = this.board.getColumns(projectId);
        const now = Date.now();

        const completed = tasks.filter(t => t.status === 'done');
        const overdue = tasks.filter(t => t.dueDate && new Date(t.dueDate).getTime() < now && t.status !== 'done');
        const totalTime = tasks.reduce((sum, t) => sum + (t.timeEntries?.reduce((s, e) => s + e.duration, 0) ?? 0), 0);

        // Column IDs
        const doneColIds = columns.filter(c => c.name === 'Done').map(c => c.id);

        // Cycle time: from "In Progress" start to "Done" (using activities)
        const cycleTimes = this.calculateCycleTimes(activities, columns);
        const avgCycle = cycleTimes.length > 0 ? cycleTimes.reduce((a, b) => a + b, 0) / cycleTimes.length : 0;

        // Lead time: from creation to "Done"
        const leadTimes = completed.map(t => {
            const created = new Date(t.createdAt).getTime();
            // Find the first time it moved into a 'Done' column
            const doneActivity = activities
                .filter(a => a.taskId === t.id && a.action === 'moved' && doneColIds.includes(a.toColumn))
                .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())[0];

            const doneTime = doneActivity ? new Date(doneActivity.timestamp).getTime() : now;
            return Math.max(0, (doneTime - created) / 86400000); // days
        });
        const avgLead = leadTimes.length > 0 ? leadTimes.reduce((a, b) => a + b, 0) / leadTimes.length : 0;

        return {
            totalTasks: tasks.length, completedTasks: completed.length,
            overdueTasks: overdue.length, totalTimeSpent: totalTime,
            avgCycleTime: Math.round(avgCycle * 10) / 10,
            avgLeadTime: Math.round(avgLead * 10) / 10
        };
    }

    getWeeklyThroughput(params: FilterParams, weeks: number = 4): WeeklyThroughput[] {
        const result: WeeklyThroughput[] = [];
        const now = Date.now();

        for (let i = weeks - 1; i >= 0; i--) {
            const weekStart = now - (i + 1) * 7 * 86400000;
            const weekEnd = now - i * 7 * 86400000;
            const count = this.calculateThroughput(params, weekStart, weekEnd);
            
            // Format labels as "DD MMM - DD MMM"
            const fmt = (ts: number) => {
                const d = new Date(ts);
                return `${d.getDate()} ${d.toLocaleString('en-US', { month: 'short' })}`;
            };
            const label = `${fmt(weekStart)} - ${fmt(weekEnd)}`;
            
            result.push({ week: label, count });
        }
        return result;
    }

    getColumnBottleneck(projectId: string): { name: string; avgWait: number }[] {
        const columns = this.board.getColumns(projectId);
        const tasks = this.board.getTasks(projectId);
        return columns.map(c => ({
            name: c.name,
            avgWait: tasks.filter(t => t.columnId === c.id).length
        }));
    }

    private getDateBoundaries(params: FilterParams) {
        const endDay = new Date(params.endDate);
        endDay.setHours(23, 59, 59, 999);
        const end = endDay.getTime();

        let start: number;
        if (params.period === 'daily') {
            const s = new Date(endDay);
            s.setHours(0, 0, 0, 0);
            start = s.getTime();
        } else if (params.period === 'weekly') {
            start = end - (7 * 86400000) + 1;
        } else if (params.period === 'monthly') {
            start = end - (30 * 86400000) + 1;
        } else if (params.period === 'yearly') {
            start = end - (365 * 86400000) + 1;
        } else {
            start = new Date(params.startDate).getTime();
        }

        const periodSpan = end - start;
        const prevEnd = start - 1;
        const prevStart = prevEnd - periodSpan;

        return { start, end, prevStart, prevEnd };
    }

    private getFilteredActivities(params: FilterParams, start: number, end: number): ActivityLog[] {
        let activities: ActivityLog[] = [];
        if (params.projectId) {
            activities = this.board.getActivities(params.projectId).map(a => ({ ...a, projectId: params.projectId }));
        } else if (params.workspaceId) {
            const projects = this.projectService.getProjectsByWorkspaceId(params.workspaceId);
            for (const p of projects) {
                const projActivities = this.board.getActivities(p.id).map(a => ({ ...a, projectId: p.id }));
                activities = [...activities, ...projActivities];
            }
        }
        const existingTasks = this.getFilteredTasks(params, 0, Date.now() + 86400000);
        const taskIds = new Set(existingTasks.map(t => t.id));

        return activities.filter((a: ActivityLog) => {
            const t = new Date(a.timestamp).getTime();
            return t >= start && t <= end && taskIds.has(a.taskId);
        });
    }

    private getFilteredTasks(params: FilterParams, start: number, end: number): Task[] {
        let tasks: Task[] = [];
        if (params.projectId) {
            tasks = this.board.getTasks(params.projectId);
        } else if (params.workspaceId) {
            const projects = this.projectService.getProjectsByWorkspaceId(params.workspaceId);
            for (const p of projects) {
                tasks = [...tasks, ...this.board.getTasks(p.id)];
            }
        } else {
            // All workspaces? Return empty for now as it doesn't make sense to fetch *all* tasks across all workspaces in this app
            tasks = [];
        }

        // Filter tasks that existed or were completed within the period
        return tasks.filter((t: Task) => { // Changed (t: any) to (t: Task)
            const createdAt = new Date(t.createdAt).getTime();
            return createdAt <= end;
        });
    }

    getAdvancedMetrics(params: FilterParams): AdvancedMetrics {
        const bounds = this.getDateBoundaries(params);

        const currentActivities = this.getFilteredActivities(params, bounds.start, bounds.end);
        const prevActivities = this.getFilteredActivities(params, bounds.prevStart, bounds.prevEnd);

        const currentTasks = this.getFilteredTasks(params, bounds.start, bounds.end);
        const prevTasks = this.getFilteredTasks(params, bounds.prevStart, bounds.prevEnd);

        const cycleTime = this.calculateCycleTime(params);
        const cycleTimePrev = this.calculateCycleTime({ ...params, startDate: new Date(bounds.prevStart).toISOString(), endDate: new Date(bounds.prevEnd).toISOString() });

        const leadTime = this.calculateLeadTime(params);
        const leadTimePrev = this.calculateLeadTime({ ...params, startDate: new Date(bounds.prevStart).toISOString(), endDate: new Date(bounds.prevEnd).toISOString() });

        // Throughput: Fixed last 7 days regardless of period
        const sevenDaysMs = 7 * 86400000;
        const now = new Date().getTime();
        const start7 = now - sevenDaysMs;
        const startPrev7 = start7 - sevenDaysMs;

        const throughput = this.calculateThroughput(params, start7, now);
        const throughputPrev = this.calculateThroughput(params, startPrev7, start7);

        const activeTasks = this.getFilteredTasks(params, bounds.start, bounds.end).filter(t => t.status !== 'done').length;
        const activeTasksPrev = this.getFilteredTasks(params, bounds.prevStart, bounds.prevEnd).filter(t => t.status !== 'done').length;

        return {
            cycleTime, cycleTimePrev,
            leadTime, leadTimePrev,
            throughput,
            throughputPrev,
            totalTimeSpent: this.getTotalTimeSpent(params),
            totalTimeSpentPrev: this.getTotalTimeSpent({ ...params, startDate: new Date(bounds.prevStart).toISOString(), endDate: new Date(bounds.prevEnd).toISOString() }),
            activeTasks,
            activeTasksPrev,
            workload: this.getWorkloadDistribution(params),
            smartInsights: this.getSmartInsights(params),
            weeklyThroughput: this.getWeeklyThroughput(params)
        };
    }

    private calculateCycleTime(params: FilterParams): number {
        const bounds = this.getDateBoundaries(params);
        const tasks = this.getFilteredTasks(params, bounds.start, bounds.end).filter(t => t.status === 'done');
        
        // Fetch all activities for these tasks across the relevant projects
        let allActivities: ActivityLog[] = [];
        if (params.projectId) {
            allActivities = this.board.getActivities(params.projectId);
        } else if (params.workspaceId) {
            const projects = this.projectService.getProjectsByWorkspaceId(params.workspaceId);
            for (const p of projects) {
                allActivities = [...allActivities, ...this.board.getActivities(p.id)];
            }
        }

        let totalDays = 0;
        let count = 0;

        for (const t of tasks) {
            const cols = this.board.getColumns(t.projectId);
            const doneColIds = cols.filter(c => c.name === 'Done').map(c => c.id);
            const inProgressColIds = cols.filter(c => c.name === 'In Progress').map(c => c.id);

            // Find the *first* time it entered In Progress
            const inProgressLog = allActivities
                .filter(a => a.taskId === t.id && inProgressColIds.includes(a.toColumn))
                .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())[0];

            // Find the *first* time it entered Done
            const doneLog = allActivities
                .filter(a => a.taskId === t.id && doneColIds.includes(a.toColumn))
                .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())[0];

            if (doneLog && inProgressLog) {
                const doneTime = new Date(doneLog.timestamp).getTime();
                const inProgressTime = new Date(inProgressLog.timestamp).getTime();
                
                // If it was completed in the current period
                if (doneTime >= bounds.start && doneTime <= bounds.end && doneTime > inProgressTime) {
                    totalDays += (doneTime - inProgressTime) / 86400000;
                    count++;
                }
            }
        }
        return count > 0 ? totalDays / count : 0;
    }

    private calculateLeadTime(params: FilterParams): number {
        const bounds = this.getDateBoundaries(params);
        const tasks = this.getFilteredTasks(params, bounds.start, bounds.end).filter(t => t.status === 'done');
        
        let allActivities: ActivityLog[] = [];
        if (params.projectId) {
            allActivities = this.board.getActivities(params.projectId);
        } else if (params.workspaceId) {
            const projects = this.projectService.getProjectsByWorkspaceId(params.workspaceId);
            for (const p of projects) {
                allActivities = [...allActivities, ...this.board.getActivities(p.id)];
            }
        }

        let totalDays = 0;
        let count = 0;

        for (const t of tasks) {
            const cols = this.board.getColumns(t.projectId);
            const doneColIds = cols.filter(c => c.name === 'Done').map(c => c.id);
            
            // Find the *first* time it entered Done
            const doneLog = allActivities
                .filter(a => a.taskId === t.id && doneColIds.includes(a.toColumn))
                .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())[0];

            if (doneLog) {
                const createdAt = new Date(t.createdAt).getTime();
                const doneTime = new Date(doneLog.timestamp).getTime();
                if (doneTime >= bounds.start && doneTime <= bounds.end && doneTime > createdAt) {
                    totalDays += (doneTime - createdAt) / 86400000;
                    count++;
                }
            }
        }
        return count > 0 ? totalDays / count : 0;
    }

    private getTotalTimeSpent(params: FilterParams): number {
        const bounds = this.getDateBoundaries(params);
        const tasks = this.getFilteredTasks(params, bounds.start, bounds.end);
        let totalMins = 0;

        for (const t of tasks) {
            if (t.timeEntries) {
                for (const e of t.timeEntries) {
                    const eTime = new Date(e.startTime).getTime();
                    // Just count everything if it falls in bound
                    if (eTime >= bounds.start && eTime <= bounds.end) {
                        totalMins += e.duration;
                    }
                }
            }
        }
        return totalMins;
    }


    private getWorkloadDistribution(params: FilterParams): WorkloadData[] {
        const bounds = this.getDateBoundaries(params);
        const tasks = this.getFilteredTasks(params, bounds.start, bounds.end).filter(t => t.status !== 'done');

        const distribution = new Map<string, number>();
        let totalAssigned = 0;

        for (const t of tasks) {
            if (t.assigneeIds && t.assigneeIds.length > 0) {
                for (const aId of t.assigneeIds) {
                    const count = distribution.get(aId) || 0;
                    distribution.set(aId, count + 1);
                    totalAssigned++;
                }
            }
        }

        const result: WorkloadData[] = [];
        const colors = ['#135BEC', '#34C759', '#FF9F0A', '#FF3B30', '#AF52DE'];
        let colorIndex = 0;

        const users = this.auth.getAllUsers();
        const userMap = new Map(users.map(u => [u.id, u.name]));

        distribution.forEach((count, userId) => {
            result.push({
                user: userMap.get(userId) || `User (${userId.substring(0, 4)})`,
                count,
                percentage: totalAssigned > 0 ? (count / totalAssigned) * 100 : 0,
                color: colors[colorIndex++ % colors.length]
            });
        });

        return result;
    }

    private calculateThroughput(params: FilterParams, start?: number, end?: number): number {
        let activities: ActivityLog[] = [];
        if (start !== undefined && end !== undefined) {
            activities = this.getFilteredActivities(params, start, end);
        } else {
            const bounds = this.getDateBoundaries(params);
            activities = this.getFilteredActivities(params, bounds.start, bounds.end);
        }

        if (activities.length === 0) return 0;

        // Cache columns for each project involved to avoid redundant lookups
        const projectColsMap = new Map<string, string[]>();
        const doneNames = ['done', 'completed', 'finished', 'tamamlandı', 'bitti', 'tamamlanan', 'yapıldı'];

        const getDoneIds = (projId?: string) => {
            if (!projId) return [];
            if (projectColsMap.has(projId)) return projectColsMap.get(projId)!;
            
            const cols = this.board.getColumns(projId);
            const ids = cols
                .filter(c => doneNames.includes(c.name.toLowerCase().trim()))
                .map(c => c.id);
            projectColsMap.set(projId, ids);
            return ids;
        };

        const entries = activities.filter(a => {
            const projId = a.projectId || params.projectId;
            const doneColIds = getDoneIds(projId);
            if (doneColIds.length === 0) return false;
            
            const isMovedToDone = a.action === 'moved' && doneColIds.includes(a.toColumn);
            const isCreatedInDone = a.action === 'created' && doneColIds.includes(a.toColumn);
            return isMovedToDone || isCreatedInDone;
        });

        const exits = activities.filter(a => {
            const projId = a.projectId || params.projectId;
            const doneColIds = getDoneIds(projId);
            if (doneColIds.length === 0) return false;
            
            return a.action === 'moved' && doneColIds.includes(a.fromColumn) && !doneColIds.includes(a.toColumn);
        });

        const netCount = entries.length - exits.length;

        if (netCount !== 0) {
            console.log(`Throughput calculation: Found ${entries.length} entries and ${exits.length} exits. Net: ${netCount}`);
        }

        return Math.max(0, netCount);
    }

    private getSmartInsights(params: FilterParams): SmartInsights {
        const metrics = this.getAdvancedMetricsMockless(params);
        const cycleTrend = ((metrics.cycleTime - metrics.cycleTimePrev) / (metrics.cycleTimePrev || 1)) * 100;

        let suggestion = "Weekly performance is stable. Great progress!";
        let isOnTrack = true;
        const detailed: DetailedInsight[] = [];

        // 1. Cycle Time Trend
        if (cycleTrend > 15) {
            suggestion = "Cycle time increased significantly. Team might be over capacity.";
            isOnTrack = false;
        }

        // 2. Bottleneck Detection
        if (params.projectId) {
            const columns = this.board.getColumns(params.projectId);
            const tasks = this.board.getTasks(params.projectId);
            
            for (const col of columns) {
                const count = tasks.filter(t => t.columnId === col.id).length;
                if (col.wipLimit > 0 && count >= col.wipLimit) {
                    detailed.push({
                        type: 'bottleneck',
                        message: `Critical path blocked at ${col.name} column.`,
                        actionItem: `Increase WIP limit or reassign tasks from ${col.name}.`,
                        priority: 'high'
                    });
                    isOnTrack = false;
                }
            }
        }

        // 3. Workload Balance Analysis
        const workload = this.getWorkloadDistribution(params);
        const overboardMember = workload.find(w => w.percentage > 40);
        if (overboardMember) {
            detailed.push({
                type: 'workload',
                message: `${overboardMember.user} is handling ${overboardMember.count} tasks (${overboardMember.percentage.toFixed(0)}% of workload).`,
                actionItem: "Redistribute tasks to other team members.",
                priority: 'medium'
            });
        }

        // 4. Stale Task Detection
        const allTasks = this.getFilteredTasks(params, 0, Date.now());
        const staleTasks = allTasks.filter(t => {
            const lastUpdated = new Date(t.updatedAt || t.createdAt).getTime();
            return t.status !== 'done' && (Date.now() - lastUpdated) > 3 * 86400000; // 3 days
        });

        if (staleTasks.length > 0) {
            detailed.push({
                type: 'stale',
                message: `${staleTasks.length} tasks haven't moved in over 3 days.`,
                actionItem: "Check in on progress or re-prioritize.",
                priority: 'low'
            });
        }

        // 5. Overdue Task Detection
        const overdueTasks = allTasks.filter(t => {
            const dueDate = t.dueDate ? new Date(t.dueDate).getTime() : null;
            return t.status !== 'done' && dueDate && dueDate < Date.now();
        });

        if (overdueTasks.length > 0) {
            detailed.push({
                type: 'overdue',
                message: `There are ${overdueTasks.length} tasks with passed deadlines.`,
                actionItem: "Review overdue tasks and update their status or due dates.",
                priority: 'high'
            });
            isOnTrack = false;
        }

        // 6. Completion Prediction (Simulated)

        const mostUrgent = allTasks.filter(t => t.status !== 'done')
            .sort((a, b) => {
                const pMap: any = { 'critical': 0, 'high': 1, 'medium': 2, 'low': 3 };
                return (pMap[a.priority] ?? 2) - (pMap[b.priority] ?? 2);
            })[0];

        if (mostUrgent && metrics.cycleTime > 0) {
            // Simulated prediction: Based on avg cycle time and priority
            const baseEst = metrics.cycleTime;
            const priorityFactor = mostUrgent.priority === 'critical' ? 0.7 : (mostUrgent.priority === 'high' ? 0.9 : 1.2);
            const estDays = baseEst * priorityFactor;
            
            const hours = Math.floor((estDays % 1) * 24);
            const days = Math.floor(estDays);
            
            detailed.push({
                type: 'prediction',
                message: `Next priority: "${mostUrgent.title}"`,
                actionItem: `Estimated finish: ${days > 0 ? days + 'd ' : ''}${hours}h from now.`,
                priority: 'medium'
            });
        }

        // Project Completion Text
        const totalMins = Math.ceil(metrics.activeTasks * metrics.cycleTime * 1440);
        const daysTotal = Math.floor(totalMins / 1440);
        const hoursTotal = Math.floor((totalMins % 1440) / 60);
        const completionText = `${daysTotal} days ${hoursTotal} hours`;

        return {
            estimatedCompletion: completionText,
            isOnTrack,
            suggestion,
            detailedInsights: detailed
        };
    }



    private getAdvancedMetricsMockless(params: FilterParams) {
        const bounds = this.getDateBoundaries(params);
        const currentActivities = this.getFilteredActivities(params, bounds.start, bounds.end);
        const prevActivities = this.getFilteredActivities(params, bounds.prevStart, bounds.prevEnd);
        const currentTasks = this.getFilteredTasks(params, bounds.start, bounds.end);

        return {
            cycleTime: this.calculateCycleTime(params),
            cycleTimePrev: this.calculateCycleTime({ ...params, startDate: new Date(bounds.prevStart).toISOString(), endDate: new Date(bounds.prevEnd).toISOString() }),
            throughput: this.calculateThroughput(params),
            throughputPrev: this.calculateThroughput({
                ...params,
                startDate: new Date(bounds.prevStart).toISOString(),
                endDate: new Date(bounds.prevEnd).toISOString()
            }),
            activeTasks: currentTasks.filter(t => t.status !== 'done').length
        };
    }

    // LEGACY METHODS (kept for OverviewComponent and internal metrics)
    getEstimatedCompletion(projectId: string, taskId: string): string | null {
        const metrics = this.getProjectMetrics(projectId);
        if (metrics.avgCycleTime <= 0) return null;
        const est = new Date();
        est.setDate(est.getDate() + Math.ceil(metrics.avgCycleTime));
        return est.toISOString().split('T')[0];
    }

    private calculateCycleTimes(activities: ActivityLog[], columns: any[]): number[] {
        const inProgressColIds = columns.filter(c => c.name === 'In Progress').map(c => c.id);
        const doneColIds = columns.filter(c => c.name === 'Done').map(c => c.id);

        const taskTimings: Record<string, { inProgress?: number; done?: number }> = {};

        const sortedActivities = [...activities].sort((a, b) =>
            new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        );

        for (const a of sortedActivities) {
            if (a.action !== 'moved') continue;
            const ts = new Date(a.timestamp).getTime();

            if (!taskTimings[a.taskId]) taskTimings[a.taskId] = {};

            if (inProgressColIds.includes(a.toColumn) && !taskTimings[a.taskId].inProgress) {
                taskTimings[a.taskId].inProgress = ts;
            }

            if (doneColIds.includes(a.toColumn) && !taskTimings[a.taskId].done) {
                taskTimings[a.taskId].done = ts;
            }
        }
        return Object.values(taskTimings)
            .filter((t: any) => t.inProgress && t.done && t.done > t.inProgress)
            .map((t: any) => (t.done - t.inProgress) / 86400000);
    }
}
