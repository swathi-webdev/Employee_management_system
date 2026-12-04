import { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { getParam } from '../../utils/request.js';
import { followupsService } from './followups.service.js';

export const followupsController = {
  async list(req: Request, res: Response) {
    const { items, meta } = await followupsService.list(req.authUser!, req.query);
    return sendSuccess(res, items, 'Follow-ups retrieved', 200, meta);
  },

  async getById(req: Request, res: Response) {
    const item = await followupsService.getById(req.authUser!, getParam(req, 'id'));
    return sendSuccess(res, item, 'Follow-up retrieved');
  },

  async create(req: Request, res: Response) {
    const created = await followupsService.create(req.authUser!, req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, created, 'Follow-up created', 201);
  },

  async update(req: Request, res: Response) {
    const updated = await followupsService.update(
      req.authUser!,
      getParam(req, 'id'),
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      }
    );
    return sendSuccess(res, updated, 'Follow-up updated');
  }
};
