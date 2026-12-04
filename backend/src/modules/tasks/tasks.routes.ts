import { Router } from 'express';
import { authenticate, requirePasswordChanged, verifyCsrf } from '../../middleware/auth.js';
import { validateRequest } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { tasksController } from './tasks.controller.js';
import {
  createTaskCommentSchema,
  createTaskSchema,
  listTasksQuerySchema,
  taskIdParamSchema,
  updateTaskSchema,
  updateTaskStatusSchema
} from './tasks.validation.js';

export const tasksRouter = Router();

tasksRouter.use(authenticate, verifyCsrf, requirePasswordChanged);

tasksRouter.get(
  '/',
  validateRequest({ query: listTasksQuerySchema }),
  asyncHandler(tasksController.list)
);

tasksRouter.get(
  '/:id',
  validateRequest({ params: taskIdParamSchema }),
  asyncHandler(tasksController.getById)
);

tasksRouter.post(
  '/',
  validateRequest({ body: createTaskSchema }),
  asyncHandler(tasksController.create)
);

tasksRouter.patch(
  '/:id',
  validateRequest({ params: taskIdParamSchema, body: updateTaskSchema }),
  asyncHandler(tasksController.update)
);

tasksRouter.patch(
  '/:id/status',
  validateRequest({ params: taskIdParamSchema, body: updateTaskStatusSchema }),
  asyncHandler(tasksController.updateStatus)
);

tasksRouter.get(
  '/:id/history',
  validateRequest({ params: taskIdParamSchema }),
  asyncHandler(tasksController.listHistory)
);

tasksRouter.get(
  '/:id/comments',
  validateRequest({ params: taskIdParamSchema }),
  asyncHandler(tasksController.listComments)
);

tasksRouter.post(
  '/:id/comments',
  validateRequest({ params: taskIdParamSchema, body: createTaskCommentSchema }),
  asyncHandler(tasksController.addComment)
);
