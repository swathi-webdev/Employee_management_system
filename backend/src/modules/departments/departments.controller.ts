import { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { getParam } from '../../utils/request.js';
import { departmentsService } from './departments.service.js';

export const departmentsController = {
  async list(req: Request, res: Response) {
    const { items, meta } = await departmentsService.list(req.query);
    return sendSuccess(res, items, 'Departments retrieved', 200, meta);
  },

  async getById(req: Request, res: Response) {
    const department = await departmentsService.getById(getParam(req, 'id'));
    return sendSuccess(res, department, 'Department retrieved');
  },

  async create(req: Request, res: Response) {
    const created = await departmentsService.create(req.authUser!.id, req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, created, 'Department created', 201);
  },

  async update(req: Request, res: Response) {
    const updated = await departmentsService.update(
      req.authUser!.id,
      getParam(req, 'id'),
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      }
    );
    return sendSuccess(res, updated, 'Department updated');
  },

  async remove(req: Request, res: Response) {
    await departmentsService.remove(req.authUser!.id, getParam(req, 'id'), {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, null, 'Department deleted');
  }
};
