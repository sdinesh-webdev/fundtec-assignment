import type {
  LedgerResponse,
  NewInventoryEventInput,
  OverviewResponse,
} from '../types/inventory.ts';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(
  /\/$/,
  ''
);

const AUTH_STORAGE_KEY = 'fifo_basic_auth_token';
const USER_STORAGE_KEY = 'fifo_basic_auth_user';

export function getStoredAuth(): { token: string; username: string } | null {
  const token = sessionStorage.getItem(AUTH_STORAGE_KEY);
  const username = sessionStorage.getItem(USER_STORAGE_KEY);
  if (!token || !username) return null;
  return { token, username };
}

export function saveStoredAuth(username: string, password: string): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  const token = btoa(binary);
  sessionStorage.setItem(AUTH_STORAGE_KEY, token);
  sessionStorage.setItem(USER_STORAGE_KEY, username);
  return token;
}

export function clearStoredAuth(): void {
  sessionStorage.removeItem(AUTH_STORAGE_KEY);
  sessionStorage.removeItem(USER_STORAGE_KEY);
}

async function apiRequest<T>(
  path: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${token}`,
      ...(options.headers || {}),
    },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data as T;
}

export async function verifyCredentials(
  username: string,
  password: string
): Promise<{ token: string; username: string }> {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  const token = btoa(binary);

  await apiRequest<{ ok: boolean; username: string }>('/api/auth/verify', token);
  saveStoredAuth(username, password);
  return { token, username };
}

export function fetchOverview(token: string): Promise<OverviewResponse> {
  return apiRequest<OverviewResponse>('/api/inventory/overview', token);
}

export function fetchLedger(
  token: string,
  filters: { product_id?: string; event_type?: string } = {}
): Promise<LedgerResponse> {
  const params = new URLSearchParams();
  if (filters.product_id) params.set('product_id', filters.product_id);
  if (filters.event_type) params.set('event_type', filters.event_type);
  const query = params.toString() ? `?${params.toString()}` : '';
  return apiRequest<LedgerResponse>(`/api/inventory/ledger${query}`, token);
}

export function simulateEvents(
  token: string,
  mode: 'batch' | 'single' = 'batch'
): Promise<{ queued: boolean; count: number }> {
  return apiRequest<{ queued: boolean; count: number }>(
    '/api/events/simulate',
    token,
    {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }
  );
}

export function submitCustomEvent(
  token: string,
  payload: NewInventoryEventInput
): Promise<{ queued: boolean; message: string }> {
  return apiRequest<{ queued: boolean; message: string }>('/api/events', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function subscribeToStream(
  token: string,
  handlers: {
    onStatusChange: (live: boolean) => void;
    onInventoryUpdated: (data: Record<string, unknown>) => void;
    onEventRejected: (data: { reason?: string; product_id?: string }) => void;
  }
): () => void {
  let closed = false;
  let controller: AbortController | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const connect = async () => {
    if (closed) return;
    controller = new AbortController();

    try {
      const response = await fetch(`${API_BASE}/api/events/stream`, {
        headers: {
          Authorization: `Basic ${token}`,
          Accept: 'text/event-stream',
        },
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        throw new Error(`Stream failed (${response.status})`);
      }

      handlers.onStatusChange(true);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!closed) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() || '';

        for (const chunk of chunks) {
          const lines = chunk.split('\n');
          let eventName = 'message';
          let dataLine = '';

          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLine += line.slice(5).trim();
            }
          }

          if (!dataLine) continue;
          try {
            const parsed = JSON.parse(dataLine);
            if (eventName === 'inventory_updated') {
              handlers.onInventoryUpdated(parsed);
            } else if (eventName === 'event_rejected') {
              handlers.onEventRejected(parsed);
            }
          } catch {
            // Ignore malformed SSE payload
          }
        }
      }
    } catch {
      if (closed) return;
      handlers.onStatusChange(false);
    }

    if (!closed) {
      retryTimer = setTimeout(connect, 4000);
    }
  };

  connect();

  return () => {
    closed = true;
    handlers.onStatusChange(false);
    if (retryTimer) clearTimeout(retryTimer);
    if (controller) controller.abort();
  };
}
