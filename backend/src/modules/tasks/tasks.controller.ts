import { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { getParam } from '../../utils/request.js';
import { tasksService } from './tasks.service.js';

export const tasksController = {
  async list(req: Request, res: Response) {
    const { items, meta } = await tasksService.list(req.authUser!, req.query);
    return sendSuccess(res, items, 'Tasks retrieved', 200, meta);
  },

  async getById(req: Request, res: Response) {
    const task = await tasksService.getById(req.authUser!, getParam(req, 'id'));
    return sendSuccess(res, task, 'Task retrieved');
  },

  async create(req: Request, res: Response) {
    const task = await tasksService.create(req.authUser!, req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, task, 'Task created', 201);
  },

  async update(req: Request, res: Response) {
    const task = await tasksService.update(req.authUser!, getParam(req, 'id'), req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, task, 'Task updated');
  },

  async updateStatus(req: Request, res: Response) {
    const task = await tasksService.updateStatus(
      req.authUser!,
      getParam(req, 'id'),
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      }
    );
    return sendSuccess(res, task, 'Task status updated');
  },

  async listHistory(req: Request, res: Response) {
    const history = await tasksService.listHistory(req.authUser!, getParam(req, 'id'));
    return sendSuccess(res, history, 'Task history retrieved');
  },

  async listComments(req: Request, res: Response) {
    const comments = await tasksService.listComments(req.authUser!, getParam(req, 'id'));
    return sendSuccess(res, comments, 'Task comments retrieved');
  },

  async addComment(req: Request, res: Response) {
    const comment = await tasksService.addComment(req.authUser!, getParam(req, 'id'), req.body);
    return sendSuccess(res, comment, 'Comment added', 201);
  }
};
