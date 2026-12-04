import { z } from 'zod';

export const aiChatSchema = z.object({
  conversationId: z.string().uuid('Invalid conversation ID').optional(),
  message: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(4000, 'Message cannot exceed 4000 characters')
});

export const aiConversationIdParamSchema = z.object({
  id: z.string().uuid('Invalid conversation ID')
});

export const aiListConversationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional()
});

export const aiConfirmActionSchema = z.object({
  confirmationId: z.string().uuid('Invalid confirmation ID'),
  retryFailedOnly: z.boolean().optional().default(false)
});

export const aiCancelActionSchema = z.object({
  confirmationId: z.string().uuid('Invalid confirmation ID')
});

export type AiChatInput = z.infer<typeof aiChatSchema>;
export type AiListConversationsQuery = z.infer<typeof aiListConversationsQuerySchema>;
export type AiConfirmActionInput = z.infer<typeof aiConfirmActionSchema>;
export type AiCancelActionInput = z.infer<typeof aiCancelActionSchema>;
