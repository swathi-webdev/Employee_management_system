import { API_BASE_URL, apiClient, invalidateApiCache } from '@/services/apiClient';
import type {
  AiCancelResponse,
  AiChatResponse,
  AiConfirmResponse,
  AiConversationDetail,
  AiConversationSummary,
  AiWorkspaceContext
} from '@/types/ai';

function getCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split('=')[1] ?? '') : undefined;
}

function getActivePortal(): 'ADMIN' | 'EMPLOYEE' | null {
  if (typeof window === 'undefined') return null;
  const pathname = window.location.pathname;
  if (pathname.startsWith('/admin')) return 'ADMIN';
  if (pathname.startsWith('/employee')) return 'EMPLOYEE';
  return null;
}

export const aiService = {
  getContext() {
    return apiClient.get<AiWorkspaceContext>('/ai/context', { cache: 'no-store' });
  },

  chat(payload: { conversationId?: string; message: string }, signal?: AbortSignal) {
    return apiClient.post<AiChatResponse>('/ai/chat', payload, { signal });
  },

  async chatStream(
    payload: { conversationId?: string; message: string },
    handlers: {
      onStatus?: (stage: string) => void;
      onChunk?: (text: string) => void;
    },
    signal?: AbortSignal
  ): Promise<AiChatResponse> {
    const portal = getActivePortal();
    const csrfCookieName =
      portal === 'ADMIN'
        ? 'ems_admin_csrf'
        : portal === 'EMPLOYEE'
          ? 'ems_employee_csrf'
          : 'ems_csrf';
    const csrfToken = getCookie(csrfCookieName) ?? getCookie('ems_csrf');

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream'
    };
    if (portal) headers['X-EMS-Portal'] = portal;
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;

    const response = await fetch(`${API_BASE_URL}/ai/chat/stream`, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify(payload),
      signal
    });

    if (!response.ok || !response.body) {
      const fallback = await this.chat(payload, signal);
      return fallback.data;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalResult: AiChatResponse | null = null;

    const processBlock = (rawBlock: string) => {
      const normalized = rawBlock.replace(/\r\n/g, '\n');
      let eventName = 'message';
      const dataLines: string[] = [];
      for (const line of normalized.split('\n')) {
        if (!line || line.startsWith(':')) continue;
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
      }
      if (dataLines.length === 0) return;
      const parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
      if (eventName === 'status' && typeof parsed.stage === 'string') {
        handlers.onStatus?.(parsed.stage);
      } else if (eventName === 'chunk' && typeof parsed.text === 'string') {
        handlers.onChunk?.(parsed.text);
      } else if (eventName === 'done') {
        finalResult = parsed as unknown as AiChatResponse;
      } else if (eventName === 'error') {
        throw new Error(typeof parsed.message === 'string' ? parsed.message : 'AI request failed');
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? '';
      for (const block of blocks) {
        if (block.trim()) processBlock(block);
      }
    }
    if (buffer.trim()) {
      processBlock(buffer);
    }

    if (!finalResult) {
      throw new Error('AI stream ended unexpectedly');
    }
    return finalResult;
  },

  listConversations(params?: { page?: number; limit?: number }) {
    const sp = new URLSearchParams();
    if (params?.page) sp.set('page', String(params.page));
    if (params?.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return apiClient.get<AiConversationSummary[]>(`/ai/conversations${qs ? `?${qs}` : ''}`, {
      cache: 'no-store'
    });
  },

  getConversation(id: string) {
    return apiClient.get<AiConversationDetail>(`/ai/conversations/${id}`, {
      cache: 'no-store'
    });
  },

  deleteConversation(id: string) {
    return apiClient.delete<null>(`/ai/conversations/${id}`);
  },

  async confirmAction(confirmationId: string, retryFailedOnly = false) {
    const res = await apiClient.post<AiConfirmResponse>('/ai/confirm-action', {
      confirmationId,
      retryFailedOnly
    });
    invalidateApiCache();
    return res;
  },

  cancelAction(confirmationId: string) {
    return apiClient.post<AiCancelResponse>('/ai/cancel-action', {
      confirmationId
    });
  }
};
