export type ProjectStatus = 'planning' | 'active' | 'review' | 'done' | 'archived';

export interface ProjectMember {
    userId: string;
    name: string;
    avatarColor: string;
    role: string;
}

export interface Project {
    id: string;
    workspaceId: string;
    name: string;
    description: string;
    emoji: string;
    color: string;
    status: ProjectStatus;
    progress: number;
    startDate: string;
    endDate: string;
    members: ProjectMember[];
    isPinned: boolean;
    createdAt: string;
    updatedAt: string;
}
