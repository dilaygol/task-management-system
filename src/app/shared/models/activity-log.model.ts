export interface ActivityLog {
    id: string;
    taskId: string;
    projectId?: string;
    action: string;
    fromColumn: string;
    toColumn: string;
    userId: string;
    userName: string;
    timestamp: string;
}
