export class ApiError extends Error {
  constructor(public status: number, message: string, public fields: Record<string, string> = {}) {
    super(message);
  }
}

type Listener = () => void;
let onUnauthorized: Listener | null = null;
/** Called when any request finds the session has ended. */
export const setUnauthorizedHandler = (fn: Listener | null) => {
  onUnauthorized = fn;
};

export async function api<T = any>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      headers: options.body ? { 'content-type': 'application/json' } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const isAuthCall = path.startsWith('/auth/');
    if (res.status === 401 && !isAuthCall) onUnauthorized?.();
    const fallback = res.status >= 500 ? 'The server is not responding. Try again in a moment.' : 'The request failed.';
    throw new ApiError(res.status, data?.error ?? fallback, data?.fields ?? {});
  }
  return data as T;
}
