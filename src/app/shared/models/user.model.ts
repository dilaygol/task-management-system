export enum Role {
  Admin = 'Admin',
  ProjectLead = 'ProjectLead',
  Developer = 'Developer',
  Viewer = 'Viewer'
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  workspaceId?: string;
  avatarColor: string;
  createdAt: string;
  lastActiveAt?: string;
}
