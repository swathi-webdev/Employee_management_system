import { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { getParam } from '../../utils/request.js';
import { projectsService } from './projects.service.js';

export const projectsController = {
  async list(req: Request, res: Response) {
    const { items, meta } = await projectsService.list(req.authUser!, req.query);
    return sendSuccess(res, items, 'Projects retrieved', 200, meta);
  },

  async nextCode(_req: Request, res: Response) {
    const data = await projectsService.getNextCode();
    return sendSuccess(res, data, 'Next project code generated');
  },

  async getById(req: Request, res: Response) {
    const project = await projectsService.getById(req.authUser!, getParam(req, 'id'));
    return sendSuccess(res, project, 'Project retrieved');
  },

  async create(req: Request, res: Response) {
    const created = await projectsService.create(req.authUser!.id, req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, created, 'Project created', 201);
  },

  async update(req: Request, res: Response) {
    const updated = await projectsService.update(
      req.authUser!.id,
      getParam(req, 'id'),
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      }
    );
    return sendSuccess(res, updated, 'Project updated');
  },

  async remove(req: Request, res: Response) {
    await projectsService.remove(req.authUser!.id, getParam(req, 'id'), {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, null, 'Project archived');
  },

  async listMembers(req: Request, res: Response) {
    const members = await projectsService.listMembers(req.authUser!, getParam(req, 'id'));
    return sendSuccess(res, members, 'Project members retrieved');
  },

  async addMember(req: Request, res: Response) {
    const member = await projectsService.addMember(
      req.authUser!.id,
      getParam(req, 'id'),
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      }
    );
    return sendSuccess(res, member, 'Member assigned to project', 201);
  },

  async removeMember(req: Request, res: Response) {
    await projectsService.removeMember(
      req.authUser!.id,
      getParam(req, 'id'),
      getParam(req, 'employeeId'),
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      }
    );
    return sendSuccess(res, null, 'Member removed from project');
  }
};
