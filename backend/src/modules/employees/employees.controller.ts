import { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { getParam } from '../../utils/request.js';
import { employeesService } from './employees.service.js';

export const employeesController = {
  async list(req: Request, res: Response) {
    const { items, meta } = await employeesService.list(req.query);
    return sendSuccess(res, items, 'Employees retrieved', 200, meta);
  },

  async getMyProfile(req: Request, res: Response) {
    const profile = await employeesService.getMyProfile(req.authUser!);
    return sendSuccess(res, profile, 'Profile retrieved');
  },

  async updateMyProfile(req: Request, res: Response) {
    const profile = await employeesService.updateMyProfile(req.authUser!, req.body);
    return sendSuccess(res, profile, 'Profile updated');
  },

  async getById(req: Request, res: Response) {
    const employee = await employeesService.getById(req.authUser!, getParam(req, 'id'));
    return sendSuccess(res, employee, 'Employee retrieved');
  },

  async create(req: Request, res: Response) {
    const result = await employeesService.create(req.authUser!.id, req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, result, 'Employee account created', 201);
  },

  async update(req: Request, res: Response) {
    const updated = await employeesService.update(
      req.authUser!.id,
      getParam(req, 'id'),
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      }
    );
    return sendSuccess(res, updated, 'Employee updated');
  },

  async updateStatus(req: Request, res: Response) {
    const updated = await employeesService.updateStatus(
      req.authUser!.id,
      getParam(req, 'id'),
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      }
    );
    return sendSuccess(res, updated, 'Employee status updated');
  }
};
