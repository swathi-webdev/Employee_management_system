import { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { getParam } from '../../utils/request.js';
import { reportsService } from './reports.service.js';
import { EmployeeReportQuery } from './reports.validation.js';

export const reportsController = {
  async adminDashboard(_req: Request, res: Response) {
    const data = await reportsService.getAdminDashboard();
    return sendSuccess(res, data, 'Admin dashboard summary retrieved');
  },

  async employeeDashboard(req: Request, res: Response) {
    const data = await reportsService.getEmployeeDashboard(req.authUser!);
    return sendSuccess(res, data, 'Employee dashboard summary retrieved');
  },

  async projectReport(req: Request, res: Response) {
    const data = await reportsService.getProjectReport(getParam(req, 'projectId'));
    return sendSuccess(res, data, 'Project report retrieved');
  },

  async employeeReport(req: Request, res: Response) {
    const data = await reportsService.getEmployeeReport(
      req.authUser!,
      getParam(req, 'employeeId'),
      req.query as unknown as EmployeeReportQuery
    );
    return sendSuccess(res, data, 'Employee report retrieved');
  }
};
