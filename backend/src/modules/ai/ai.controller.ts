import { Request, Response } from 'express';
import { AppError } from '../../utils/appError.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { getParam } from '../../utils/request.js';
import { aiConfirmationService } from './ai.confirmation.service.js';
import { aiService } from './ai.service.js';
import {
  AiCancelActionInput,
  AiChatInput,
  AiConfirmActionInput,
  AiListConversationsQuery
} from './ai.validation.js';

function requestMeta(req: Request) {
  return {
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  };
}

function writeSseEvent(res: Response, event: string, data: unknown) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export const aiController = {
  async getContext(req: Request, res: Response) {
    const context = await aiService.getWorkspaceContext(req.authUser!);
    return sendSuccess(res, context, 'AI workspace context retrieved');
  },

  async chat(req: Request, res: Response) {
    const result = await aiService.chat(req.authUser!, req.body as AiChatInput, requestMeta(req));
    return sendSuccess(res, result, 'AI response generated');
  },

  async chatStream(req: Request, res: Response) {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let closed = false;
    req.on('close', () => {
      closed = true;
    });

    try {
      const result = await aiService.chat(
        req.authUser!,
        req.body as AiChatInput,
        requestMeta(req),
        (stage) => {
          if (!closed) {
            writeSseEvent(res, 'status', { stage });
          }
        }
      );

      if (closed) return;

      const text = result.assistantMessage.content;
      const chunkSize = 18;
      for (let i = 0; i < text.length; i += chunkSize) {
        if (closed) return;
        writeSseEvent(res, 'chunk', { text: text.slice(i, i + chunkSize) });
        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      if (!closed) {
        writeSseEvent(res, 'done', result);
        res.end();
      }
    } catch (err) {
      if (!closed) {
        const message =
          err instanceof AppError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'AI streaming failed';
        writeSseEvent(res, 'error', { message });
        res.end();
      }
    }
  },

  async listConversations(req: Request, res: Response) {
    const result = await aiService.listConversations(
      req.authUser!,
      req.query as unknown as AiListConversationsQuery
    );
    return sendSuccess(res, result.items, 'Conversations retrieved', 200, result.meta);
  },

  async getConversation(req: Request, res: Response) {
    const detail = await aiService.getConversation(req.authUser!, getParam(req, 'id'));
    return sendSuccess(res, detail, 'Conversation retrieved');
  },

  async deleteConversation(req: Request, res: Response) {
    await aiService.deleteConversation(req.authUser!, getParam(req, 'id'));
    return sendSuccess(res, null, 'Conversation deleted');
  },

  async confirmAction(req: Request, res: Response) {
    const body = req.body as AiConfirmActionInput;
    const result = await aiConfirmationService.confirmAction(
      req.authUser!,
      body.confirmationId,
      Boolean(body.retryFailedOnly),
      requestMeta(req)
    );
    return sendSuccess(res, result, 'Action execution processed');
  },

  async cancelAction(req: Request, res: Response) {
    const body = req.body as AiCancelActionInput;
    const result = await aiConfirmationService.cancelAction(req.authUser!, body.confirmationId);
    return sendSuccess(res, result, 'Action cancelled');
  }
};
