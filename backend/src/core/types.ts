export type Vertical = 'steel' | 'garments' | 'retail';
export type Portal = 'workspace' | 'platform';

export interface Tenant {
  id: string;
  name: string;
  vertical: Vertical;
  plan: 'Starter' | 'Growth' | 'Enterprise';
  status: 'active' | 'trial' | 'suspended';
  currency: string;
  address?: string;
  contactEmail?: string;
  createdAt: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  phone?: string;
  passwordHash: string;
  portal: Portal;
  /** Set for workspace users only. */
  tenantId?: string;
  roleId: string;
  status: 'active' | 'disabled';
  failedLogins: number;
  lockedUntil?: number;
  lastLoginAt?: string;
  createdAt: string;
}

export interface Role {
  id: string;
  /** null for platform roles. */
  tenantId: string | null;
  name: string;
  description: string;
  /** Built-in roles cannot be edited or deleted. */
  system: boolean;
  permissions: string[];
}

export interface Session {
  /** SHA-256 of the cookie token. The raw token is never stored. */
  id: string;
  userId: string;
  portal: Portal;
  createdAt: number;
  expiresAt: number;
  userAgent: string;
  ip: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  tenantId: string | null;
  userId: string;
  userName: string;
  action: string;
  target: string;
  detail?: string;
}

export type RecordData = Record<string, any>;
export interface Row extends RecordData {
  id: string;
  createdAt: string;
  createdBy: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface Database {
  version: number;
  tenants: Tenant[];
  users: User[];
  roles: Role[];
  sessions: Session[];
  audit: AuditEntry[];
  /** records[tenantId][moduleKey] */
  records: Record<string, Record<string, Row[]>>;
}
