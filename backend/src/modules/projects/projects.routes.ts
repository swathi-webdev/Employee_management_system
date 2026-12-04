import { Role } from '@prisma/client';
import { Router } from 'express';
import {
  authenticate,
  requirePasswordChanged,
  requireRole,
  verifyCsrf
} from '../../middleware/auth.js';
import { validateRequest } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { projectsController } from './projects.controller.js';
import {
  addProjectMemberSchema,
  createProjectSchema,
  listProjectsQuerySchema,
  projectIdParamSchema,
  projectMemberParamSchema,
  updateProjectSchema
} from './projects.validation.js';

export const projectsRouter = Router();

projectsRouter.use(authenticate, verifyCsrf, requirePasswordChanged);

projectsRouter.get(
  '/',
  validateRequest({ query: listProjectsQuerySchema }),
  asyncHandler(projectsController.list)
);

projectsRouter.get(
  '/next-code',
  requireRole(Role.ADMIN),
  asyncHandler(projectsController.nextCode)
);

projectsRouter.get(
  '/:id',
  validateRequest({ params: projectIdParamSchema }),
  asyncHandler(projectsController.getById)
);

projectsRouter.post(
  '/',
  requireRole(Role.ADMIN),
  validateRequest({ body: createProjectSchema }),
  asyncHandler(projectsController.create)
);

projectsRouter.patch(
  '/:id',
  requireRole(Role.ADMIN),
  validateRequest({ params: projectIdParamSchema, body: updateProjectSchema }),
  asyncHandler(projectsController.update)
);

projectsRouter.delete(
  '/:id',
  requireRole(Role.ADMIN),
  validateRequest({ params: projectIdParamSchema }),
  asyncHandler(projectsController.remove)
);

projectsRouter.get(
  '/:id/members',
  validateRequest({ params: projectIdParamSchema }),
  asyncHandler(projectsController.listMembers)
);

projectsRouter.post(
  '/:id/members',
  requireRole(Role.ADMIN),
  validateRequest({ params: projectIdParamSchema, body: addProjectMemberSchema }),
  asyncHandler(projectsController.addMember)
);

projectsRouter.delete(
  '/:id/members/:employeeId',
  requireRole(Role.ADMIN),
  validateRequest({ params: projectMemberParamSchema }),
  asyncHandler(projectsController.removeMember)
);
