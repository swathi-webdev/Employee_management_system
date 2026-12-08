import { recordAuditLog } from '../../utils/audit.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { invalidateOrgConfigCache } from '../attendance/attendance.repository.js';
import { auditLogsRepository } from './audit-logs.repository.js';
import { ListAuditLogsQuery, UpdateSettingsInput } from './audit-logs.validation.js';

export const auditLogsService = {
  async list(query: ListAuditLogsQuery) {
    const { page, limit, skip } = parsePagination(query as Record<string, unknown>);
    const { items, total } = await auditLogsRepository.findMany({
      action: query.action,
      entityType: query.entityType,
      actorUserId: query.actorUserId,
      skip,
      take: limit
    });

    return {
      items,
      meta: buildPaginationMeta(total, page, limit)
    };
  },

  getSettings() {
    return auditLogsRepository.getOrCreateSettings();
  },

  async updateSettings(
    actorUserId: string,
    input: UpdateSettingsInput,
    meta: { ipAddress?: string; userAgent?: string }
  ) {
    const existing = await auditLogsRepository.getOrCreateSettings();
    const updated = await auditLogsRepository.updateSettings(existing.id, {
      ...(input.organizationName !== undefined
        ? { organizationName: input.organizationName }
        : {}),
      ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
      ...(input.punchInCutoffTime !== undefined
        ? { punchInCutoffTime: input.punchInCutoffTime }
        : {}),
      ...(input.lateGraceMinutes !== undefined
        ? { lateGraceMinutes: input.lateGraceMinutes }
        : {}),
      updatedBy: { connect: { id: actorUserId } }
    });
    invalidateOrgConfigCache();

    await recordAuditLog({
      actorUserId,
      action: 'ORGANIZATION_SETTINGS_UPDATED',
      entityType: 'ORGANIZATION_SETTING',
      entityId: updated.id,
      beforeState: {
        organizationName: existing.organizationName,
        timezone: existing.timezone,
        punchInCutoffTime: existing.punchInCutoffTime,
        lateGraceMinutes: existing.lateGraceMinutes
      },
      afterState: {
        organizationName: updated.organizationName,
        timezone: updated.timezone,
        punchInCutoffTime: updated.punchInCutoffTime,
        lateGraceMinutes: updated.lateGraceMinutes
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    return updated;
  }
};
