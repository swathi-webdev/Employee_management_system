import { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { getParam } from '../../utils/request.js';
import { leavesService } from './leaves.service.js';

export const leavesController = {
  async listTypes(_req: Request, res: Response) {
    const types = await leavesService.listLeaveTypes();
    return sendSuccess(res, types, 'Leave types retrieved');
  },

  async createType(req: Request, res: Response) {
    const created = await leavesService.createLeaveType(req.authUser!.id, req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, created, 'Leave type created', 201);
  },

  async listBalances(req: Request, res: Response) {
    const balances = await leavesService.listBalances(req.authUser!, req.query);
    return sendSuccess(res, balances, 'Leave balances retrieved');
  },

  async listRequests(req: Request, res: Response) {
    const { items, meta } = await leavesService.listRequests(req.authUser!, req.query);
    return sendSuccess(res, items, 'Leave requests retrieved', 200, meta);
  },

  async submitRequest(req: Request, res: Response) {
    const created = await leavesService.submitRequest(req.authUser!, req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, created, 'Leave request submitted', 201);
  },

  async approveRequest(req: Request, res: Response) {
    const updated = await leavesService.approveRequest(
      req.authUser!.id,
      getParam(req, 'id'),
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      }
    );
    return sendSuccess(res, updated, 'Leave request approved');
  },

  async rejectRequest(req: Request, res: Response) {
    const updated = await leavesService.rejectRequest(
      req.authUser!.id,
      getParam(req, 'id'),
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      }
    );
    return sendSuccess(res, updated, 'Leave request rejected');
  },

  async cancelRequest(req: Request, res: Response) {
    const updated = await leavesService.cancelRequest(req.authUser!, getParam(req, 'id'), {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, updated, 'Leave request cancelled');
  }
};
