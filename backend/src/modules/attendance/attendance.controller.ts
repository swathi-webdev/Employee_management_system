import { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { getParam } from '../../utils/request.js';
import { attendanceService } from './attendance.service.js';

export const attendanceController = {
  async getToday(req: Request, res: Response) {
    const result = await attendanceService.getTodayStatus(req.authUser!);
    return sendSuccess(res, result, "Today's attendance status retrieved");
  },

  async punchIn(req: Request, res: Response) {
    const record = await attendanceService.punchIn(req.authUser!, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, record, 'Punched in successfully', 201);
  },

  async punchOut(req: Request, res: Response) {
    const record = await attendanceService.punchOut(req.authUser!, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, record, 'Punched out successfully');
  },

  async list(req: Request, res: Response) {
    const { items, meta } = await attendanceService.list(req.authUser!, req.query);
    return sendSuccess(res, items, 'Attendance records retrieved', 200, meta);
  },

  async createLateRequest(req: Request, res: Response) {
    const created = await attendanceService.createLateRequest(req.authUser!, req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, created, 'Late punch-in request submitted', 201);
  },

  async listLateRequests(req: Request, res: Response) {
    const { items, meta } = await attendanceService.listLateRequests(req.authUser!, req.query);
    return sendSuccess(res, items, 'Late punch-in requests retrieved', 200, meta);
  },

  async approveLateRequest(req: Request, res: Response) {
    const updated = await attendanceService.approveLateRequest(
      req.authUser!.id,
      getParam(req, 'id'),
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      }
    );
    return sendSuccess(res, updated, 'Late punch-in request approved');
  },

  async rejectLateRequest(req: Request, res: Response) {
    const updated = await attendanceService.rejectLateRequest(
      req.authUser!.id,
      getParam(req, 'id'),
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      }
    );
    return sendSuccess(res, updated, 'Late punch-in request rejected');
  }
};
