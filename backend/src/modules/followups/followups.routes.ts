import { Router } from 'express';
import {
  authenticate,
  requirePasswordChanged,
  verifyCsrf
} from '../../middleware/auth.js';
import { validateRequest } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { followupsController } from './followups.controller.js';
import {
  createFollowupSchema,
  followupIdParamSchema,
  listFollowupsQuerySchema,
  updateFollowupSchema
} from './followups.validation.js';

export const followupsRouter = Router();

followupsRouter.use(authenticate, verifyCsrf, requirePasswordChanged);

followupsRouter.get(
  '/',
  validateRequest({ query: listFollowupsQuerySchema }),
  asyncHandler(followupsController.list)
);

followupsRouter.get(
  '/:id',
  validateRequest({ params: followupIdParamSchema }),
  asyncHandler(followupsController.getById)
);

followupsRouter.post(
  '/',
  validateRequest({ body: createFollowupSchema }),
  asyncHandler(followupsController.create)
);

followupsRouter.patch(
  '/:id',
  validateRequest({ params: followupIdParamSchema, body: updateFollowupSchema }),
  asyncHandler(followupsController.update)
);
