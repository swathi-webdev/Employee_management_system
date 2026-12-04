import { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { auditLogsService } from './audit-logs.service.js';

export const auditLogsController = {
  async list(req: Request, res: Response) {
    const { items, meta } = await auditLogsService.list(req.query);
    return sendSuccess(res, items, 'Audit logs retrieved', 200, meta);
  },

  async getSettings(_req: Request, res: Response) {
    const settings = await auditLogsService.getSettings();
    return sendSuccess(res, settings, 'Organization settings retrieved');
  },

  async updateSettings(req: Request, res: Response) {
    const updated = await auditLogsService.updateSettings(req.authUser!.id, req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, updated, 'Organization settings updated');
  }
};
