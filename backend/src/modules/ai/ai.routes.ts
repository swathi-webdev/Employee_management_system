import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate, requirePasswordChanged, verifyCsrf } from '../../middleware/auth.js';
import { validateRequest } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { aiController } from './ai.controller.js';
import {
  aiCancelActionSchema,
  aiChatSchema,
  aiConfirmActionSchema,
  aiConversationIdParamSchema,
  aiListConversationsQuerySchema
} from './ai.validation.js';

export const aiRouter = Router();

const aiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: {
    success: false,
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many AI requests. Please wait a moment and try again.'
    }
  }
});

aiRouter.use(authenticate, requirePasswordChanged, aiRateLimiter);

aiRouter.get('/context', asyncHandler(aiController.getContext));

aiRouter.post('/chat', verifyCsrf, validateRequest({ body: aiChatSchema }), asyncHandler(aiController.chat));

aiRouter.post(
  '/chat/stream',
  verifyCsrf,
  validateRequest({ body: aiChatSchema }),
  asyncHandler(aiController.chatStream)
);

aiRouter.get(
  '/conversations',
  validateRequest({ query: aiListConversationsQuerySchema }),
  asyncHandler(aiController.listConversations)
);

aiRouter.get(
  '/conversations/:id',
  validateRequest({ params: aiConversationIdParamSchema }),
  asyncHandler(aiController.getConversation)
);

aiRouter.delete(
  '/conversations/:id',
  verifyCsrf,
  validateRequest({ params: aiConversationIdParamSchema }),
  asyncHandler(aiController.deleteConversation)
);

aiRouter.post(
  '/confirm-action',
  verifyCsrf,
  validateRequest({ body: aiConfirmActionSchema }),
  asyncHandler(aiController.confirmAction)
);

aiRouter.post(
  '/cancel-action',
  verifyCsrf,
  validateRequest({ body: aiCancelActionSchema }),
  asyncHandler(aiController.cancelAction)
);
