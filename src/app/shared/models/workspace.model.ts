import { Role } from './user.model';

export interface WorkspaceMember {
    userId: string;
    name: string;
    email: string;
    role: Role;
    avatarColor: string;
    joinedAt: string;
}

export interface Workspace {
    id: string;
    name: string;
    slug: string;
    description?: string;
    ownerId: string;
    members: WorkspaceMember[];
    inviteCode: string;
    color: string;
    industry?: string;
    createdAt: string;
    updatedAt: string;
    lastVisitedAt?: string;
}
