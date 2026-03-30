export type TaskStatus = 'todo' | 'in-progress' | 'review' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';

export interface SubTask {
    id: string;
    title: string;
    completed: boolean;
    subtasks?: SubTask[];
    isExpanded?: boolean;
}

export interface TaskComment {
    id: string;
    userId: string;
    userName: string;
    avatarColor: string;
    text: string;
    timestamp: string;
    editedAt?: string;
}

export interface TaskAttachment {
    id: string;
    name: string;
    size: number;
    type: string;
    data: string; // base64
    uploadedAt: string;
}

export interface TimeEntry {
    id: string;
    taskId: string;
    userId: string;
    startTime: string;
    endTime?: string;
    duration: number; // minutes
}

export interface Task {
    id: string;
    workspaceId: string;
    projectId: string;
    columnId: string;
    title: string;
    description: string;
    status: TaskStatus;
    priority: TaskPriority;
    assigneeIds: string[];
    dueDate?: string;
    timeEstimate?: string;
    tags: string[];
    subtasks: SubTask[];
    isExpanded?: boolean;
    comments: TaskComment[];
    attachments: TaskAttachment[];
    timeEntries: TimeEntry[];
    dependencies: string[];
    /** blockedBy: IDs of tasks that must be Done before this task can start */
    blockedBy: string[];
    /** blocks: IDs of tasks that this task is blocking */
    blocks: string[];
    order: number;
    createdAt: string;
    updatedAt: string;
    createdBy: string;
}
