import { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { getParam } from '../../utils/request.js';
import { permissionsService } from './permissions.service.js';

export const permissionsController = {
  async list(req: Request, res: Response) {
    const { items, meta } = await permissionsService.list(req.authUser!, req.query);
    return sendSuccess(res, items, 'Permission requests retrieved', 200, meta);
  },

  async submit(req: Request, res: Response) {
    const created = await permissionsService.submit(req.authUser!, req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, created, 'Permission request submitted', 201);
  },

  async approve(req: Request, res: Response) {
    const updated = await permissionsService.review(
      req.authUser!.id,
      getParam(req, 'id'),
      'APPROVED',
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      }
    );
    return sendSuccess(res, updated, 'Permission request approved');
  },

  async reject(req: Request, res: Response) {
    const updated = await permissionsService.review(
      req.authUser!.id,
      getParam(req, 'id'),
      'REJECTED',
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      }
    );
    return sendSuccess(res, updated, 'Permission request rejected');
  },

  async cancel(req: Request, res: Response) {
    const updated = await permissionsService.cancel(req.authUser!, getParam(req, 'id'), {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, updated, 'Permission request cancelled');
  }
};
