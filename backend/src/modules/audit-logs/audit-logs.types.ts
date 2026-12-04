export interface AuditLogDTO {
  id: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeState: unknown;
  afterState: unknown;
  ipAddress: string | null;
  createdAt: Date;
}

export interface OrganizationSettingDTO {
  id: string;
  organizationName: string;
  timezone: string;
  punchInCutoffTime: string;
  lateGraceMinutes: number;
  updatedAt: Date;
}
